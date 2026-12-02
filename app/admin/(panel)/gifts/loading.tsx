import { ListPageSkeleton } from "@/components/Skeletons";

export default function GiftsLoading() {
  return <ListPageSkeleton rows={5} columns={[{ width: "w-40" }, { width: "w-16", end: true }, { width: "w-16", end: true }]} />;
}
