import * as React from "react";
import { cn } from "@/lib/utils";

const tones = {
  neutral: "bg-fit-low-bg text-fit-low-fg",
  high: "bg-fit-high-bg text-fit-high-fg",
  medium: "bg-fit-medium-bg text-fit-medium-fg",
  low: "bg-fit-low-bg text-fit-low-fg",
  ok: "bg-fit-high-bg text-ok",
  danger: "bg-danger-bg text-danger",
  warn: "bg-warn-bg text-warn",
  info: "bg-brand-soft text-[#a84400]",
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({
  tone = "neutral",
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: BadgeTone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md px-1.5 py-0.5 text-[12px] font-medium leading-4",
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
