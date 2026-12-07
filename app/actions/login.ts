"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";

function safeCallback(raw: FormDataEntryValue | null): string {
  const v = typeof raw === "string" ? raw : "";
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/login")) return "/";
  return v;
}

/** Local username/password sign-in. On success Auth.js throws a redirect. */
export async function loginWithPassword(
  _prev: { error?: string } | undefined,
  formData: FormData,
): Promise<{ error?: string }> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const callbackUrl = safeCallback(formData.get("callbackUrl"));
  if (!username || !password) return { error: "Enter your username and password." };

  try {
    await signIn("credentials", { username, password, redirectTo: callbackUrl });
    return {};
  } catch (err) {
    if (err instanceof AuthError) {
      return { error: "That username or password is not right." };
    }
    throw err;
  }
}
