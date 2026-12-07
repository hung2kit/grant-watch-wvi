"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <Card className="max-w-xl px-5 py-6" role="alert">
      <h1 className="text-base font-semibold text-ink">This page could not be loaded</h1>
      <p className="mt-1 text-[13px] text-muted">
        Something went wrong on the server. Your data is safe. Try again, and if it keeps happening, send the reference below to whoever runs Grant
        Watch.
      </p>
      {error.digest ? <p className="mt-2 font-mono text-[12px] text-muted">Reference: {error.digest}</p> : null}
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={reset}>
          Try again
        </Button>
        <Button asChild>
          <Link href="/">Go to the dashboard</Link>
        </Button>
      </div>
    </Card>
  );
}
