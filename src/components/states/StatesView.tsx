"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";

function EmptyTiffinIllustration() {
  return (
    <svg
      viewBox="0 0 96 112"
      role="img"
      aria-label="Empty stainless-steel tiffin base"
      className="h-28 w-24 shrink-0"
    >
      <ellipse cx="48" cy="100" rx="30" ry="6" fill="#E8ECEA" />
      <path d="M20 44h56l-5 50a6 6 0 0 1-6 5H31a6 6 0 0 1-6-5L20 44Z" fill="#E8ECEA" stroke="#17211C" strokeWidth="1.5" />
      <path d="M25 62h46M24 78h48" stroke="#CFD6D2" strokeWidth="1.5" />
      <rect x="16" y="38" width="64" height="8" rx="4" fill="#FFFFFF" stroke="#17211C" strokeWidth="1.5" />
      <ellipse cx="48" cy="40" rx="26" ry="4.5" fill="#56635C" />
      <path d="M22 44v6M74 44v6" stroke="#17211C" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function StatesView() {
  const [assistantState, setAssistantState] = useState<"idle" | "trying" | "restored">("idle");
  const [offlineChecked, setOfflineChecked] = useState(false);
  const retryTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    };
  }, []);

  function handleRetry() {
    if (assistantState === "trying") return;
    setAssistantState("trying");
    if (retryTimer.current !== null) window.clearTimeout(retryTimer.current);
    retryTimer.current = window.setTimeout(() => {
      retryTimer.current = null;
      setAssistantState("restored");
    }, 650);
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-[1440px] flex-1 px-md py-2xl md:px-2xl"
    >
      <h1 className="mb-sm font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
        System &amp; safety states
      </h1>
      <p className="mb-2xl text-body-md text-on-surface-variant">
        Clear, honest feedback when a filter is too strict, a kitchen closes, or a confirmation
        window expires.
      </p>

      <div className="grid grid-cols-1 gap-xl md:grid-cols-2">
        {/* 1. Empty cart */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">Empty cart</h2>
          <div className="flex items-center gap-lg py-md">
            <EmptyTiffinIllustration />
            <div className="flex flex-col gap-sm">
              <p className="font-headline text-headline-sm text-on-surface">
                Your tiffin is empty
              </p>
              <p className="text-body-sm text-on-surface-variant">
                Ask Genie for a meal and every dish you pick becomes a new tier.
              </p>
              <div>
                <Link href="/genie" className="btn btn-primary min-h-[44px] px-md">
                  Find food
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* 2. Allergen fallback */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">Allergen fallback</h2>
          <div className="rounded-input border border-error bg-error-container p-md">
            <p className="text-label-lg text-error">Nothing without soy matches</p>
            <p className="mt-xs text-body-sm text-on-error-container">
              No Indo-Chinese bowls in Indiranagar are guaranteed soy-free right now.
            </p>
          </div>
          <div className="flex flex-col gap-xs">
            <span className="text-label-sm text-on-surface-variant">Safe alternatives nearby:</span>
            <Link href="/genie" className="text-link w-fit text-body-md">
              South Indian tiffin &amp; dosas (soy-free, 22 min)
            </Link>
            <Link href="/genie" className="text-link w-fit text-body-md">
              North Indian dal &amp; rotis (soy-free, 26 min)
            </Link>
          </div>
        </section>

        {/* 3. Restaurant closed */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface-steel p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">Restaurant closed</h2>
          <div className="flex flex-col gap-xs">
            <p className="font-headline text-headline-sm text-on-surface">
              Vidyarthi Bhavan, Basavanagudi
            </p>
            <p className="text-body-md text-on-surface-variant">
              Closed for the night. Opens tomorrow at 7:30 AM.
            </p>
          </div>
          <div>
            <Link href="/genie" className="btn btn-secondary min-h-[44px] px-md">
              See open kitchens
            </Link>
          </div>
        </section>

        {/* 4. Confirmation expired */}
        <section className="flex flex-col gap-md rounded-panel border border-error bg-error-container p-lg">
          <h2 className="font-headline text-headline-sm text-error">Confirmation expired</h2>
          <p className="text-body-md text-on-error-container">
            Your 10-minute price and delivery window for The Filter Room has ended. Prices or
            kitchen wait times may have changed.
          </p>
          <div>
            <Link href="/order-confirmation" className="btn btn-primary min-h-[44px] px-lg">
              Refresh quote
            </Link>
          </div>
        </section>

        {/* 5. Assistant unavailable */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">Assistant unavailable</h2>
          <p className="text-body-md text-on-surface-variant">
            Genie could not reach the restaurant menu service just now. Your tiffin items are still
            saved.
          </p>
          <div className="flex flex-col items-start gap-sm">
            <button
              type="button"
              onClick={handleRetry}
              disabled={assistantState === "trying"}
              className="btn btn-primary min-h-[44px] px-lg"
            >
              {assistantState === "trying" ? "Trying again…" : "Try again"}
            </button>
            <div aria-live="polite">
              {assistantState === "restored" && (
                <p role="status" className="text-body-sm text-primary">
                  Menu service is back and your tiffin is safe.{" "}
                  <Link href="/genie" className="text-link">
                    Ask Genie again
                  </Link>
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 6. Loading dishes */}
        <section
          className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg"
          aria-busy="true"
        >
          <h2 className="font-headline text-headline-sm text-on-surface">Loading dishes</h2>
          <div className="flex flex-col gap-md">
            {[0, 1].map((row) => (
              <div key={row} className="flex items-center gap-md">
                <div className="h-16 w-16 shrink-0 animate-pulse rounded-photo bg-surface-steel" />
                <div className="flex min-w-0 flex-1 flex-col gap-xs">
                  <div
                    className={`h-5 max-w-full animate-pulse rounded-photo bg-surface-steel ${
                      row === 0 ? "w-48" : "w-40"
                    }`}
                  />
                  <div
                    className={`h-4 max-w-full animate-pulse rounded-photo bg-surface-steel ${
                      row === 0 ? "w-32" : "w-28"
                    }`}
                  />
                </div>
                <div className="hidden h-11 w-28 shrink-0 animate-pulse rounded-input bg-surface-steel sm:block" />
              </div>
            ))}
          </div>
          <span className="sr-only">Loading dishes…</span>
        </section>

        {/* 7. Offline */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg">
          <div className="flex items-center gap-sm">
            <WifiOff aria-hidden="true" strokeWidth={1.5} className="h-5 w-5 text-on-surface-variant" />
            <h2 className="font-headline text-headline-sm text-on-surface">You&apos;re offline</h2>
          </div>
          <p className="text-body-md text-on-surface-variant">
            No connection right now. Your saved tiffin and profile stay on this device, and nothing
            will be ordered until you&apos;re back online.
          </p>
          <div className="flex flex-col items-start gap-sm">
            <button
              type="button"
              onClick={() => setOfflineChecked(true)}
              className="btn btn-secondary min-h-[44px] px-lg"
            >
              Check connection
            </button>
            <div aria-live="polite">
              {offlineChecked && (
                <p role="status" className="text-body-sm text-on-surface-variant">
                  Still offline. Your tiffin is safe — reconnect to search menus or place an order.
                </p>
              )}
            </div>
          </div>
        </section>

        {/* 8. Confirmation previews */}
        <section className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">Confirmation previews</h2>
          <p className="text-body-md text-on-surface-variant">
            Inspect both confirmation variants and the expired-window recovery without touching
            your live tiffin.
          </p>
          <div className="flex flex-col items-start gap-sm">
            <Link href="/order-confirmation" className="text-link text-body-md">
              Standard tiffin (₹275) and group tiffin (₹2,450)
            </Link>
            <Link href="/order-confirmation" className="text-link text-body-md">
              High-value checkbox and expired quote recovery
            </Link>
            <Link href="/genie" className="text-link text-body-md">
              Open the live confirmation sheet from Genie
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
