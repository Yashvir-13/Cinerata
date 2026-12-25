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
  const nextLabel = isDark ? "Light" : "Dark";

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={`Switch to ${nextLabel.toLowerCase()} mode`}
      className="inline-flex min-h-9 items-center gap-2 font-mono text-xs uppercase tracking-[0.08em] text-muted transition-colors duration-150 hover:text-ink cursor-pointer"
    >
      <span
        className={
          isDark
            ? "inline-block h-2.5 w-2.5 border border-ink bg-transparent transition-colors duration-150"
            : "inline-block h-2.5 w-2.5 border border-ink bg-ink transition-colors duration-150"
        }
        aria-hidden="true"
      />
      <span>{mounted ? nextLabel : "Theme"}</span>
    </button>
  );
}
