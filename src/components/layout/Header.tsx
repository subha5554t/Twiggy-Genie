"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  ChevronDown,
  Menu,
  X,
  MessageCircleMore,
  ReceiptText,
  UserRound,
  Plug,
  ShieldCheck,
  LogOut,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { TiffinMark } from "@/components/ui/TiffinMark";
import { useApp } from "@/components/providers/AppProvider";
import { cn } from "@/lib/cn";
import { CITIES, type City } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/genie", label: "Genie" },
  { href: "/orders", label: "Orders" },
  { href: "/profile", label: "Profile" },
  { href: "/connect", label: "Connect" },
] as const;

const MOBILE_ITEMS = [
  { href: "/genie", label: "Genie", icon: MessageCircleMore },
  { href: "/orders", label: "Orders", icon: ReceiptText },
  { href: "/profile", label: "Profile", icon: UserRound },
  { href: "/connect", label: "Connect", icon: Plug },
  { href: "/states", label: "System states", icon: ShieldCheck },
] as const;

function isActivePath(pathname: string, href: string): boolean {
  if (href === "/orders") return pathname === "/orders" || pathname.startsWith("/orders/");
  return pathname === href;
}

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const { city, setCity, userEmail, logout } = useApp();
  const [menuOpen, setMenuOpen] = useState(false);
  const panelRef = useRef<HTMLElement | null>(null);
  const firstLinkRef = useRef<HTMLAnchorElement | null>(null);
  const bareHeader = pathname === "/login" || pathname === "/signup";

  useEffect(() => {
    if (!menuOpen) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    firstLinkRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        return;
      }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = panelRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), select, input, [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [menuOpen]);

  function handleLogout() {
    logout();
    setMenuOpen(false);
    router.push("/");
  }

  return (
    <header className="glass sticky top-0 z-40 border-x-0 border-t-0">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-sm px-md lg:h-[72px] lg:gap-md lg:px-2xl">
        <div className="flex min-w-0 items-center gap-lg">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-xs rounded-input text-on-surface lg:gap-sm"
            aria-label="Twiggy Genie home"
          >
            <TiffinMark className="h-5 w-5 lg:h-6 lg:w-6" />
            <span className="whitespace-nowrap font-headline text-headline-sm text-on-surface">
              Twiggy Genie
            </span>
          </Link>

          {!bareHeader && (
            <nav
              className="hidden items-center gap-lg border-l border-outline pl-md lg:flex"
              aria-label="Primary"
            >
              {NAV_ITEMS.map((item) => {
                const active = isActivePath(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "py-sm text-body-sm transition-colors duration-state-change hover:text-on-surface",
                      active ? "font-semibold text-primary" : "text-on-surface-variant",
                    )}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-xs sm:gap-sm lg:gap-md">
          <div className="relative">
            <label className="sr-only" htmlFor="city-select">
              Select city
            </label>
            <select
              id="city-select"
              value={city}
              onChange={(event) => setCity(event.target.value as City)}
              className="min-h-[44px] w-[98px] appearance-none rounded-input border border-outline bg-surface pl-sm pr-6 text-label-sm text-on-surface focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25 sm:w-[112px] lg:w-[136px] lg:pl-md lg:pr-xl"
            >
              {CITIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              strokeWidth={1.5}
              className="pointer-events-none absolute right-sm top-1/2 h-4 w-4 -translate-y-1/2 text-on-surface-variant"
            />
          </div>

          {!bareHeader &&
            (userEmail ? (
              <button
                type="button"
                onClick={handleLogout}
                className="btn btn-steel hidden min-h-[44px] px-md text-label-sm sm:inline-flex lg:px-lg lg:text-label-lg"
              >
                Log out
              </button>
            ) : (
              <Link
                href="/login"
                className="btn btn-steel hidden min-h-[44px] px-md text-label-sm sm:inline-flex lg:px-lg lg:text-label-lg"
              >
                Log in
              </Link>
            ))}

          {!bareHeader && (
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label="Open menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-input border border-outline bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-steel lg:hidden"
            >
              <Menu aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <div
            className="fixed inset-0 z-[60] overflow-hidden lg:hidden"
            id="mobile-menu"
          >
            <motion.div
              className="absolute inset-0 bg-on-surface/40"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setMenuOpen(false)}
              aria-hidden="true"
            />
            <motion.aside
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-label="Site menu"
              className="absolute inset-y-0 right-0 z-10 flex w-[min(320px,88vw)] flex-col border-l border-outline bg-surface p-lg shadow-xl"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
            >
              <div className="flex items-center justify-between gap-md border-b border-outline pb-md">
                <span className="flex items-center gap-sm font-headline text-headline-sm text-on-surface">
                  <TiffinMark className="h-5 w-5" />
                  Twiggy Genie
                </span>
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-input border border-outline bg-surface text-on-surface hover:bg-surface-steel"
                >
                  <X aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
                </button>
              </div>

              <nav className="mt-md flex flex-1 flex-col gap-xs" aria-label="Mobile primary">
                {MOBILE_ITEMS.map((item, index) => {
                  const Icon = item.icon;
                  const active = isActivePath(pathname, item.href);
                  return (
                    <Link
                      key={item.href}
                      ref={index === 0 ? firstLinkRef : undefined}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-[48px] items-center gap-md rounded-input px-sm text-body-md transition-colors duration-state-change",
                        active
                          ? "bg-primary-container font-semibold text-primary"
                          : "text-on-surface hover:bg-surface-steel",
                      )}
                    >
                      <Icon aria-hidden="true" strokeWidth={1.5} className="h-5 w-5" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>

              <div className="mt-lg border-t border-outline pt-md">
                {userEmail ? (
                  <div className="flex flex-col gap-sm">
                    <p className="truncate text-body-sm text-on-surface-variant">
                      Signed in as <span className="text-on-surface">{userEmail}</span>
                    </p>
                    <button type="button" onClick={handleLogout} className="btn btn-steel w-full">
                      <LogOut aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                      Log out
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-sm">
                    <Link
                      href="/login"
                      onClick={() => setMenuOpen(false)}
                      className="btn btn-primary w-full"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/signup"
                      onClick={() => setMenuOpen(false)}
                      className="btn btn-steel w-full"
                    >
                      Create new account
                    </Link>
                  </div>
                )}
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </header>
  );
}
