import { createHash, randomBytes } from 'node:crypto';
import { and, eq, gt, lt, ne } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { User } from '../../src/services/cloud/contract';
import type { Database } from '../db/client';
import { sessions, users } from '../db/schema';
import { ApiError } from '../errors';

const COOKIE = 'inkflow_session';
const DAY = 86_400_000;
const LIFETIME = 30 * DAY;
const hash = (token: string): string => createHash('sha256').update(token).digest('base64url');

/** Server-side sessions in an HttpOnly cookie; the browser code never sees the token. */
export class Sessions {
  constructor(private readonly db: Database, private readonly secure: boolean) {}

  private setCookie(reply: FastifyReply, token: string, expires: Date): void {
    void reply.setCookie(COOKIE, token, { path: '/', httpOnly: true, sameSite: 'lax', secure: this.secure, expires });
  }

  async start(reply: FastifyReply, userId: string): Promise<void> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + LIFETIME);
    await this.db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
    await this.db.insert(sessions).values({ tokenHash: hash(token), userId, expiresAt });
    this.setCookie(reply, token, expiresAt);
  }

  async end(request: FastifyRequest, reply: FastifyReply): Promise<void> {
    const token = request.cookies[COOKIE];
    if (token) await this.db.delete(sessions).where(eq(sessions.tokenHash, hash(token)));
    void reply.clearCookie(COOKIE, { path: '/' });
  }

  /** Signs out every other device. */
  async endOthers(request: FastifyRequest, userId: string): Promise<void> {
    await this.db.delete(sessions).where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, hash(request.cookies[COOKIE] ?? ''))));
  }

  async find(request: FastifyRequest, reply: FastifyReply): Promise<User | null> {
    const token = request.cookies[COOKIE];
    if (!token) return null;
    const [row] = await this.db.select({ id: users.id, name: users.name, email: users.email, expiresAt: sessions.expiresAt })
      .from(sessions).innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.tokenHash, hash(token)), gt(sessions.expiresAt, new Date())));
    if (!row) return null;
    // Extend sessions that are in use, at most once a day.
    if (row.expiresAt.getTime() < Date.now() + LIFETIME - DAY) {
      const expiresAt = new Date(Date.now() + LIFETIME);
      await this.db.update(sessions).set({ expiresAt }).where(eq(sessions.tokenHash, hash(token)));
      this.setCookie(reply, token, expiresAt);
    }
    return { id: row.id, name: row.name, email: row.email };
  }

  async require(request: FastifyRequest, reply: FastifyReply): Promise<User> {
    const user = await this.find(request, reply);
    if (!user) throw new ApiError(401, 'Sign in to continue.');
    return user;
  }
}
