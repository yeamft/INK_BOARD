import { z } from 'zod';
import { elementSchema } from '@/engine/serialization/schema';
import { BACKGROUNDS, ROLES, type InkElement } from '@/types/document';

/** Requests and responses shared by the browser and the server. */

// PostgreSQL text cannot hold NUL characters.
const label = (max: number) => z.string().transform((s) => s.replaceAll('\0', '').trim()).pipe(z.string().min(1).max(max));
export const idSchema = z.string().regex(/^[\w-]{1,64}$/);
export const assetIdSchema = z.string().regex(/^[0-9a-f]{32}$/);
const time = z.number().int().min(0).max(8.64e15);

export const PASSWORD_MIN = 10;
const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address.').max(254));
const newPassword = z.string().min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`).max(200, 'Use at most 200 characters.');
const password = z.string().min(1, 'Enter your password.').max(200);
const personName = z.string().transform((s) => s.replaceAll('\0', '').trim()).pipe(z.string().min(1, 'Enter your name.').max(80));

export const signUpSchema = z.object({ name: personName, email, password: newPassword });
export const signInSchema = z.object({ email, password });
export const profileSchema = z.object({ name: personName });
export const changePasswordSchema = z.object({ current: password, next: newPassword });
export const deleteAccountSchema = z.object({ password });

/** Roles that can be given to others. Commenting arrives with Phase 4. */
export const GRANTABLE_ROLES = ['admin', 'editor', 'viewer'] as const;
export type GrantableRole = (typeof GRANTABLE_ROLES)[number];
export const inviteSchema = z.object({ email, role: z.enum(GRANTABLE_ROLES) });
export const memberRoleSchema = z.object({ role: z.enum(GRANTABLE_ROLES) });

export const folderSchema = z.object({ name: label(60) });
export const createBoardSchema = z.object({ id: idSchema, name: label(200), background: z.enum(BACKGROUNDS), createdAt: time, updatedAt: time });
export const boardStateSchema = z.object({
  favorite: z.boolean(), folderId: idSchema.nullable(), lastOpenedAt: time,
  /** Owner only. */
  deletedAt: time.nullable(),
}).partial();

export const pushSchema = z.object({
  /** The last revision this device has seen; newer changes come back in the response. */
  baseRev: z.number().int().min(0),
  updatedAt: time,
  name: label(200).optional(),
  background: z.enum(BACKGROUNDS).optional(),
  upserts: z.array(elementSchema).max(5000),
  deletes: z.array(idSchema).max(20_000),
});
export const versionSchema = z.object({ name: label(120) });

export interface User { readonly id: string; readonly name: string; readonly email: string }

export const boardSummarySchema = z.object({
  id: z.string(), name: z.string(), background: z.enum(BACKGROUNDS), createdAt: z.number(), updatedAt: z.number(), rev: z.number(),
  deletedAt: z.number().nullable(), role: z.enum(ROLES),
  /** Null when the board is your own. */
  ownerName: z.string().nullable(),
  favorite: z.boolean(), folderId: z.string().nullable(), lastOpenedAt: z.number(),
});
export type BoardSummary = z.infer<typeof boardSummarySchema>;
export const workspaceSchema = z.object({ boards: z.array(boardSummarySchema), folders: z.array(z.object({ id: z.string(), name: z.string() })) });
export type Workspace = z.infer<typeof workspaceSchema>;

export const changesSchema = z.object({
  rev: z.number(), name: z.string(), background: z.enum(BACKGROUNDS), updatedAt: z.number(),
  upserts: z.array(elementSchema), deletes: z.array(z.string()),
});
export type Changes = Omit<z.infer<typeof changesSchema>, 'upserts'> & { readonly upserts: readonly InkElement[] };
export type Push = Omit<z.input<typeof pushSchema>, 'upserts'> & { readonly upserts: readonly InkElement[] };

export interface Member { readonly userId: string; readonly name: string; readonly email: string; readonly role: z.infer<typeof boardSummarySchema>['role'] }
export type VersionKind = 'auto' | 'named' | 'restore';
export interface VersionInfo {
  readonly id: string;
  readonly kind: VersionKind;
  readonly name: string | null;
  readonly author: string | null;
  /** When the saved content was last edited. */
  readonly editedAt: number;
  readonly elementCount: number;
}
