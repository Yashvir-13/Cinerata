import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[1280px] px-5 py-24 text-center sm:px-8 lg:px-12">
      <p className="mb-3 font-mono text-xs uppercase tracking-[0.08em] text-muted">
        404 / Not Found
      </p>
      <h1 className="mb-4 font-display text-4xl font-medium text-ink">
        This page could not be found.
      </h1>
      <p className="mx-auto mb-8 max-w-[46ch] text-muted">
        Check the link or head back to browse published Scene Notes.
      </p>
      <Button asChild variant="outline">
        <Link href="/">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Browse
        </Link>
      </Button>
    </div>
  );
}
