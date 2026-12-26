"use client";

import * as React from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Unhandled route error:", error);
  }, [error]);

  return (
    <div className="mx-auto max-w-[680px] px-5 py-24 text-center sm:px-8">
      <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
        Something went wrong
      </p>
      <h1 className="mb-4 font-display text-4xl font-medium tracking-[-0.025em] text-ink">
        Could not load this page.
      </h1>
      <p className="mx-auto mb-8 max-w-[44ch] text-sm leading-relaxed text-muted">
        Try refreshing the view or return to the archive while we sort this out.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button type="button" variant="accent" onClick={reset}>
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Back to Browse</Link>
        </Button>
      </div>
    </div>
  );
}
