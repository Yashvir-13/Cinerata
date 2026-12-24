import * as React from "react";

import { BrowseClient } from "@/components/browse-client";
import { BrowseSkeleton } from "@/components/skeletons";

export default function HomePage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-5 pt-12 pb-20 sm:px-8 lg:px-12">
          <BrowseSkeleton />
        </div>
      }
    >
      <BrowseClient />
    </React.Suspense>
  );
}
