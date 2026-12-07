import { z } from "zod";
import type { Role } from "../auth";
import { HttpError } from "../errors";
import { writeAudit } from "../audit";
import { hashPassword, passwordIssues } from "../password";
import { query, queryOne, withTransaction, type Queryable } from "./client";

export type AuthSource = "oidc" | "local";

export interface UserRow {
  id: number;
  subject: string;
  email: string;
  name: string | null;
  username: string | null;
  auth_source: AuthSource;
  role: Role;
  last_login: string | null;
  created_at: string;
  has_password: boolean;
}

export const roleSchema = z.enum(["viewer", "editor", "admin"]);

const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters.")
  .max(64, "Username must be at most 64 characters.")
  .regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, underscores or hyphens only.")
  .transform((s) => s.toLowerCase());

const nameSchema = z.string().trim().max(200).nullable().optional();

export const userCreate = z
  .object({
    username: usernameSchema,
    email: z.string().trim().email("Enter a valid email address.").max(200).transform((s) => s.toLowerCase()),
    name: z.string().trim().max(200).optional(),
    password: z.string().min(1, "Enter a password."),
    role: roleSchema.default("editor"),
  })
  .strict()
  .superRefine((v, ctx) => {
    const issue = passwordIssues(v.password);
    if (issue) ctx.addIssue({ code: "custom", path: ["password"], message: issue });
  });

export const userPatch = z
  .object({
    role: roleSchema.optional(),
    name: nameSchema,
    password: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.role === undefined && v.name === undefined && v.password === undefined) {
      ctx.addIssue({ code: "custom", message: "Nothing to update." });
    }
    if (v.password !== undefined) {
      const issue = passwordIssues(v.password);
      if (issue) ctx.addIssue({ code: "custom", path: ["password"], message: issue });
    }
  });

/** Kept for the previous role-only PATCH clients. */
export const userRolePatch = z.object({ role: roleSchema }).strict();

const SELECT = `id, subject, email, name, username, auth_source, role, last_login, created_at,
  (password_hash IS NOT NULL) AS has_password`;

export async function listUsers(db?: Queryable): Promise<UserRow[]> {
  return query<UserRow>(
    `SELECT ${SELECT} FROM users ORDER BY lower(coalesce(username, email)), id`,
    [],
    db,
  );
}

export async function countAdmins(db?: Queryable): Promise<number> {
  const row = await queryOne<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE role = 'admin'", [], db);
  return row?.n ?? 0;
}

export async function findLocalUserForLogin(login: string): Promise<{
  id: number;
  subject: string;
  email: string;
  name: string | null;
  username: string;
  password_hash: string;
  role: Role;
} | null> {
  const key = login.trim().toLowerCase();
  if (!key) return null;
  return queryOne(
    `SELECT id, subject, email, name, username, password_hash, role
     FROM users
     WHERE auth_source = 'local'
       AND password_hash IS NOT NULL
       AND (lower(username) = $1 OR lower(email) = $1)`,
    [key],
  );
}

export async function touchLastLogin(subject: string): Promise<void> {
  await query("UPDATE users SET last_login = now() WHERE subject = $1", [subject]);
}

export async function createLocalUser(
  input: z.infer<typeof userCreate>,
  actorEmail: string,
): Promise<UserRow> {
  const passwordHash = await hashPassword(input.password);
  const subject = `local:${input.username}`;
  return withTransaction(async (db) => {
    const dupeUser = await queryOne<{ id: number }>(
      "SELECT id FROM users WHERE lower(username) = $1 OR subject = $2 OR lower(email) = $3",
      [input.username, subject, input.email],
      db,
    );
    if (dupeUser) {
      throw new HttpError(409, "That username or email is already in use.", {
        username: "Already taken.",
      });
    }
    const created = await queryOne<UserRow>(
      `INSERT INTO users (subject, email, name, username, password_hash, auth_source, role)
       VALUES ($1, $2, $3, $4, $5, 'local', $6)
       RETURNING ${SELECT}`,
      [subject, input.email, input.name?.trim() || null, input.username, passwordHash, input.role],
      db,
    );
    if (!created) throw new Error("Insert returned no row.");
    await writeAudit(db, {
      actor: actorEmail,
      entity: "user",
      entityId: String(created.id),
      action: "create",
      after: { id: created.id, email: created.email, username: created.username, role: created.role, auth_source: "local" },
    });
    return created;
  });
}

export async function updateUser(
  id: number,
  patch: z.infer<typeof userPatch>,
  actor: { id: number; email: string },
): Promise<UserRow> {
  return withTransaction(async (db) => {
    const before = await queryOne<UserRow & { password_hash: string | null }>(
      `SELECT ${SELECT}, password_hash FROM users WHERE id = $1 FOR UPDATE`,
      [id],
      db,
    );
    if (!before) throw new HttpError(404, "That user no longer exists. Refresh the page.");

    if (patch.role !== undefined && before.role !== patch.role) {
      if (before.role === "admin" && patch.role !== "admin") {
        const admins = await countAdmins(db);
        if (admins <= 1) {
          throw new HttpError(409, "There must be at least one administrator.", {
            role: "Promote someone else to admin before changing this account.",
          });
        }
      }
    }

    if (patch.password !== undefined && before.auth_source !== "local") {
      throw new HttpError(400, "Passwords can only be set for local accounts.", {
        password: "This person signs in with single sign-on.",
      });
    }

    const nextRole = patch.role ?? before.role;
    const nextName = patch.name !== undefined ? patch.name || null : before.name;
    const nextHash = patch.password !== undefined ? await hashPassword(patch.password) : before.password_hash;

    const after = (await queryOne<UserRow>(
      `UPDATE users SET role = $2, name = $3, password_hash = $4 WHERE id = $1
       RETURNING ${SELECT}`,
      [id, nextRole, nextName, nextHash],
      db,
    ))!;

    await writeAudit(db, {
      actor: actor.email,
      entity: "user",
      entityId: String(id),
      action: "update",
      before: {
        id: before.id,
        email: before.email,
        username: before.username,
        name: before.name,
        role: before.role,
        password_changed: false,
      },
      after: {
        id: after.id,
        email: after.email,
        username: after.username,
        name: after.name,
        role: after.role,
        password_changed: patch.password !== undefined,
      },
    });
    return after;
  });
}

/** @deprecated Prefer updateUser — kept for older role-only calls. */
export async function setUserRole(id: number, role: Role, actor: { id: number; email: string }): Promise<UserRow> {
  return updateUser(id, { role }, actor);
}
