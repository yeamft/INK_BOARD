import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { changePasswordSchema, deleteAccountSchema, profileSchema, signInSchema, signUpSchema, type User } from '../../src/services/cloud/contract';
import { createId } from '../../src/utils/id';
import type { Services } from '../app';
import { deleteBoards } from '../boards/assets';
import { boards, users } from '../db/schema';
import { ApiError, parse } from '../errors';
import { hashPassword, verifyPassword } from './password';

export function authRoutes(app: FastifyInstance, { db, blobs, sessions, config }: Services): void {
  // Password checks are deliberately slow and guessable, so they are limited per address.
  const limited = { config: { rateLimit: { max: config.authAttempts, timeWindow: 60_000 } } };

  const checkPassword = async (user: User, password: string): Promise<void> => {
    const [row] = await db.select({ hash: users.passwordHash }).from(users).where(eq(users.id, user.id));
    if (!(await verifyPassword(password, row?.hash))) throw new ApiError(403, 'That password is not correct.');
  };

  app.get('/api/session', async (request, reply) => ({ user: await sessions.find(request, reply) }));

  app.post('/api/auth/sign-up', limited, async (request, reply) => {
    const { name, email, password } = parse(signUpSchema, request.body);
    const user: User = { id: createId(), name, email };
    const created = await db.insert(users).values({ ...user, passwordHash: await hashPassword(password) }).onConflictDoNothing().returning({ id: users.id });
    if (created.length === 0) throw new ApiError(409, 'There is already an account with this email address.');
    await sessions.end(request, reply);
    await sessions.start(reply, user.id);
    return { user };
  });

  app.post('/api/auth/sign-in', limited, async (request, reply) => {
    const { email, password } = parse(signInSchema, request.body);
    const [row] = await db.select().from(users).where(eq(users.email, email));
    if (!(await verifyPassword(password, row?.passwordHash))) throw new ApiError(401, 'The email address or password is not correct.');
    await sessions.end(request, reply);
    await sessions.start(reply, row.id);
    return { user: { id: row.id, name: row.name, email: row.email } satisfies User };
  });

  app.post('/api/auth/sign-out', async (request, reply) => {
    await sessions.end(request, reply);
    return reply.code(204).send();
  });

  app.patch('/api/me', async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { name } = parse(profileSchema, request.body);
    await db.update(users).set({ name }).where(eq(users.id, user.id));
    return { user: { ...user, name } };
  });

  app.post('/api/me/password', limited, async (request, reply) => {
    const user = await sessions.require(request, reply);
    const { current, next } = parse(changePasswordSchema, request.body);
    await checkPassword(user, current);
    await db.update(users).set({ passwordHash: await hashPassword(next) }).where(eq(users.id, user.id));
    await sessions.endOthers(request, user.id);
    return reply.code(204).send();
  });

  app.delete('/api/me', limited, async (request, reply) => {
    const user = await sessions.require(request, reply);
    await checkPassword(user, parse(deleteAccountSchema, request.body).password);
    await db.transaction(async (tx) => {
      const owned = await tx.select({ id: boards.id }).from(boards).where(eq(boards.ownerId, user.id));
      await deleteBoards(tx, blobs, owned.map((b) => b.id));
      await tx.delete(users).where(eq(users.id, user.id));
    });
    await sessions.end(request, reply);
    return reply.code(204).send();
  });
}
