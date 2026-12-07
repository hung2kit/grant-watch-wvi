"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarClock,
  FileSearch,
  Globe,
  History,
  LayoutDashboard,
  Mail,
  Mails,
  ScrollText,
  Server,
  SlidersHorizontal,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/opportunities", label: "Opportunities", icon: FileSearch },
  { href: "/sources", label: "Websites we watch", icon: Globe },
  { href: "/recipients", label: "Recipients", icon: Mail },
  { href: "/schedule", label: "Schedule", icon: CalendarClock },
  { href: "/settings", label: "Settings", icon: SlidersHorizontal },
  { href: "/email-smtp", label: "Email SMTP", icon: Server, adminOnly: true },
  { href: "/email-template", label: "Email template", icon: Mails, adminOnly: true },
  { href: "/users", label: "Users", icon: Users, adminOnly: true },
  { href: "/runs", label: "Run history", icon: History },
  { href: "/audit", label: "Audit log", icon: ScrollText, adminOnly: true },
] as const;

export function Sidebar({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="sticky top-0 flex h-screen w-14 shrink-0 flex-col border-r border-t-[3px] border-line border-t-brand bg-surface lg:w-56"
    >
      <Link href="/" className="flex h-12 items-center border-b border-line px-3.5">
        <Brand className="lg:hidden" compact />
        <Brand className="hidden lg:flex" />
      </Link>
      <ul className="flex flex-col gap-0.5 p-2">
        {NAV.filter((n) => !("adminOnly" in n) || isAdmin).map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <li key={href}>
              <Link
                href={href}
                title={label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-8 items-center gap-2.5 rounded-md px-2.5 text-[13px] text-muted hover:bg-canvas hover:text-ink",
                  active && "bg-brand-soft font-medium text-ink before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-brand [&_svg]:text-brand",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden />
                <span className="hidden truncate lg:inline">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
