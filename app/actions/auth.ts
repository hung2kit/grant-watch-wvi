"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { decode } from "next-auth/jwt";
import { idpLogoutUrl, signOut } from "@/lib/auth";

export async function signOutAction() {
  const secure = (process.env.APP_BASE_URL ?? "").startsWith("https://");
  const cookieName = secure ? "__Secure-authjs.session-token" : "authjs.session-token";
  const raw = (await cookies()).get(cookieName)?.value;
  let idToken: string | undefined;
  if (raw && process.env.AUTH_SECRET) {
    const token = await decode({ token: raw, secret: process.env.AUTH_SECRET, salt: cookieName }).catch(() => null);
    idToken = typeof token?.idToken === "string" ? token.idToken : undefined;
  }

  await signOut({ redirect: false });
  const base = process.env.APP_BASE_URL ?? "http://localhost:3000";
  const after = `${base.replace(/\/$/, "")}/login?signedOut=1`;
  redirect((await idpLogoutUrl(idToken, after)) ?? "/login?signedOut=1");
}
