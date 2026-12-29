import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { newElement } from '../../src/engine/commands/new-element';
import { createId } from '../../src/utils/id';
import { rect, stroke, text } from '../../src/tests/factories';
import { createBlobStore } from '../storage/blob-store';
import { PASSWORD, startServer, status } from './harness';

const { url, sql, browser, person, directory } = await startServer();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const hash = (data: Buffer): string => createHash('sha256').update(data).digest('hex').slice(0, 32);
const blob = (data: Buffer): Blob => new Blob([new Uint8Array(data)]);
const board = () => ({ id: createId(), name: 'Board', background: 'dots' as const, createdAt: 1, updatedAt: Date.now() });
const push = (baseRev: number, upserts = [rect(0, 0, 1, 1)], deletes: string[] = []) => ({ baseRev, updatedAt: Date.now(), upserts, deletes });
type Person = Awaited<ReturnType<typeof person>>;
const newBoard = async (p: Person) => {
  const b = board();
  await p.api.createBoard(b);
  return b.id;
};

describe('accounts', () => {
  it('signs up, in and out; email case does not matter', async () => {
    const a = await person('Ada');
    expect(await a.api.session()).toEqual(a.user);
    expect(await status(browser().api.signUp({ name: 'Other', email: a.user.email.toUpperCase(), password: PASSWORD }))).toBe(409);
    await a.api.signOut();
    expect(await a.api.session()).toBeNull();
    expect((await a.api.signIn({ email: ` ${a.user.email.toUpperCase()} `, password: PASSWORD })).id).toBe(a.user.id);
  });

  it('answers the same for a wrong password and an unknown address', async () => {
    const a = await person();
    const attempt = (email: string) => browser().api.signIn({ email, password: 'not the password' }).catch((e: Error) => e.message);
    expect(await attempt(a.user.email)).toBe(await attempt('nobody@example.com'));
  });

  it('signing out ends the session on the server, not just in the browser', async () => {
    const a = await person();
    const { cookie } = a.state;
    await a.api.signOut();
    a.state.cookie = cookie;
    expect(await a.api.session()).toBeNull();
  });

  it('stores neither passwords nor usable session tokens', async () => {
    const a = await person();
    const [user] = await sql`select password_hash from users where id = ${a.user.id}`;
    expect(user.password_hash).toMatch(/^scrypt\$/);
    const rows = await sql`select token_hash from sessions where user_id = ${a.user.id}`;
    expect(rows.some((r) => a.state.cookie.includes(r.token_hash))).toBe(false);
  });

  it('expired sessions do not work', async () => {
    const a = await person();
    await sql`update sessions set expires_at = now() - interval '1 second' where user_id = ${a.user.id}`;
    expect(await status(a.api.workspace())).toBe(401);
  });

  it('changing the password needs the old one and signs out other devices', async () => {
    const a = await person();
    const other = browser();
    await other.api.signIn({ email: a.user.email, password: PASSWORD });
    expect(await status(a.api.changePassword('wrong wrong wrong', 'a brand new password'))).toBe(403);
    await a.api.changePassword(PASSWORD, 'a brand new password');
    expect(await a.api.session()).not.toBeNull();
    expect(await other.api.session()).toBeNull();
    expect(await status(other.api.signIn({ email: a.user.email, password: PASSWORD }))).toBe(401);
  });

  it('refuses requests from other sites and sets protective cookie flags', async () => {
    const response = await fetch(`${url}/api/auth/sign-out`, { method: 'POST', headers: { origin: 'https://evil.example' } });
    expect(response.status).toBe(403);
    const signUp = await fetch(`${url}/api/auth/sign-up`, {
      method: 'POST', headers: { 'content-type': 'application/json', origin: url }, body: JSON.stringify({ name: 'C', email: 'cookie@example.com', password: PASSWORD }),
    });
    expect(signUp.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax/);
  });

  it('limits guessing, and cookies need HTTPS by default', async () => {
    const strict = await startServer({ authAttempts: 3, allowHttp: false });
    const b = strict.browser();
    const signUp = await fetch(`${strict.url}/api/auth/sign-up`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'C', email: 'c@example.com', password: PASSWORD }) });
    expect(signUp.headers.get('set-cookie')).toContain('Secure');
    const tries = [];
    for (let i = 0; i < 5; i++) tries.push(await status(b.api.signIn({ email: 'c@example.com', password: 'guess' })));
    expect(tries).toEqual([401, 401, 401, 429, 429]);
  });
});

describe('permissions', () => {
  it('every board address answers 404 to strangers and 401 without an account', async () => {
    const [owner, stranger] = [await person(), await person()];
    const id = await newBoard(owner);
    await owner.api.saveVersion(id, 'v').catch(() => {});
    await owner.api.putAsset(id, hash(PNG), blob(PNG));
    const [version] = await owner.api.versions(id);
    const attempts = (api: Person['api']): Promise<unknown>[] => [
      api.pull(id, 0), api.push(id, push(0)), api.updateBoard(id, { favorite: true }), api.updateBoard(id, { deletedAt: 1 }), api.deleteBoard(id), api.members(id),
      api.invite(id, owner.user.email, 'viewer'), api.setRole(id, owner.user.id, 'viewer'), api.removeMember(id, owner.user.id), api.putAsset(id, hash(PNG), blob(PNG)),
      api.versions(id), api.version(id, version.id), api.saveVersion(id, 'x'), api.restoreVersion(id, version.id),
    ];
    expect(new Set(await Promise.all(attempts(stranger.api).map(status)))).toEqual(new Set([404]));
    expect(new Set(await Promise.all(attempts(browser().api).map(status)))).toEqual(new Set([401]));
    expect(await stranger.api.getAsset(id, hash(PNG))).toBeNull();
    expect(await owner.api.getAsset(id, hash(PNG))).not.toBeNull();
  });

  it('each role can do exactly what it should', async () => {
    const owner = await person();
    const id = await newBoard(owner);
    const guest = await person();
    const allowed = async (role: 'admin' | 'editor' | 'viewer') => {
      const extra = await person();
      await owner.api.invite(id, guest.user.email, role);
      const { rev } = await guest.api.pull(id, 0);
      const can = {
        view: await status(guest.api.pull(id, 0)), favorite: await status(guest.api.updateBoard(id, { favorite: true })), edit: await status(guest.api.push(id, push(rev))),
        history: await status(guest.api.versions(id)), invite: await status(guest.api.invite(id, extra.user.email, 'viewer')),
        appoint: await status(guest.api.invite(id, extra.user.email, 'admin')), trash: await status(guest.api.updateBoard(id, { deletedAt: 1 })), destroy: await status(guest.api.deleteBoard(id)),
        demoteOwner: await status(guest.api.setRole(id, owner.user.id, 'viewer')),
      };
      return Object.entries(can).filter(([, s]) => s === 200).map(([k]) => k);
    };
    expect(await allowed('viewer')).toEqual(['view', 'favorite']);
    expect(await allowed('editor')).toEqual(['view', 'favorite', 'edit', 'history']);
    expect(await allowed('admin')).toEqual(['view', 'favorite', 'edit', 'history', 'invite']);
    expect(await status(owner.api.removeMember(id, owner.user.id))).toBe(403);
  });

  it('admins cannot touch other admins', async () => {
    const [owner, a, b] = [await person(), await person(), await person()];
    const id = await newBoard(owner);
    await owner.api.invite(id, a.user.email, 'admin');
    await owner.api.invite(id, b.user.email, 'admin');
    expect(await status(a.api.setRole(id, b.user.id, 'viewer'))).toBe(403);
    expect(await status(a.api.removeMember(id, b.user.id))).toBe(403);
    expect(await status(a.api.invite(id, b.user.email, 'viewer'))).toBe(403);
    expect(await status(a.api.leaveBoard(id))).toBe(200);
    expect(await status(a.api.pull(id, 0))).toBe(404);
  });

  it('trash hides a board from everyone but its owner', async () => {
    const [owner, guest] = [await person(), await person()];
    const id = await newBoard(owner);
    await owner.api.invite(id, guest.user.email, 'editor');
    expect((await guest.api.workspace()).boards).toMatchObject([{ id, role: 'editor', ownerName: owner.user.name }]);
    await owner.api.updateBoard(id, { deletedAt: 5 });
    expect((await guest.api.workspace()).boards).toEqual([]);
    expect(await status(guest.api.pull(id, 0))).toBe(404);
    expect((await owner.api.workspace()).boards).toMatchObject([{ id, deletedAt: 5 }]);
    await owner.api.updateBoard(id, { deletedAt: null });
    expect((await guest.api.workspace()).boards).toHaveLength(1);
  });

  it('a board id cannot be taken over', async () => {
    const [owner, thief] = [await person(), await person()];
    const b = board();
    await owner.api.createBoard(b);
    await owner.api.createBoard(b); // Retrying is fine.
    expect(await status(thief.api.createBoard(b))).toBe(409);
    expect((await thief.api.workspace()).boards).toEqual([]);
  });
});

describe('changes', () => {
  it('returns only what a device has not seen, without echoing its own work', async () => {
    const a = await person();
    const id = await newBoard(a);
    const [one, two, three] = [rect(0, 0, 1, 1), text('ሰላም "quoted"'), stroke([[0, 0], [5, 5]])];
    const first = await a.api.push(id, push(0, [one, two] as never));
    expect(first).toMatchObject({ rev: 1, upserts: [], deletes: [] });
    const second = await a.api.push(id, push(0, [three] as never, [one.id]));
    expect(second.upserts).toEqual([two]);
    expect(await a.api.pull(id, 1)).toMatchObject({ rev: 2, upserts: [three], deletes: [one.id] });
    expect((await a.api.pull(id, 0)).deletes).toEqual([]);
  });

  it('survives text that PostgreSQL is picky about', async () => {
    const a = await person();
    const id = await newBoard(a);
    const el = text('nul \u0000 lone \ud800 emoji 😀');
    await a.api.push(id, { ...push(0, [el] as never), name: 'na\u0000me' });
    const back = await a.api.pull(id, 0);
    expect(back.upserts).toEqual([el]);
    expect(back.name).toBe('name');
  });

  it('gives simultaneous pushes distinct revisions and loses nothing', async () => {
    const a = await person();
    const id = await newBoard(a);
    const els = Array.from({ length: 12 }, () => rect(0, 0, 1, 1));
    const revs = await Promise.all(els.map(async (el) => (await a.api.push(id, push(0, [el]))).rev));
    expect(new Set(revs).size).toBe(12);
    expect((await a.api.pull(id, 0)).upserts).toHaveLength(12);
  });

  it('rejects malformed content', async () => {
    const a = await person();
    const id = await newBoard(a);
    expect(await status(a.api.push(id, push(0, [{ ...rect(0, 0, 1, 1), fill: 'url(javascript:1)' }])))).toBe(400);
    expect(await status(a.api.push(id, push(0, [{ ...rect(0, 0, 1, 1), id: '../x' }])))).toBe(400);
  });

  it('edit times always increase and never lie in the future', async () => {
    const a = await person();
    const id = await newBoard(a);
    const future = await a.api.push(id, { ...push(0), updatedAt: Date.now() + 1e9 });
    expect(future.updatedAt).toBeLessThanOrEqual(Date.now() + 1);
    expect((await a.api.push(id, { ...push(1), updatedAt: 5 })).updatedAt).toBeGreaterThan(future.updatedAt);
  });
});

describe('pictures', () => {
  it('checks content and type, and stores each picture once', async () => {
    const [a, b] = [await person(), await person()];
    const [x, y] = [await newBoard(a), await newBoard(b)];
    expect(await status(a.api.putAsset(x, hash(Buffer.from('other')), blob(PNG)))).toBe(400);
    const html = Buffer.from('<script>alert(1)</script>');
    expect(await status(a.api.putAsset(x, hash(html), blob(html)))).toBe(415);
    await a.api.putAsset(x, hash(PNG), blob(PNG));
    // Knowing the hash is not enough to read someone else's picture.
    expect(await b.api.getAsset(y, hash(PNG))).toBeNull();
    await b.api.putAsset(y, hash(PNG), blob(PNG));
    expect(Buffer.from(await (await b.api.getAsset(y, hash(PNG)))!.arrayBuffer()).equals(PNG)).toBe(true);
    const path = `${directory}/${hash(PNG).slice(0, 2)}/${hash(PNG)}`;
    // Removed only with the last board that uses it.
    for (const [api, id] of [[a.api, x], [b.api, y]] as const) {
      expect(existsSync(path)).toBe(true);
      await api.deleteBoard(id);
    }
    // Other tests in this file share the picture; count references instead of assuming.
    const [{ count }] = await sql`select count(*)::int as count from board_assets where asset_id = ${hash(PNG)}`;
    expect(existsSync(path)).toBe(count > 0);
  });

  it('speaks the S3 protocol', async () => {
    const objects = new Map<string, Buffer>();
    const seen: string[] = [];
    const s3 = createServer(async (request, response) => {
      const chunks: Buffer[] = [];
      for await (const chunk of request) chunks.push(chunk as Buffer);
      seen.push(`${request.method} ${request.url} ${/^AWS4-HMAC-SHA256 Credential=key\/\d+\/eu-test-1\/s3\/aws4_request/.test(request.headers.authorization ?? '')}`);
      if (request.method === 'PUT') objects.set(request.url!, Buffer.concat(chunks));
      const object = objects.get(request.url!);
      if (request.method === 'DELETE') objects.delete(request.url!);
      response.statusCode = object ? 200 : 404;
      response.end(request.method === 'GET' ? object : undefined);
    });
    await new Promise<void>((resolve) => s3.listen(0, '127.0.0.1', resolve));
    const store = createBlobStore({ kind: 's3', endpoint: `http://127.0.0.1:${(s3.address() as AddressInfo).port}/`, bucket: 'ink', region: 'eu-test-1', accessKeyId: 'key', secretAccessKey: 'secret' });
    await store.put('abc', PNG, 'image/png');
    expect((await store.get('abc'))?.equals(PNG)).toBe(true);
    await store.delete('abc');
    expect(await store.get('abc')).toBeNull();
    expect(seen[0]).toBe('PUT /ink/assets/abc true');
    s3.close();
  });
});

describe('version history', () => {
  it('saves by name, previews and restores; restoring can itself be undone', async () => {
    const a = await person('Ada');
    const id = await newBoard(a);
    const [one, two] = [rect(0, 0, 1, 1), rect(5, 5, 1, 1)];
    await a.api.push(id, push(0, [one]));
    await a.api.saveVersion(id, 'Draft');
    await a.api.push(id, { ...push(1, [{ ...one, x: 99 }, two]), name: 'Renamed' });
    const [draft] = await a.api.versions(id);
    expect(draft).toMatchObject({ kind: 'named', name: 'Draft', author: 'Ada', elementCount: 1 });
    expect((await a.api.version(id, draft.id)).elements).toEqual([one]);
    await a.api.restoreVersion(id, draft.id);
    expect(await a.api.pull(id, 2)).toMatchObject({ name: 'Board', upserts: [one], deletes: [two.id] });
    const [before] = await a.api.versions(id);
    expect(before.kind).toBe('restore');
    await a.api.restoreVersion(id, before.id);
    const back = await a.api.pull(id, 0);
    expect(back.name).toBe('Renamed');
    expect(back.upserts).toHaveLength(2);
  });

  it('versions belong to their board', async () => {
    const a = await person();
    const [x, y] = [await newBoard(a), await newBoard(a)];
    await a.api.saveVersion(x, 'X');
    const [version] = await a.api.versions(x);
    expect(await status(a.api.restoreVersion(y, version.id))).toBe(404);
  });

  it('keeps the state from before a new burst of work and before a large deletion', async () => {
    const a = await person();
    const id = await newBoard(a);
    const els = Array.from({ length: 5 }, () => rect(0, 0, 1, 1));
    await a.api.push(id, push(0, els));
    await a.api.push(id, push(1));
    expect(await a.api.versions(id)).toHaveLength(0);
    await a.api.push(id, push(2, [], els.slice(0, 4).map((el) => el.id)));
    expect(await a.api.versions(id)).toMatchObject([{ kind: 'auto', elementCount: 6 }]);
    await a.api.push(id, push(3));
    expect(await a.api.versions(id)).toHaveLength(1);
    await sql`update versions set created_at = now() - interval '11 minutes' where board_id = ${id}`;
    await a.api.push(id, push(4));
    expect(await a.api.versions(id)).toMatchObject([{ elementCount: 3 }, { elementCount: 6 }]);
  });
});

it('deleting an account removes its boards, history and files, and nobody else’s', async () => {
  const own = await startServer();
  const [a, b] = [await own.person(), await own.person()];
  const [x, y] = [await newBoard(a as Person), await newBoard(b as Person)];
  const image = { ...newElement(1), type: 'image' as const, assetId: hash(PNG), name: 'p', flipX: false, flipY: false, x: 0, y: 0, w: 1, h: 1 };
  await a.api.putAsset(x, hash(PNG), blob(PNG));
  await a.api.push(x, push(0, [image] as never));
  await a.api.saveVersion(x, 'v');
  await a.api.invite(x, b.user.email, 'editor');
  expect(await status(a.api.deleteAccount('wrong'))).toBe(403);
  await a.api.deleteAccount(PASSWORD);
  expect(await a.api.session()).toBeNull();
  expect((await b.api.workspace()).boards.map((w) => w.id)).toEqual([y]);
  const [counts] = await own.sql`select (select count(*) from versions)::int as versions, (select count(*) from elements)::int as elements, (select count(*) from assets)::int as assets`;
  expect(counts).toEqual({ versions: 0, elements: 0, assets: 0 });
  expect(readdirSync(own.directory, { recursive: true }).filter((f) => String(f).length > 3)).toEqual([]);
});
