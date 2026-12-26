"use client";

import * as React from "react";
import { useTheme } from "next-themes";

function updateColorSchemeMeta(value: "light" | "dark" | "light dark") {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = value;
  }
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== "color-scheme") return;
      if (event.newValue === "light" || event.newValue === "dark") {
        updateColorSchemeMeta(event.newValue);
        setTheme(event.newValue);
      } else {
        updateColorSchemeMeta("light dark");
        setTheme("system");
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [setTheme]);

  // Keep <meta name="color-scheme"> synchronized whenever theme resolves.
  React.useEffect(() => {
    if (!mounted) return;
    try {
      const stored = window.localStorage.getItem("color-scheme");
      if (stored === "light" || stored === "dark") {
        updateColorSchemeMeta(stored);
      } else {
        updateColorSchemeMeta("light dark");
      }
    } catch {
      updateColorSchemeMeta("light dark");
    }
  }, [mounted, resolvedTheme]);

  const handleToggle = () => {
    const current = resolvedTheme === "dark" ? "dark" : "light";
    const target: "light" | "dark" = current === "dark" ? "light" : "dark";

    const applyTheme = () => {
      const systemIsDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
      const systemTheme: "light" | "dark" = systemIsDark ? "dark" : "light";

      // Modern Web Guidance: if target matches OS preference, drop the stored override
      // so the page follows future OS schedule changes again.
      try {
        if (target === systemTheme) {
          setTheme("system");
          window.localStorage.removeItem("color-scheme");
          updateColorSchemeMeta("light dark");
        } else {
          window.localStorage.setItem("color-scheme", target);
          updateColorSchemeMeta(target);
          setTheme(target);
        }
      } catch {
        updateColorSchemeMeta(target);
        setTheme(target);
      }
    };

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canTransition =
      !reducedMotion &&
      document.visibilityState === "visible" &&
      "startViewTransition" in document;

    if (canTransition) {
      try {
        const transition = (
          document as Document & {
            startViewTransition: (cb: () => void) => {
              ready?: Promise<void>;
              finished?: Promise<void>;
              updateCallbackDone?: Promise<void>;
            };
          }
        ).startViewTransition(applyTheme);
        // Prevent aborted snapshot captures (e.g. rapid toggles) from surfacing as unhandled errors.
        void transition.ready?.catch(() => {});
        void transition.finished?.catch(() => {});
        void transition.updateCallbackDone?.catch(() => {});
      } catch {
        applyTheme();
      }
    } else {
      applyTheme();
    }
  };

  const isDark = mounted && resolvedTheme === "dark";
  const label = isDark ? "Worklight" : "Screening";
  const title = isDark ? "Turn worklight on (Light mode)" : "Dim to screening room (Dark mode)";

  return (
    <button
      type="button"
      onClick={handleToggle}
      title={mounted ? title : "Toggle studio lighting"}
      aria-label={mounted ? title : "Toggle studio lighting"}
      className="group inline-flex min-h-9 min-w-[6.1rem] items-center justify-end gap-2 font-mono text-[11px] uppercase tracking-[0.08em] text-current opacity-85 transition-opacity duration-150 hover:opacity-100 cursor-pointer whitespace-nowrap"
    >
      {/* Minimal Fresnel studio lamp: beam lights up in Light (Worklight), dims in Dark (Screening) */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-4 w-4 shrink-0"
        aria-hidden="true"
      >
        {/* Housing body + barn-door lip */}
        <path
          d="M4 9.5h7.5v5H4a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path
          d="M11.5 9.5 14 7v10l-2.5-2.5"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {/* Soft lamp beam cone shown when Worklight is active or when switching to it */}
        <path
          d="M15.5 10.5 21 7.5M16 12h5.5M15.5 13.5 21 16.5"
          stroke={isDark ? "currentColor" : "var(--hero-accent-active, var(--accent))"}
          strokeWidth="1.4"
          strokeLinecap="round"
          className={
            mounted
              ? isDark
                ? "opacity-35 transition-opacity duration-200 group-hover:opacity-95"
                : "opacity-100 transition-opacity duration-200"
              : "opacity-30"
          }
        />
      </svg>
      <span className={mounted ? "opacity-100" : "opacity-0"}>
        {mounted ? label : "Screening"}
      </span>
    </button>
  );
}
