"use client";

import { DropdownMenu } from "radix-ui";
import { ChevronDown, LogOut } from "lucide-react";
import { signOutAction } from "@/app/actions/auth";
import type { CurrentUser } from "@/lib/auth";

export function UserMenu({ user }: { user: Pick<CurrentUser, "name" | "email" | "role"> }) {
  const label = user.name || user.email;
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger className="flex h-8 items-center gap-2 rounded-md px-2 text-[13px] hover:bg-canvas">
        <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-canvas text-[11px] font-semibold">
          {label.slice(0, 1).toUpperCase()}
        </span>
        <span className="hidden max-w-40 truncate md:inline">{label}</span>
        <ChevronDown className="size-3.5 text-muted" aria-hidden />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-56 rounded-md border border-line bg-surface p-1 text-[13px] shadow-[0_10px_30px_rgba(17,24,39,0.14)]"
        >
          <div className="px-2 py-1.5">
            <div className="truncate font-medium">{label}</div>
            <div className="truncate text-muted">{user.email}</div>
            <div className="mt-1 text-[12px] capitalize text-muted">Role: {user.role}</div>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <form action={signOutAction}>
            <DropdownMenu.Item asChild>
              <button
                type="submit"
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left outline-none data-[highlighted]:bg-canvas"
              >
                <LogOut className="size-4" aria-hidden /> Sign out
              </button>
            </DropdownMenu.Item>
          </form>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
