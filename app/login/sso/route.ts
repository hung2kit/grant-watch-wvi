import { redirect } from "next/navigation";
import { isOidcConfigured, signIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

function safeCallback(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/login")) return "/";
  return raw;
}

/** Starts the OIDC flow directly, so an unauthenticated visit goes straight to the identity provider. */
export async function GET(req: Request) {
  if (!isOidcConfigured()) redirect("/login?error=Configuration");
  const callbackUrl = safeCallback(new URL(req.url).searchParams.get("callbackUrl"));
  await signIn("oidc", { redirectTo: callbackUrl });
  return new Response(null, { status: 204 });
}
