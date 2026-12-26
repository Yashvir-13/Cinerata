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
  { href: "/films", label: "Films", match: (p: string) => p.startsWith("/films") },
  { href: "/people", label: "Crew", match: (p: string) => p.startsWith("/people") },
  { href: "/guide", label: "Guide", match: (p: string) => p.startsWith("/guide") },
  { href: "/submit", label: "Submit", match: (p: string) => p.startsWith("/submit") },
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
    const onScroll = () => {
      if (pathname === "/") {
        const hero = document.getElementById("cinerata-hero");
        if (hero) {
          // Stay in ivory-on-dark hero mode until the hero edge clears the sticky header.
          setScrolled(hero.getBoundingClientRect().bottom <= 68);
          return;
        }
      }
      setScrolled(window.scrollY > 12);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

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
  // On the homepage hero, float transparently with ivory ink over the dark image scrim
  // until the visitor scrolls down past the masthead edge.
  const isHeroOverlay = pathname === "/" && !scrolled;

  return (
    <header
      data-hero-header={isHeroOverlay ? "true" : "false"}
      style={
        isHeroOverlay
          ? ({ "--hero-accent-active": "var(--hero-accent)" } as React.CSSProperties)
          : undefined
      }
      className={cn(
        "z-30 transition-colors duration-200",
        pathname === "/" ? "fixed inset-x-0 top-0" : "sticky top-0",
        isHeroOverlay
          ? "border-b border-transparent bg-gradient-to-b from-black/62 via-black/28 to-transparent text-[#f3efe8]"
          : scrolled
            ? "header-frosted border-b border-hairline text-ink"
            : "border-b border-hairline bg-bg/95 text-ink"
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-5 sm:px-8 lg:px-12">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 font-display text-[1.45rem] font-medium leading-none tracking-[-0.025em] text-current whitespace-nowrap shrink-0"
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
                        ? isHeroOverlay
                          ? "border-b-[1.5px] border-[var(--hero-accent)] text-current"
                          : "border-b-[1.5px] border-accent text-current"
                        : "border-b border-transparent opacity-75 hover:opacity-100"
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>

          <span
            className={cn("h-3.5 w-px", isHeroOverlay ? "bg-white/25" : "bg-hairline")}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label="Open search (Command K)"
            className="inline-flex min-h-9 items-center gap-2 font-mono text-xs uppercase tracking-[0.06em] opacity-80 transition-opacity hover:opacity-100 cursor-pointer whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            <span
              className={cn(
                "hidden px-1.5 py-0.5 text-[10px] tracking-[0.04em] lg:inline-block",
                isHeroOverlay
                  ? "border border-white/25 bg-black/25 text-white/80"
                  : "border border-hairline bg-mat text-muted"
              )}
            >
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
                  className={cn(
                    "inline-flex min-h-9 items-center gap-1.5 px-3 py-1.5 font-mono text-xs uppercase tracking-[0.06em] transition-colors cursor-pointer whitespace-nowrap",
                    isHeroOverlay
                      ? "border border-white/25 bg-black/25 text-[#f3efe8] hover:border-white/60"
                      : "border border-hairline bg-mat text-ink hover:border-ink"
                  )}
                >
                  <span>{shortName}</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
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
                  : "border-b border-transparent text-current opacity-90 hover:opacity-100"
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
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center transition-colors cursor-pointer",
              isHeroOverlay
                ? "text-[#f3efe8] opacity-90 hover:opacity-100"
                : "text-ink hover:text-accent"
            )}
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </button>
          <ThemeToggle />
          <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
            <DialogTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className={cn(
                  "inline-flex h-9 w-9 items-center justify-center transition-colors cursor-pointer",
                  isHeroOverlay
                    ? "text-[#f3efe8] opacity-90 hover:opacity-100"
                    : "text-ink hover:text-accent"
                )}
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
