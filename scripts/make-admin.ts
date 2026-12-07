/**
 * Promote an email to admin, or create a local admin account.
 *
 *   npm run make-admin -- you@example.org
 *   npm run make-admin -- you@example.org --password 'ChangeMe123' --username admin
 *   docker compose exec worker npm run make-admin -- you@example.org --password 'ChangeMe123'
 */
import { loadEnv } from "../lib/env";
import { writeAudit } from "../lib/audit";
import { hashPassword, passwordIssues } from "../lib/password";
import { getPool, queryOne, withTransaction } from "../lib/db/client";
import type { Role } from "../lib/auth";

loadEnv();

type Flags = {
  email: string;
  username?: string;
  password?: string;
  name?: string;
};

function usage(code = 1): never {
  console.error(`Usage:
  npm run make-admin -- <email> [--username <u>] [--password <p>] [--name <n>]

  • Existing account: sets role to admin (optional --password resets a local account).
  • Missing account: creates a local admin (requires --password; username defaults from email).`);
  process.exit(code);
}

function parseArgs(argv: string[]): Flags {
  const out: Flags = { email: "" };
  const pos: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--help" || a === "-h") usage(0);
    if (a === "--username" || a === "--password" || a === "--name") {
      const v = argv[++i];
      if (!v) {
        console.error(`Missing value for ${a}`);
        usage();
      }
      if (a === "--username") out.username = v;
      else if (a === "--password") out.password = v;
      else out.name = v;
      continue;
    }
    if (a.startsWith("-")) {
      console.error(`Unknown flag: ${a}`);
      usage();
    }
    pos.push(a);
  }
  if (pos.length !== 1) usage();
  out.email = pos[0]!.trim().toLowerCase();
  return out;
}

function usernameFromEmail(email: string): string {
  const local = email
    .split("@")[0]!
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 64);
  if (local.length >= 3) return local;
  return `admin${local}`.slice(0, 64);
}

async function main(): Promise<void> {
  const flags = parseArgs(process.argv.slice(2));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(flags.email)) {
    console.error("Enter a valid email address.");
    process.exit(1);
  }
  if (flags.password) {
    const issue = passwordIssues(flags.password);
    if (issue) {
      console.error(issue);
      process.exit(1);
    }
  }
  if (flags.username) {
    const u = flags.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,64}$/.test(u)) {
      console.error("Username must be 3–64 characters: letters, numbers, dots, underscores or hyphens.");
      process.exit(1);
    }
    flags.username = u;
  }

  const actor = "cli:make-admin";

  const result = await withTransaction(async (db) => {
    const before = await queryOne<{
      id: number;
      email: string;
      username: string | null;
      name: string | null;
      auth_source: "local" | "oidc";
      role: Role;
      password_hash: string | null;
    }>(
      `SELECT id, email, username, name, auth_source, role, password_hash
       FROM users WHERE lower(email) = $1 FOR UPDATE`,
      [flags.email],
      db,
    );

    if (before) {
      if (flags.password && before.auth_source !== "local") {
        throw new Error("That account signs in with single sign-on; passwords can only be set on local accounts.");
      }
      const nextHash =
        flags.password && before.auth_source === "local"
          ? await hashPassword(flags.password)
          : before.password_hash;
      const after = (await queryOne<{ id: number; email: string; username: string | null; role: Role }>(
        `UPDATE users SET role = 'admin', password_hash = $2 WHERE id = $1
         RETURNING id, email, username, role`,
        [before.id, nextHash],
        db,
      ))!;
      await writeAudit(db, {
        actor,
        entity: "user",
        entityId: String(after.id),
        action: "update",
        before: { id: before.id, email: before.email, role: before.role, password_changed: false },
        after: {
          id: after.id,
          email: after.email,
          role: after.role,
          password_changed: Boolean(flags.password),
        },
      });
      return { action: "promoted" as const, user: after, auth: before.auth_source };
    }

    if (!flags.password) {
      throw new Error(
        `No user with email ${flags.email}. To create a local admin, pass --password (and optional --username).`,
      );
    }

    const username = flags.username ?? usernameFromEmail(flags.email);
    const subject = `local:${username}`;
    const dupe = await queryOne<{ id: number }>(
      "SELECT id FROM users WHERE lower(username) = $1 OR subject = $2 OR lower(email) = $3",
      [username, subject, flags.email],
      db,
    );
    if (dupe) {
      throw new Error(`Username "${username}" is already taken. Pass a different --username.`);
    }

    const passwordHash = await hashPassword(flags.password);
    const created = (await queryOne<{ id: number; email: string; username: string | null; role: Role }>(
      `INSERT INTO users (subject, email, name, username, password_hash, auth_source, role)
       VALUES ($1, $2, $3, $4, $5, 'local', 'admin')
       RETURNING id, email, username, role`,
      [subject, flags.email, flags.name?.trim() || null, username, passwordHash],
      db,
    ))!;
    await writeAudit(db, {
      actor,
      entity: "user",
      entityId: String(created.id),
      action: "create",
      after: {
        id: created.id,
        email: created.email,
        username: created.username,
        role: created.role,
        auth_source: "local",
      },
    });
    return { action: "created" as const, user: created, auth: "local" as const };
  });

  if (result.action === "promoted") {
    console.log(`OK — ${result.user.email} is now admin (id ${result.user.id}, ${result.auth}).`);
    if (flags.password) console.log("Local password updated.");
  } else {
    console.log(
      `OK — created local admin ${result.user.email} (username: ${result.user.username}, id ${result.user.id}).`,
    );
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await getPool().end().catch(() => undefined);
  });
