import { Skeleton } from '../../../components/ui/States'

export default function GroupsSkeleton({ rows = 5 }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="border-b border-line bg-canvas/70 px-5 py-3.5">
        <Skeleton className="h-3 w-24" />
      </div>
      <div className="space-y-3 p-4">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 rounded-xl border border-line px-4 py-4">
            <Skeleton className="hidden h-8 w-8 rounded-full lg:block" />
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="hidden h-4 w-1/6 md:block" />
            <Skeleton className="hidden h-4 w-1/6 md:block" />
            <Skeleton className="ml-auto h-6 w-20 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  )
}
