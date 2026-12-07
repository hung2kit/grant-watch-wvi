import Link from "next/link";

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-canvas px-4">
      <div className="max-w-md rounded-md border border-line bg-surface px-6 py-6">
        <h1 className="text-base font-semibold text-ink">Page not found</h1>
        <p className="mt-1 text-[13px] text-muted">The address may be mistyped, or the page has moved.</p>
        <Link href="/" className="mt-4 inline-block text-[13px] font-medium text-ink underline underline-offset-2 hover:no-underline">
          Go to the dashboard
        </Link>
      </div>
    </main>
  );
}
