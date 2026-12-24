"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown } from "lucide-react";

import { useAuth } from "./auth-provider";
import { ThemeToggle } from "./theme-toggle";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Browse", match: (p: string) => p === "/" || p.startsWith("/notes/") },
  { href: "/submit", label: "Submit", match: (p: string) => p.startsWith("/submit") },
  { href: "/guide", label: "Guide", match: (p: string) => p.startsWith("/guide") },
];

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const shortName = React.useMemo(() => {
    if (!user) return "";
    if (user.displayName) {
      return user.displayName.split(" ")[0].toUpperCase();
    }
    return user.email.split("@")[0].toUpperCase().slice(0, 12);
  }, [user]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    await signOut();
    if (pathname.startsWith("/submit")) {
      router.refresh();
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-hairline bg-bg">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
        <Link
          href="/"
          className="font-display text-[1.5rem] font-medium leading-none tracking-[-0.025em] text-ink whitespace-nowrap shrink-0"
        >
          Cinerata
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-3 sm:gap-6 lg:gap-8">
          <ul className="flex items-center gap-3 sm:gap-6 lg:gap-8">
            {NAV_ITEMS.map((item) => {
              const active = item.match(pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex min-h-9 items-center font-mono text-xs uppercase tracking-[0.08em] transition-colors duration-150 whitespace-nowrap",
                      active
                        ? "border-b border-accent text-accent"
                        : "border-b border-transparent text-muted hover:text-ink"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <span className="hidden h-3.5 w-px bg-hairline sm:inline-block" aria-hidden="true" />
          <ThemeToggle />

          {user ? (
            <Popover open={menuOpen} onOpenChange={setMenuOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="inline-flex min-h-9 items-center gap-1.5 border border-hairline bg-mat px-2.5 py-1.5 font-mono text-xs uppercase tracking-[0.06em] text-ink transition-colors hover:border-ink cursor-pointer whitespace-nowrap"
                >
                  <span className="hidden sm:inline">
                    {shortName} · {user.role}
                  </span>
                  <span className="sm:hidden">{shortName}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 border-ink p-0">
                <div className="border-b border-hairline bg-mat px-4 py-3">
                  <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
                    Role: {user.role}
                  </div>
                  <div className="mt-0.5 truncate text-sm text-ink">{user.email}</div>
                </div>
                <div className="divide-y divide-hairline">
                  <Link
                    href="/submit"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-mat"
                  >
                    Submit a Note
                  </Link>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="block w-full px-4 py-2.5 text-left font-mono text-xs uppercase tracking-[0.08em] text-muted transition-colors hover:bg-mat hover:text-accent cursor-pointer"
                  >
                    Sign out
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          ) : (
            <Link
              href="/login"
              aria-current={pathname.startsWith("/login") ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center font-mono text-xs uppercase tracking-[0.08em] transition-colors whitespace-nowrap",
                pathname.startsWith("/login")
                  ? "border-b border-accent text-accent"
                  : "border-b border-transparent text-ink hover:text-accent"
              )}
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
      {/* Scroll-driven top hairline indicator */}
      <div
        className="reading-progress-hairline h-[1px] w-full bg-accent"
        aria-hidden="true"
      />
    </header>
  );
}
