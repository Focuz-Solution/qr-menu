import { HeaderSkeleton, Loading, PagerSkeleton, TableSkeleton } from "@/components/Skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function PriceRulesLoading() {
  return (
    <Loading>
      <HeaderSkeleton search button />
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-22 rounded-2xl" />)}
      </div>
      <Skeleton className="mb-3 h-12 w-full rounded-md" />
      <TableSkeleton rows={5} columns={[{ width: "w-32" }, { width: "w-28", hide: "md" }, { width: "w-32", hide: "lg" }, { width: "w-20" }, { width: "w-10" }, { width: "w-16", end: true }]} />
      <PagerSkeleton />
    </Loading>
  );
}
