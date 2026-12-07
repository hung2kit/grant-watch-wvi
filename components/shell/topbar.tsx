import * as React from "react";

export function TopBar({ children, user }: { children?: React.ReactNode; user: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 flex h-[51px] items-center justify-end gap-3 border-b border-t-[3px] border-line border-t-brand bg-surface px-4 lg:px-6">
      {children}
      {user}
    </header>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}
