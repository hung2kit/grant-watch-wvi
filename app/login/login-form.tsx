"use client";

import { useActionState } from "react";
import Link from "next/link";
import { loginWithPassword } from "@/app/actions/login";
import { Brand } from "@/components/shell/brand";
import { Button, buttonVariants } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";

export function LoginForm({
  oidcName,
  oidcEnabled,
  callbackUrl,
  banner,
}: {
  oidcName: string;
  oidcEnabled: boolean;
  callbackUrl?: string;
  banner?: React.ReactNode;
}) {
  const [state, action, pending] = useActionState(loginWithPassword, undefined);
  const ssoHref = `/login/sso${callbackUrl ? `?callbackUrl=${encodeURIComponent(callbackUrl)}` : ""}`;

  return (
    <div className="w-full max-w-sm rounded-md border border-line bg-surface p-6">
      <h1 className="mb-4">
        <Brand />
      </h1>
      {banner}
      <p className="mb-4 text-[13px] text-muted">Sign in with a local account, or your organisation single sign-on.</p>

      <form action={action} className="space-y-3">
        {callbackUrl ? <input type="hidden" name="callbackUrl" value={callbackUrl} /> : null}
        <div>
          <Label htmlFor="login-username" className="mb-1">
            Username or email
          </Label>
          <Input
            id="login-username"
            name="username"
            autoComplete="username"
            required
            disabled={pending}
            placeholder="e.g. tester"
          />
        </div>
        <div>
          <Label htmlFor="login-password" className="mb-1">
            Password
          </Label>
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            disabled={pending}
          />
        </div>
        <FieldError>{state?.error}</FieldError>
        <Button type="submit" variant="primary" className="w-full" disabled={pending} aria-busy={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>

      {oidcEnabled ? (
        <>
          <div className="my-4 flex items-center gap-3 text-[12px] text-muted">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <Link href={ssoHref} prefetch={false} className={buttonVariants({ variant: "secondary", className: "w-full" })}>
            Sign in with {oidcName}
          </Link>
        </>
      ) : null}
    </div>
  );
}
