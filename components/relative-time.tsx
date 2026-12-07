"use client";

import { useEffect, useState } from "react";
import { formatDateTime, formatRelative } from "@/lib/format";

/** Relative time that re-renders every minute; the absolute time is in the tooltip. */
export function RelativeTime({ value, fallback = "never" }: { value: string | null | undefined; fallback?: string }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);
  if (!value) return <span className="text-muted">{fallback}</span>;
  return (
    <time dateTime={value} title={formatDateTime(value)} suppressHydrationWarning>
      {formatRelative(value)}
    </time>
  );
}
