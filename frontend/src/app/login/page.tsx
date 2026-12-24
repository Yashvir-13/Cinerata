import * as React from "react";

import { LoginClient } from "@/components/login-client";

export const metadata = {
  title: "Sign In",
};

export default function LoginPage() {
  return (
    <React.Suspense
      fallback={
        <div className="mx-auto max-w-[1120px] px-5 py-16 sm:px-8 lg:px-12">
          <div className="editorial-skeleton h-12 w-72 mb-8" />
          <div className="editorial-skeleton h-96 w-full max-w-[600px]" />
        </div>
      }
    >
      <LoginClient />
    </React.Suspense>
  );
}
