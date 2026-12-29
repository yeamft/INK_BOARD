import { sql } from 'drizzle-orm';
import { bigint, boolean, check, customType, index, integer, json, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { BACKGROUNDS, ROLES, type InkElement } from '../../src/types/document';

/** Client clock values (when something was edited), in milliseconds. */
const ms = () => bigint({ mode: 'number' });
const at = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' });

export const role = pgEnum('role', ROLES);
export const background = pgEnum('background', BACKGROUNDS);
export const versionKind = pgEnum('version_kind', ['auto', 'named', 'restore']);

export const users = pgTable('users', {
  id: text().primaryKey(),
  /** Always lower case. */
  email: text().notNull(),
  name: text().notNull(),
  passwordHash: text().notNull(),
  createdAt: at(),
}, (t) => [uniqueIndex('users_email').on(t.email), check('users_email_lower', sql`${t.email} = lower(${t.email})`)]);

export const sessions = pgTable('sessions', {
  /** SHA-256 of the cookie, so a leaked table cannot be used to sign in. */
  tokenHash: text().primaryKey(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  createdAt: at(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
}, (t) => [index('sessions_user').on(t.userId), index('sessions_expiry').on(t.expiresAt)]);

export const folders = pgTable('folders', {
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  id: text().notNull(),
  name: text().notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

export const boards = pgTable('boards', {
  id: text().primaryKey(),
  ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  background: background().notNull(),
  /** Increases with every content change; devices ask for what is newer. */
  rev: integer().notNull().default(0),
  createdAt: ms().notNull(),
  updatedAt: ms().notNull(),
  deletedAt: ms(),
  storedAt: at(),
}, (t) => [index('boards_owner').on(t.ownerId)]);

/** Who can open a board, together with how each person has filed it. The owner has a row too. */
export const members = pgTable('board_members', {
  boardId: text().notNull().references(() => boards.id, { onDelete: 'cascade' }),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  role: role().notNull(),
  favorite: boolean().notNull().default(false),
  folderId: text(),
  lastOpenedAt: ms().notNull(),
}, (t) => [primaryKey({ columns: [t.boardId, t.userId] }), index('members_user').on(t.userId)]);

export const elements = pgTable('elements', {
  boardId: text().notNull().references(() => boards.id, { onDelete: 'cascade' }),
  id: text().notNull(),
  rev: integer().notNull(),
  /**
   * Null once deleted, so other devices learn about it. `json` rather than
   * `jsonb`: it is never queried, and jsonb rejects some text people can type.
   */
  data: json().$type<InkElement>(),
}, (t) => [primaryKey({ columns: [t.boardId, t.id] }), index('elements_rev').on(t.boardId, t.rev)]);

export const assets = pgTable('assets', {
  /** SHA-256 prefix of the content, checked on upload. */
  id: text().primaryKey(),
  type: text().notNull(),
  size: integer().notNull(),
});

/** A picture can be read by whoever can open a board it was uploaded to. */
export const boardAssets = pgTable('board_assets', {
  boardId: text().notNull().references(() => boards.id, { onDelete: 'cascade' }),
  assetId: text().notNull().references(() => assets.id),
}, (t) => [primaryKey({ columns: [t.boardId, t.assetId] }), index('board_assets_asset').on(t.assetId)]);

export const versions = pgTable('versions', {
  id: text().primaryKey(),
  boardId: text().notNull().references(() => boards.id, { onDelete: 'cascade' }),
  kind: versionKind().notNull(),
  name: text(),
  authorId: text().references(() => users.id, { onDelete: 'set null' }),
  editedAt: ms().notNull(),
  createdAt: at(),
  elementCount: integer().notNull(),
  /** Gzipped JSON of name, background and elements. */
  content: bytea().notNull(),
}, (t) => [index('versions_board').on(t.boardId, t.createdAt)]);
