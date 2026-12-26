import * as React from "react";

import { SubmitStudioClient } from "@/components/submit-studio-client";

export const metadata = {
  title: "Submit a Scene Note",
};

export default function SubmitPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1120px] px-5 py-16 sm:px-8 lg:px-12">
          <div className="editorial-skeleton mb-8 h-12 w-72" />
          <div className="editorial-skeleton h-72 w-full" />
        </div>
      }
    >
      <SubmitStudioClient />
    </React.Suspense>
  );
}
