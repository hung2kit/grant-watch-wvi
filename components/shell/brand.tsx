import { cn } from "@/lib/utils";

/** World Vision wordmark with the product name. `compact` shows only the mark (collapsed sidebar). */
export function Brand({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-brand text-[11px] font-bold tracking-tight text-white">
        WV
      </span>
      <span className={cn("min-w-0 leading-tight", compact && "sr-only")}>
        <span className="block truncate text-[13px] font-bold text-brand">World Vision</span>
        <span className="block truncate text-[12px] font-medium text-ink">Grant Watch</span>
      </span>
    </span>
  );
}
