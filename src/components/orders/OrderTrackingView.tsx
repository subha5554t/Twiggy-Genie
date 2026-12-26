"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { useNow } from "@/components/providers/useNow";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { cn } from "@/lib/cn";
import {
  ORDER_STEPS,
  deriveOrderStatus,
  formatTime,
  isCancellable,
  minutesUntil,
  statusCopy,
  statusIndex,
} from "@/lib/orders";
import { formatINR } from "@/lib/policy";

function TrackingSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading order status" className="flex flex-col gap-2xl">
      <div className="flex flex-col gap-sm border-b border-outline pb-lg">
        <div className="h-9 w-64 max-w-full animate-pulse rounded-photo bg-surface-steel" />
        <div className="h-5 w-80 max-w-full animate-pulse rounded-photo bg-surface-steel" />
      </div>
      <div className="grid grid-cols-1 gap-2xl md:grid-cols-12">
        <div className="flex flex-col gap-lg md:col-span-7">
          <div className="h-7 w-40 animate-pulse rounded-photo bg-surface-steel" />
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="flex flex-col gap-xs">
              <div className="h-5 w-48 animate-pulse rounded-photo bg-surface-steel" />
              <div className="h-4 w-64 max-w-full animate-pulse rounded-photo bg-surface-steel" />
            </div>
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-panel bg-surface-steel md:col-span-5" />
      </div>
      <span className="sr-only">Loading order status…</span>
    </div>
  );
}

export function OrderTrackingView({
  orderId,
  justPlaced,
}: {
  orderId: string;
  justPlaced: boolean;
}) {
  const router = useRouter();
  const { hydrated, orders, cancelOrder, reorderOrder, refreshOrders } = useApp();
  const now = useNow(1000, hydrated);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"cancel" | "reorder" | null>(null);

  const order = orders.find((candidate) => candidate.id === orderId);

  // Refresh from the server on mount so status/cancel state is never stale after a reload.
  useEffect(() => {
    if (!hydrated) return;
    void refreshOrders();
  }, [hydrated, refreshOrders, orderId]);

  if (!hydrated) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-5xl flex-1 px-md py-2xl md:px-2xl"
      >
        <TrackingSkeleton />
      </main>
    );
  }

  if (!order) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-start gap-md px-md py-2xl md:px-2xl"
      >
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
          Order not found
        </h1>
        <p className="max-w-prose text-body-md text-on-surface-variant">
          We couldn&apos;t find order #{orderId} in this browser&apos;s saved orders. It may have
          been placed on another device.
        </p>
        <div className="flex flex-wrap gap-sm">
          <Link href="/orders" className="btn btn-secondary min-h-[44px] px-lg">
            View past tiffins
          </Link>
          <Link href="/genie" className="btn btn-primary min-h-[44px] px-lg">
            Ask Genie
          </Link>
        </div>
      </main>
    );
  }

  const status = deriveOrderStatus(order, now);
  const currentIndex = status === "CANCELLED" ? -1 : statusIndex(status);
  const reachedIndex =
    status === "CANCELLED"
      ? statusIndex(deriveOrderStatus({ placedAt: order.placedAt }, order.cancelledAt ?? now))
      : currentIndex;
  const itemCount = order.items.reduce((sum, item) => sum + item.qty, 0);

  const statusText =
    status === "CANCELLED"
      ? "Cancelled"
      : status === "DELIVERED"
        ? "Delivered"
        : `Arriving in ${Math.max(0, minutesUntil(order.expectedAt, now))} min`;

  async function handleConfirmCancel() {
    if (!order || busy) return;
    setBusy("cancel");
    const result = await cancelOrder(order.id);
    setBusy(null);
    setCancelOpen(false);
    if (!result.ok) {
      setError(result.reason ?? "This order can no longer be cancelled.");
      return;
    }
    setError(null);
  }

  async function handleReorder() {
    if (!order || busy) return;
    setBusy("reorder");
    const result = await reorderOrder(order.id);
    setBusy(null);
    if (result.ok) {
      setError(null);
      router.push("/genie");
      return;
    }
    setError(result.reason ?? "That tiffin could not be reordered right now.");
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-5xl flex-1 px-md py-2xl md:px-2xl"
    >
      <Link
        href="/orders"
        className="mb-md inline-flex min-h-[44px] items-center gap-xs text-body-sm text-on-surface-variant transition-colors hover:text-on-surface"
      >
        <ArrowLeft aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
        Past tiffins
      </Link>

      <div className="mb-lg flex flex-col justify-between gap-sm border-b border-outline pb-lg sm:flex-row sm:items-baseline">
        <div>
          <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
            Order #{order.id}
          </h1>
          <p className="mt-xs text-body-md text-on-surface-variant">
            {order.restaurantName}, {order.area} · Expected by {formatTime(order.expectedAt)}
          </p>
        </div>
        <span
          className={cn(
            "text-label-lg tabular-nums",
            status === "CANCELLED" ? "text-error" : "text-primary",
          )}
        >
          {statusText}
        </span>
      </div>

      {justPlaced && status !== "CANCELLED" && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
          className="mb-xl flex items-start gap-sm rounded-input border border-primary bg-primary-container p-md text-primary"
        >
          <Check aria-hidden="true" strokeWidth={1.5} className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="text-label-lg">Order placed</p>
            <p className="text-body-sm text-on-surface">
              Your tiffin of {itemCount} {itemCount === 1 ? "item" : "items"} is confirmed. Track
              each step here — nothing else is needed from you.
            </p>
          </div>
        </motion.div>
      )}

      <div className="grid grid-cols-1 items-start gap-2xl md:grid-cols-12">
        <section className="md:col-span-7" aria-label="Live status">
          <h2 className="mb-lg font-headline text-headline-md text-on-surface">Live status</h2>
          <ol className="relative ml-sm flex flex-col gap-xl border-l-2 border-outline pl-xl">
            {ORDER_STEPS.map((step, index) => {
              if (status === "CANCELLED" && index > reachedIndex) return null;
              const isReached = index <= reachedIndex;
              const isCurrent = status !== "CANCELLED" && index === currentIndex;
              const copy = statusCopy(order, index, status);
              return (
                <li
                  key={step.status}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "relative",
                    isCurrent && "rounded-input border border-primary bg-primary-container p-md",
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute h-4 w-4 -translate-x-1/2 rounded-full border-2 border-surface",
                      isCurrent
                        ? "left-[-34px] top-5 bg-primary ring-4 ring-primary-container"
                        : isReached
                          ? "left-[-34px] top-1.5 bg-primary"
                          : "left-[-34px] top-1.5 bg-outline",
                    )}
                  />
                  <div className="flex items-baseline justify-between gap-md">
                    <span
                      className={
                        isCurrent
                          ? "font-headline text-headline-sm text-primary"
                          : cn(
                              "text-label-lg",
                              isReached ? "text-on-surface" : "text-on-surface-variant",
                            )
                      }
                    >
                      {step.label}
                    </span>
                    <span
                      className={cn(
                        "shrink-0 text-body-sm tabular-nums",
                        isCurrent ? "font-medium text-primary" : "text-on-surface-variant",
                      )}
                    >
                      {copy.time}
                    </span>
                  </div>
                  {isReached && (
                    <p
                      className={cn(
                        "mt-xs text-body-sm",
                        isCurrent ? "text-on-surface" : "text-on-surface-variant",
                      )}
                    >
                      {copy.detail}
                    </p>
                  )}
                </li>
              );
            })}

            {status === "CANCELLED" && (
              <li className="relative rounded-input border border-error bg-error-container p-md">
                <span
                  aria-hidden="true"
                  className="absolute left-[-34px] top-5 h-4 w-4 -translate-x-1/2 rounded-full border-2 border-surface bg-error"
                />
                <div className="flex items-baseline justify-between gap-md">
                  <span className="font-headline text-headline-sm text-error">Cancelled</span>
                  <span className="shrink-0 text-body-sm font-medium tabular-nums text-error">
                    {formatTime(order.cancelledAt ?? now)}
                  </span>
                </div>
                <p className="mt-xs text-body-sm text-on-error-container">
                  You cancelled this order. The kitchen stopped preparing it and nothing will be
                  delivered.
                </p>
              </li>
            )}
          </ol>
        </section>

        <aside className="flex flex-col gap-lg rounded-panel border border-outline bg-surface-steel p-lg md:col-span-5">
          <h2 className="font-headline text-headline-sm text-on-surface">Order summary</h2>
          <ul className="flex flex-col divide-y divide-outline border-y border-outline">
            {order.items.map((item) => (
              <li key={item.dishId} className="flex justify-between gap-md py-sm text-body-md">
                <span>
                  {item.qty} × {item.name}
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatINR(item.unitPrice * item.qty)}
                </span>
              </li>
            ))}
            <li className="flex justify-between gap-md py-sm text-body-sm text-on-surface-variant">
              <span>Delivery &amp; packaging</span>
              <span className="tabular-nums">{formatINR(order.deliveryFee)}</span>
            </li>
          </ul>
          <div className="flex items-baseline justify-between gap-md">
            <span className="text-label-lg text-on-surface">Order total</span>
            <span className="font-headline text-headline-sm tabular-nums text-on-surface">
              {formatINR(order.total)}
            </span>
          </div>
          <p className="text-body-sm text-on-surface-variant">Delivering to {order.address}</p>

          {error && (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          )}

          {isCancellable(status) ? (
            <button
              type="button"
              onClick={() => setCancelOpen(true)}
              disabled={busy !== null}
              className="btn btn-danger min-h-[44px] w-full"
            >
              {busy === "cancel" ? "Cancelling…" : "Cancel order"}
            </button>
          ) : status === "DELIVERED" || status === "CANCELLED" ? (
            <button
              type="button"
              onClick={handleReorder}
              disabled={busy !== null}
              className="btn btn-steel min-h-[44px] w-full"
            >
              {busy === "reorder" ? "Adding to tiffin…" : "Reorder tiffin"}
            </button>
          ) : (
            <p className="text-body-sm text-on-surface-variant">
              This tiffin is on its way and can no longer be cancelled.
            </p>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={cancelOpen}
        title="Cancel this order?"
        description={
          <p>
            The kitchen will stop preparing your tiffin from {order.restaurantName}. This
            can&apos;t be undone.
          </p>
        }
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        tone="danger"
        onConfirm={handleConfirmCancel}
        onCancel={() => setCancelOpen(false)}
      />
    </main>
  );
}
