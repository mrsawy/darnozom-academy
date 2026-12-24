import { Skeleton } from '@/components/atoms/skeleton';

/** Placeholder for the tasks board: a header with counters, an attendance strip and a few task rows. */
export function MyWorkBoardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-4 rounded-xl border p-4" aria-hidden>
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="flex gap-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-6 w-20 rounded-full" />
        ))}
      </div>
      <Skeleton className="h-16 w-full" />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-24 w-full" />
      ))}
    </div>
  );
}
