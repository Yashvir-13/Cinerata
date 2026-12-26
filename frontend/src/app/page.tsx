import * as React from "react";

import { BrowseClient } from "@/components/browse-client";
import { BrowseSkeleton } from "@/components/skeletons";
import { fetchServerDepartments, fetchServerNotes } from "@/lib/server-api";

export default async function HomePage() {
  const [initialDepartments, initialNotes] = await Promise.all([
    fetchServerDepartments(),
    fetchServerNotes({ sort: "newest", limit: 24, offset: 0 }),
  ]);

  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1280px] px-5 pt-12 pb-20 sm:px-8 lg:px-12">
          <BrowseSkeleton />
        </div>
      }
    >
      <BrowseClient
        initialDepartments={initialDepartments}
        initialNotes={initialNotes}
      />
    </React.Suspense>
  );
}
