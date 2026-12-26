"use client";

import { AnimatePresence, motion, useDragControls } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CartLineRow, CartTotals, OverCapNotice } from "./CartParts";
import { SafetyPills } from "@/components/ui/SafetyPills";
import { formatINR, type CartSummary } from "@/lib/policy";
import type { SafetyCheck } from "@/lib/types";

interface MobileCartSheetProps {
  summary: CartSummary;
  checks: SafetyCheck[];
  cap: number;
  cartError: string | null;
  canReview: boolean;
  reviewBlockReason: string | null;
  onIncrement: (dishId: string) => void;
  onDecrement: (dishId: string) => void;
  onRemove: (dishId: string) => void;
  onRaise: (nextCap: number) => void;
  onReview: () => void;
  onFindFood: () => void;
}

interface DragLikeInfo {
  offset: { x: number; y: number };
}

export function MobileCartSheet({
  summary,
  checks,
  cap,
  cartError,
  canReview,
  reviewBlockReason,
  onIncrement,
  onDecrement,
  onRemove,
  onRaise,
  onReview,
  onFindFood,
}: MobileCartSheetProps) {
  const [expanded, setExpanded] = useState(false);
  const dragControls = useDragControls();
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
    };
  }, []);

  function suppressNextClick() {
    suppressClickRef.current = true;
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
    }
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 350);
  }

  function handleDragEnd(_event: unknown, info: DragLikeInfo) {
    if (Math.abs(info.offset.y) > 8) suppressNextClick();
    if (info.offset.y > 60) {
      setExpanded(false);
    } else if (info.offset.y < -40) {
      setExpanded(true);
    }
  }

  function toggleExpanded() {
    if (suppressClickRef.current) return;
    setExpanded((value) => !value);
  }

  function handleFindFood() {
    setExpanded(false);
    onFindFood();
  }

  const count = summary.count;
  const summaryLine =
    count === 0
      ? "Ask Genie for a meal to start filling it"
      : `${checks.map((check) => check.label).join(" · ")} · ${summary.etaMinutes} min`;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 bg-turmeric pt-xs lg:hidden">
      <motion.section
        drag="y"
        dragControls={dragControls}
        dragListener={false}
        dragMomentum={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.12}
        onDragEnd={handleDragEnd}
        aria-label="Tiffin cart"
        className="glass mx-auto flex w-full max-w-2xl flex-col rounded-t-sheet border-x-0 border-b-0 px-md pt-sm shadow-lg"
        style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
      >
        <button
          type="button"
          onPointerDown={(event) => dragControls.start(event)}
          onClick={toggleExpanded}
          aria-expanded={expanded}
          aria-controls="mobile-cart-body"
          className="flex w-full touch-none flex-col items-center gap-sm text-left"
        >
          <span className="h-1 w-10 rounded-full bg-on-surface-variant/40" aria-hidden="true" />
          <span className="flex w-full items-center justify-between gap-sm">
            <span className="flex min-w-0 flex-col">
              <span className="font-headline text-headline-sm text-on-surface">
                {count === 0
                  ? "Your tiffin is empty"
                  : `${count} ${count === 1 ? "item" : "items"} in tiffin`}
              </span>
              <span className="line-clamp-2 text-body-sm text-on-surface-variant sm:line-clamp-1">
                {summaryLine}
              </span>
            </span>
            <span className="shrink-0 pl-sm text-right">
              <span className="block font-headline text-headline-sm tabular-nums text-on-surface">
                {formatINR(count > 0 ? summary.subtotal : 0)}
              </span>
            </span>
          </span>
        </button>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              id="mobile-cart-body"
              key="mobile-cart-body"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
              className="overflow-hidden"
            >
              <div className="no-scrollbar mt-md flex max-h-[46dvh] flex-col gap-md overflow-y-auto border-t border-outline pt-md">
                <SafetyPills checks={checks} animate={false} />
                {count === 0 ? (
                  <div className="flex flex-col items-start gap-sm rounded-input border border-dashed border-outline bg-surface/70 p-md">
                    <p className="text-body-sm text-on-surface-variant">
                      Ask Genie for a meal and every dish you pick becomes a new tier.
                    </p>
                    <button
                      type="button"
                      onClick={handleFindFood}
                      className="btn btn-primary min-h-[44px] px-md"
                    >
                      Find food
                    </button>
                  </div>
                ) : (
                  <>
                    <ul className="flex flex-col divide-y divide-outline border-y border-outline">
                      {summary.lines.map((line) => (
                        <CartLineRow
                          key={line.item.dishId}
                          line={line}
                          onIncrement={onIncrement}
                          onDecrement={onDecrement}
                          onRemove={onRemove}
                        />
                      ))}
                    </ul>
                    <CartTotals summary={summary} />
                  </>
                )}

                <OverCapNotice summary={summary} cap={cap} onRaise={onRaise} />

                {cartError && (
                  <p
                    role="alert"
                    className="rounded-input border border-error bg-error-container px-md py-sm text-body-sm text-error"
                  >
                    {cartError}
                  </p>
                )}

                <div className="flex flex-col gap-xs">
                  <button
                    type="button"
                    onClick={onReview}
                    disabled={!canReview}
                    aria-describedby={reviewBlockReason ? "mobile-review-reason" : undefined}
                    className="btn btn-primary min-h-[44px] w-full"
                  >
                    Review order
                  </button>
                  {reviewBlockReason && (
                    <p id="mobile-review-reason" className="text-body-sm text-on-surface-variant">
                      {reviewBlockReason}
                    </p>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </div>
  );
}
