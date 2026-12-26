"use client";

import { AnimatePresence, motion } from "motion/react";
import { Minus, Plus } from "lucide-react";

interface QuantityStepperProps {
  qty: number;
  itemName: string;
  onDecrement: () => void;
  onIncrement: () => void;
  canIncrement?: boolean;
}

export function QuantityStepper({
  qty,
  itemName,
  onDecrement,
  onIncrement,
  canIncrement = true,
}: QuantityStepperProps) {
  return (
    <div className="flex shrink-0 items-center gap-xs" role="group" aria-label={`Quantity for ${itemName}`}>
      <button
        type="button"
        onClick={onDecrement}
        aria-label={`Decrease quantity of ${itemName}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-input border border-outline bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-steel active:scale-95"
      >
        <Minus aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      </button>

      <span
        aria-live="polite"
        aria-atomic="true"
        className="relative flex h-6 w-6 items-center justify-center text-label-lg tabular-nums text-on-surface"
      >
        <span className="sr-only">{qty}</span>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={qty}
            aria-hidden="true"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className="absolute inset-0 flex items-center justify-center"
          >
            {qty}
          </motion.span>
        </AnimatePresence>
      </span>

      <button
        type="button"
        onClick={onIncrement}
        disabled={!canIncrement}
        aria-label={`Increase quantity of ${itemName}`}
        className="inline-flex h-11 w-11 items-center justify-center rounded-input border border-outline bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-steel active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100"
      >
        <Plus aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
      </button>
    </div>
  );
}
