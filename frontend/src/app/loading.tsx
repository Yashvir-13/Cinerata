import { BrowseSkeleton } from "@/components/skeletons";

export default function Loading() {
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-12 pb-20 sm:px-8 lg:px-12">
      <div className="border-b border-hairline pb-8 space-y-5">
        <div className="editorial-skeleton h-3.5 w-52" />
        <div className="editorial-skeleton h-12 w-full max-w-[620px]" />
        <div className="editorial-skeleton h-12 w-full" />
      </div>
      <BrowseSkeleton />
    </div>
  );
}
