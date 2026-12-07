import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading">
      <Skeleton className="mb-1.5 h-6 w-48" />
      <Skeleton className="mb-5 h-4 w-80 max-w-full" />
      <div className="mb-3 flex flex-wrap gap-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-8 w-32" />
        <Skeleton className="h-8 w-40" />
      </div>
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="border-b border-line bg-header px-3 py-2.5">
          <Skeleton className="h-3.5 w-1/3" />
        </div>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-3 py-3 last:border-b-0">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-10" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="hidden h-4 w-24 md:block" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
