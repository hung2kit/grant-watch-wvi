import { isOidcConfigured } from "@/lib/auth";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  NoEmail: "Your identity provider did not share an email address. Ask your administrator to release the email claim.",
  AccessDenied: "Your account is not allowed to sign in to Grant Watch.",
  Configuration: "Single sign-on is not configured correctly on the server. You can still use a local username and password.",
  Verification: "The sign-in link expired. Start again.",
  CredentialsSignin: "That username or password is not right.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; signedOut?: string; callbackUrl?: string }>;
}) {
  const sp = await searchParams;
  const message = sp.error ? (ERRORS[sp.error] ?? "Sign-in did not complete. Try again.") : null;

  const banner = message ? (
    <p role="alert" className="mb-4 rounded-md bg-danger-bg px-3 py-2 text-[13px] text-danger">
      {message}
    </p>
  ) : sp.signedOut ? (
    <p className="mb-4 text-[13px] text-muted">You have signed out.</p>
  ) : null;

  return (
    <main className="grid min-h-screen place-items-center border-t-[3px] border-brand px-4">
      <LoginForm
        oidcEnabled={isOidcConfigured()}
        oidcName={process.env.AUTH_OIDC_NAME || "single sign-on"}
        callbackUrl={sp.callbackUrl}
        banner={banner}
      />
    </main>
  );
}
