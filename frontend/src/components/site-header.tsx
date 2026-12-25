"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChevronDown, Menu, Search } from "lucide-react";

import { useAuth } from "./auth-provider";
import { BrandMark } from "./brand-mark";
import { GlobalSearchDialog } from "./global-search-dialog";
import { ThemeToggle } from "./theme-toggle";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "./ui/dialog";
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
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const shortName = React.useMemo(() => {
    if (!user) return "";
    if (user.displayName) {
      return user.displayName.split(" ")[0];
    }
    return user.email.split("@")[0].slice(0, 14);
  }, [user]);

  const handleSignOut = async () => {
    setMenuOpen(false);
    setMobileOpen(false);
    await signOut();
    if (
      pathname.startsWith("/submit") ||
      pathname.startsWith("/drafts") ||
      pathname.startsWith("/review") ||
      pathname.startsWith("/account")
    ) {
      router.refresh();
    }
  };

  const isCurator = user?.role === "curator" || user?.role === "admin";

  return (
    <header
      className={cn(
        "sticky top-0 z-30 border-b border-hairline transition-colors duration-200",
        scrolled ? "header-frosted" : "bg-bg/95"
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <Link
          href="/"
          className="inline-flex items-center gap-2 font-display text-[1.5rem] font-medium leading-none tracking-[-0.025em] text-ink whitespace-nowrap shrink-0"
        >
          <BrandMark />
          <span>Cinerata</span>
        </Link>

        {/* Desktop navigation */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-6 md:flex lg:gap-8"
        >
          <ul className="flex items-center gap-6 lg:gap-8">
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
                        ? "border-b-[1.5px] border-accent text-ink"
                        : "border-b border-transparent text-muted hover:text-ink"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <span className="h-3.5 w-px bg-hairline" aria-hidden="true" />
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search (Command K)"
            className="inline-flex min-h-9 items-center gap-2 font-mono text-xs uppercase tracking-[0.06em] text-muted transition-colors hover:text-ink cursor-pointer whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden border border-hairline bg-mat px-1.5 py-0.5 text-[10px] tracking-[0.04em] text-muted lg:inline-block">
              ⌘K
            </span>
          </button>
          <ThemeToggle />

          {user ? (
            <Popover open={menuOpen} onOpenChange={setMenuOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="inline-flex min-h-9 items-center gap-1.5 border border-hairline bg-mat px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] text-ink transition-colors hover:border-ink cursor-pointer whitespace-nowrap"
                >
                  <span>{shortName}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 border-ink p-0">
                <div className="border-b border-hairline bg-mat px-4 py-3">
                  <div className="truncate text-sm font-medium text-ink">
                    {user.displayName || shortName}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-muted">{user.email}</div>
                </div>
                <div className="divide-y divide-hairline">
                  <Link
                    href="/drafts"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-mat"
                  >
                    My Drafts
                  </Link>
                  {isCurator && (
                    <Link
                      href="/review"
                      onClick={() => setMenuOpen(false)}
                      className="block px-4 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-mat"
                    >
                      Review Queue
                    </Link>
                  )}
                  <Link
                    href="/account"
                    onClick={() => setMenuOpen(false)}
                    className="block px-4 py-2.5 font-mono text-xs uppercase tracking-[0.08em] text-ink transition-colors hover:bg-mat"
                  >
                    Account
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

        {/* Mobile controls (prevents horizontal clipping on 375–390px viewports) */}
        <div className="flex items-center gap-2.5 md:hidden">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search"
            className="inline-flex h-9 w-9 items-center justify-center border border-hairline bg-mat text-ink hover:border-ink cursor-pointer"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <ThemeToggle />
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center border border-hairline bg-mat text-ink hover:border-ink cursor-pointer"
              >
                <Menu className="h-4 w-4" aria-hidden="true" />
              </button>
            </DialogTrigger>
            <DialogContent className="top-4 left-1/2 w-[min(100%-2rem,24rem)] -translate-x-1/2 translate-y-0 p-0">
              <DialogHeader className="border-b border-hairline px-5 py-4">
                <DialogTitle className="flex items-center gap-2 text-xl">
                  <BrandMark />
                  <span>Cinerata</span>
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Site navigation
                </DialogDescription>
              </DialogHeader>

              <nav aria-label="Mobile navigation" className="divide-y divide-hairline">
                {NAV_ITEMS.map((item) => {
                  const active = item.match(pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "block px-5 py-3.5 font-mono text-xs uppercase tracking-[0.08em]",
                        active ? "bg-mat text-accent" : "text-ink hover:bg-mat"
                      )}
                    >
                      {item.label}
                    </Link>
                  );
                })}

                {user ? (
                  <>
                    <div className="bg-mat px-5 py-3">
                      <div className="truncate text-sm font-medium text-ink">
                        {user.displayName || shortName}
                      </div>
                      <div className="truncate text-xs text-muted">{user.email}</div>
                    </div>
                    <Link
                      href="/drafts"
                      onClick={() => setMobileOpen(false)}
                      className="block px-5 py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-mat"
                    >
                      My Drafts
                    </Link>
                    {isCurator && (
                      <Link
                        href="/review"
                        onClick={() => setMobileOpen(false)}
                        className="block px-5 py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-mat"
                      >
                        Review Queue
                      </Link>
                    )}
                    <Link
                      href="/account"
                      onClick={() => setMobileOpen(false)}
                      className="block px-5 py-3.5 font-mono text-xs uppercase tracking-[0.08em] text-ink hover:bg-mat"
                    >
                      Account
                    </Link>
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="block w-full px-5 py-3.5 text-left font-mono text-xs uppercase tracking-[0.08em] text-muted hover:bg-mat hover:text-accent cursor-pointer"
                    >
                      Sign out
                    </button>
                  </>
                ) : (
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    aria-current={pathname.startsWith("/login") ? "page" : undefined}
                    className={cn(
                      "block px-5 py-3.5 font-mono text-xs uppercase tracking-[0.08em]",
                      pathname.startsWith("/login")
                        ? "bg-mat text-accent"
                        : "text-ink hover:bg-mat"
                    )}
                  >
                    Sign in
                  </Link>
                )}
              </nav>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Scroll-driven top hairline indicator */}
      <div
        className="reading-progress-hairline h-[1px] w-full bg-accent"
        aria-hidden="true"
      />
      <GlobalSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </header>
  );
}
