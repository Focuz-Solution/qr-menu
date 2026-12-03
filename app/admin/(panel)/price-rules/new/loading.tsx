import { FormCardSkeleton, Loading } from "@/components/Skeletons";
import { Skeleton } from "@/components/ui/skeleton";

// Add / edit rule: back link, title, form cards on the left, status + preview on the right
export default function RuleFormLoading() {
  return (
    <Loading>
      <Skeleton className="mb-4 h-5 w-24" />
      <Skeleton className="h-8 w-40 md:h-9" />
      <Skeleton className="mt-2 mb-6 h-4 w-72 max-w-full" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
        <div className="flex flex-col gap-4">
          <FormCardSkeleton fields={4} />
          <FormCardSkeleton fields={2} />
          <FormCardSkeleton fields={2} />
        </div>
        <div className="flex flex-col gap-4">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-80 w-full rounded-2xl" />
        </div>
      </div>
    </Loading>
  );
}
