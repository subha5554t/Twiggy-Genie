"use client";

import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { useApp } from "@/components/providers/AppProvider";
import { useNow } from "@/components/providers/useNow";
import {
  deriveOrderStatus,
  formatDate,
  formatTime,
  minutesUntil,
  ORDER_STEPS,
} from "@/lib/orders";
import { formatINR } from "@/lib/policy";
import type { Order } from "@/lib/types";

function itemsLine(order: Order): string {
  return order.items.map((item) => `${item.qty} × ${item.name}`).join(", ");
}

function statusLine(order: Order, now: number): { text: string; active: boolean } {
  const status = deriveOrderStatus(order, now);
  if (status === "CANCELLED") return { text: "Cancelled", active: false };
  if (status === "DELIVERED") return { text: "Delivered", active: false };
  const label = ORDER_STEPS.find((step) => step.status === status)?.label ?? status;
  const minutes = Math.max(1, minutesUntil(order.expectedAt, now));
  return { text: `${label} · Arriving in ${minutes} min`, active: true };
}

export function OrdersHistoryView() {
  const router = useRouter();
  const { hydrated, orders, reorderOrder } = useApp();
  const now = useNow(1000, hydrated);
  const [reorderError, setReorderError] = useState<{ orderId: string; message: string } | null>(
    null,
  );
  const [reorderingId, setReorderingId] = useState<string | null>(null);

  const sorted = [...orders].sort((a, b) => b.placedAt - a.placedAt);

  async function handleReorder(order: Order) {
    if (reorderingId) return;
    setReorderingId(order.id);
    const result = await reorderOrder(order.id);
    setReorderingId(null);
    if (result.ok) {
      setReorderError(null);
      router.push("/genie");
      return;
    }
    setReorderError({
      orderId: order.id,
      message: result.reason ?? "That tiffin could not be reordered right now.",
    });
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-4xl flex-1 px-md py-2xl md:px-2xl"
    >
      <h1 className="mb-sm font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
        Past tiffins
      </h1>
      <p className="mb-xl text-body-md text-on-surface-variant">
        Every order is checked against your current allergy profile before you reorder.
      </p>

      {!hydrated ? (
        <ul
          className="flex flex-col divide-y divide-outline border-y border-outline"
          aria-busy="true"
          aria-label="Loading past tiffins"
        >
          {[0, 1, 2].map((row) => (
            <li key={row} className="flex flex-col gap-md py-lg sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-col gap-sm">
                <div className="h-4 w-36 animate-pulse rounded-photo bg-surface-steel" />
                <div className="h-6 w-60 max-w-full animate-pulse rounded-photo bg-surface-steel" />
                <div className="h-5 w-72 max-w-full animate-pulse rounded-photo bg-surface-steel" />
              </div>
              <div className="flex items-center justify-between gap-md sm:justify-end sm:gap-lg">
                <div className="h-6 w-16 animate-pulse rounded-photo bg-surface-steel" />
                <div className="h-11 w-24 animate-pulse rounded-input bg-surface-steel" />
              </div>
            </li>
          ))}
          <li className="sr-only">Loading your orders…</li>
        </ul>
      ) : sorted.length === 0 ? (
        <div className="flex flex-col items-start gap-md rounded-panel border border-outline bg-surface p-lg">
          <h2 className="font-headline text-headline-sm text-on-surface">No tiffins yet</h2>
          <p className="max-w-prose text-body-md text-on-surface-variant">
            When you place an order, it will show up here with a live tracker and a one-tap
            reorder.
          </p>
          <Link href="/genie" className="btn btn-primary min-h-[44px] px-lg">
            Ask Genie
          </Link>
        </div>
      ) : (
        <ul className="flex flex-col divide-y divide-outline border-y border-outline">
          {sorted.map((order, index) => {
            const status = statusLine(order, now);
            const hasError = reorderError?.orderId === order.id;
            return (
              <li key={order.id} className="py-lg">
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: 0.3,
                    delay: Math.min(index, 6) * 0.04,
                    ease: [0.2, 0, 0, 1],
                  }}
                  className="flex flex-col justify-between gap-md sm:flex-row sm:items-center"
                >
                  <div className="flex min-w-0 flex-col gap-xs">
                    <span className="text-body-sm tabular-nums text-on-surface-variant">
                      {formatDate(order.placedAt)} · {formatTime(order.placedAt)}
                    </span>
                    <h2 className="font-headline text-headline-sm text-on-surface">
                      <Link
                        href={`/orders/${order.id}`}
                        className="rounded-input hover:underline hover:decoration-outline hover:underline-offset-4"
                      >
                        {order.restaurantName}, {order.area}
                      </Link>
                    </h2>
                    <p className="text-body-md text-on-surface">{itemsLine(order)}</p>
                    <p
                      className={
                        status.active
                          ? "inline-flex items-center gap-xs text-body-sm font-medium text-primary"
                          : "text-body-sm text-on-surface-variant"
                      }
                    >
                      {status.active && (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full bg-primary"
                        />
                      )}
                      {status.text}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-sm sm:justify-end sm:gap-md">
                    <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                      {formatINR(order.total)}
                    </span>
                    <div className="flex items-center gap-sm">
                      <Link
                        href={`/orders/${order.id}`}
                        className="btn btn-secondary min-h-[44px] px-md text-label-sm sm:text-label-lg"
                        aria-label={`${status.active ? "Track" : "View"} order ${order.id} from ${order.restaurantName}`}
                      >
                        {status.active ? "Track order" : "View order"}
                        <ArrowRight aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleReorder(order)}
                        disabled={reorderingId !== null}
                        className="btn btn-steel min-h-[44px] px-lg"
                      >
                        {reorderingId === order.id ? "Adding…" : "Reorder"}
                      </button>
                    </div>
                  </div>
                </motion.div>
                {hasError && (
                  <p role="alert" className="mt-sm text-body-sm text-error">
                    {reorderError?.message}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
