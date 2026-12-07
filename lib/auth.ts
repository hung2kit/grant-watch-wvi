import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { cache } from "react";
import { query, queryOne } from "./db/client";
import { findLocalUserForLogin, touchLastLogin } from "./db/users";
import { HttpError } from "./errors";
import { verifyPassword } from "./password";

export type Role = "viewer" | "editor" | "admin";
const RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2 };

export interface CurrentUser {
  id: number;
  subject: string;
  email: string;
  name: string | null;
  role: Role;
}

declare module "next-auth" {
  interface Session {
    subject?: string;
  }
}

export { HttpError };

if (!process.env.AUTH_URL && process.env.APP_BASE_URL) {
  process.env.AUTH_URL = process.env.APP_BASE_URL;
}

const secureCookies = (process.env.APP_BASE_URL ?? "").startsWith("https://");

interface OidcProfile {
  sub: string;
  email?: string;
  preferred_username?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
}

async function provisionOidcUser(p: { sub: string; email: string; name: string | null }): Promise<CurrentUser> {
  const rows = await query<CurrentUser>(
    `INSERT INTO users (subject, email, name, auth_source, last_login)
     VALUES ($1, $2, $3, 'oidc', now())
     ON CONFLICT (subject) DO UPDATE
       SET email = EXCLUDED.email, name = COALESCE(EXCLUDED.name, users.name), last_login = now()
     RETURNING id, subject, email, name, role`,
    [p.sub, p.email, p.name],
  );
  return rows[0]!;
}

const oidcConfigured = Boolean(
  process.env.AUTH_OIDC_ISSUER && process.env.AUTH_OIDC_CLIENT_ID && process.env.AUTH_OIDC_CLIENT_SECRET,
);

const providers: NextAuthConfig["providers"] = [
  Credentials({
    id: "credentials",
    name: "Username and password",
    credentials: {
      username: { label: "Username", type: "text" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const username = typeof credentials?.username === "string" ? credentials.username : "";
      const password = typeof credentials?.password === "string" ? credentials.password : "";
      if (!username || !password) return null;
      const row = await findLocalUserForLogin(username);
      if (!row?.password_hash) return null;
      const ok = await verifyPassword(password, row.password_hash);
      if (!ok) return null;
      await touchLastLogin(row.subject);
      return {
        id: row.subject,
        email: row.email,
        name: row.name,
      };
    },
  }),
];

if (oidcConfigured) {
  providers.push({
    id: "oidc",
    name: process.env.AUTH_OIDC_NAME || "Single sign-on",
    type: "oidc",
    issuer: process.env.AUTH_OIDC_ISSUER,
    clientId: process.env.AUTH_OIDC_CLIENT_ID,
    clientSecret: process.env.AUTH_OIDC_CLIENT_SECRET,
    authorization: { params: { scope: process.env.AUTH_OIDC_SCOPES || "openid profile email" } },
    checks: ["pkce", "state", "nonce"],
    profile(profile: OidcProfile) {
      return {
        id: profile.sub,
        email: profile.email ?? profile.preferred_username ?? null,
        name: profile.name ?? ([profile.given_name, profile.family_name].filter(Boolean).join(" ") || null),
      };
    },
  });
}

const config: NextAuthConfig = {
  trustHost: true,
  secret: process.env.AUTH_SECRET,
  useSecureCookies: secureCookies,
  session: { strategy: "jwt", maxAge: 12 * 60 * 60 },
  pages: { signIn: "/login", error: "/login" },
  providers,
  callbacks: {
    async signIn({ user, account, profile }) {
      if (account?.provider === "credentials") {
        return Boolean(user?.id);
      }
      const p = profile as OidcProfile | undefined;
      if (!p?.sub) return false;
      const email = p.email ?? p.preferred_username;
      if (!email) return "/login?error=NoEmail";
      return true;
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "credentials" && user) {
        token.sub = user.id;
        token.email = user.email;
        token.name = user.name;
      }
      if (profile) {
        const p = profile as OidcProfile;
        token.sub = p.sub;
        token.email = p.email ?? p.preferred_username ?? token.email;
        token.name = p.name ?? token.name;
      }
      if (account?.id_token) token.idToken = account.id_token;
      return token;
    },
    async session({ session, token }) {
      session.subject = token.sub;
      return session;
    },
  },
  events: {
    async signIn({ account, profile, user }) {
      if (account?.provider === "credentials") return;
      const p = profile as OidcProfile | undefined;
      if (!p?.sub) return;
      await provisionOidcUser({
        sub: p.sub,
        email: (p.email ?? p.preferred_username)!,
        name: p.name ?? user?.name ?? null,
      });
    },
  },
};

export const { handlers, auth, signIn, signOut } = NextAuth(config);

export function isOidcConfigured(): boolean {
  return oidcConfigured;
}

/** URL of the IdP's end-session endpoint, or null if the IdP does not advertise one. */
export async function idpLogoutUrl(idToken: string | undefined, postLogoutRedirect: string): Promise<string | null> {
  const issuer = process.env.AUTH_OIDC_ISSUER;
  if (!issuer) return null;
  try {
    const res = await fetch(`${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`, {
      cache: "force-cache",
    });
    const meta = (await res.json()) as { end_session_endpoint?: string };
    if (!meta.end_session_endpoint) return null;
    const url = new URL(meta.end_session_endpoint);
    url.searchParams.set("post_logout_redirect_uri", postLogoutRedirect);
    url.searchParams.set("client_id", process.env.AUTH_OIDC_CLIENT_ID ?? "");
    if (idToken) url.searchParams.set("id_token_hint", idToken);
    return url.toString();
  } catch {
    return null;
  }
}

/** The signed-in user with their role read from the database, so promotions apply immediately. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const subject = session?.subject;
  if (!subject) return null;
  const row = await queryOne<CurrentUser>(
    "SELECT id, subject, email, name, role FROM users WHERE subject = $1",
    [subject],
  );
  if (row) return row;
  if (!session.user?.email) return null;
  return provisionOidcUser({ sub: subject, email: session.user.email, name: session.user.name ?? null });
});

export function hasRole(user: Pick<CurrentUser, "role"> | null, min: Role): boolean {
  return !!user && RANK[user.role] >= RANK[min];
}

/** For route handlers: resolves to the user or throws a 401/403 HttpError (handled by `route()`). */
export async function requireRole(min: Role = "viewer"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new HttpError(401, "You are not signed in.");
  if (!hasRole(user, min)) throw new HttpError(403, `This action needs the ${min} role.`);
  return user;
}
