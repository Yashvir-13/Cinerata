export function BrowseSkeleton() {
  return (
    <div className="pt-10" aria-busy="true" aria-label="Loading scene notes">
      {/* Featured lead skeleton */}
      <div className="grid grid-cols-12 gap-8 border-b border-hairline pb-12 lg:gap-10">
        <div className="col-span-12 lg:col-span-7">
          <div className="border border-hairline bg-mat p-2">
            <div className="editorial-skeleton aspect-[16/9] w-full" />
          </div>
        </div>
        <div className="col-span-12 flex flex-col justify-between gap-6 pt-1 lg:col-span-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="editorial-skeleton h-4 w-24" />
              <div className="editorial-skeleton h-4 w-20" />
            </div>
            <div className="editorial-skeleton h-12 w-full" />
            <div className="editorial-skeleton h-12 w-4/5" />
            <div className="editorial-skeleton h-4 w-48" />
            <div className="editorial-skeleton h-4 w-full" />
            <div className="editorial-skeleton h-4 w-3/4" />
          </div>
          <div className="border-t border-hairline pt-5">
            <div className="editorial-skeleton h-4 w-28" />
          </div>
        </div>
      </div>

      {/* 2-up editorial row skeleton */}
      <div className="grid grid-cols-1 gap-x-12 gap-y-12 pt-12 md:grid-cols-2">
        {[0, 1].map((idx) => (
          <div key={idx} className="border-t border-hairline pt-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="editorial-skeleton h-3.5 w-32" />
              <div className="editorial-skeleton h-3.5 w-16" />
            </div>
            <div className="border border-hairline bg-mat p-2">
              <div className="editorial-skeleton aspect-[16/9] w-full" />
            </div>
            <div className="editorial-skeleton h-8 w-5/6" />
            <div className="editorial-skeleton h-4 w-full" />
            <div className="editorial-skeleton h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function NoteDetailSkeleton() {
  return (
    <div
      className="mx-auto max-w-[1280px] px-5 pt-10 pb-24 sm:px-8 lg:px-12"
      aria-busy="true"
      aria-label="Loading scene note"
    >
      <div className="border-b border-hairline pb-8 space-y-4">
        <div className="editorial-skeleton h-4 w-56" />
        <div className="editorial-skeleton h-14 w-3/4" />
        <div className="editorial-skeleton h-5 w-1/2" />
      </div>
      <div className="grid grid-cols-12 gap-10 pt-10">
        <div className="col-span-12 space-y-6 lg:col-span-8">
          <div className="border border-hairline bg-mat p-3">
            <div className="editorial-skeleton aspect-[16/9] w-full" />
          </div>
          <div className="space-y-3 border-t border-hairline pt-8">
            <div className="editorial-skeleton h-4 w-28" />
            <div className="editorial-skeleton h-4 w-full" />
            <div className="editorial-skeleton h-4 w-11/12" />
            <div className="editorial-skeleton h-4 w-4/5" />
          </div>
        </div>
        <aside className="col-span-12 lg:col-span-4">
          <div className="border border-hairline bg-mat p-6 space-y-4">
            <div className="editorial-skeleton h-4 w-36" />
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex justify-between border-t border-hairline pt-3">
                <div className="editorial-skeleton h-3.5 w-16" />
                <div className="editorial-skeleton h-3.5 w-24" />
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
