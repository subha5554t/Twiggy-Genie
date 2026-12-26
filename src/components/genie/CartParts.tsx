"use client";

import { QuantityStepper } from "@/components/ui/QuantityStepper";
import { formatINR, MAX_QTY_PER_LINE, type CartSummary } from "@/lib/policy";

export function CartLineRow({
  line,
  onIncrement,
  onDecrement,
  onRemove,
}: {
  line: CartSummary["lines"][number];
  onIncrement: (dishId: string) => void;
  onDecrement: (dishId: string) => void;
  onRemove: (dishId: string) => void;
}) {
  const { dish, item, blockedReason } = line;
  return (
    <li className="flex items-center justify-between gap-sm py-md">
      <div className="flex min-w-0 flex-col">
        <span
          className={
            blockedReason ? "text-label-lg text-error" : "text-label-lg text-on-surface"
          }
        >
          {dish.name}
        </span>
        {blockedReason ? (
          <span className="text-body-sm text-error">
            {blockedReason}.{" "}
            <button
              type="button"
              onClick={() => onRemove(dish.id)}
              className="underline underline-offset-2 hover:decoration-error"
            >
              Remove
            </button>
          </span>
        ) : (
          <span className="text-body-sm tabular-nums text-on-surface-variant">
            {formatINR(dish.price)} each
          </span>
        )}
      </div>
      <QuantityStepper
        qty={item.qty}
        itemName={dish.name}
        onDecrement={() => onDecrement(dish.id)}
        onIncrement={() => onIncrement(dish.id)}
        canIncrement={item.qty < MAX_QTY_PER_LINE}
      />
    </li>
  );
}

export function CartTotals({ summary }: { summary: CartSummary }) {
  return (
    <dl className="flex flex-col gap-xs text-body-sm">
      <div className="flex justify-between gap-sm">
        <dt className="text-on-surface-variant">Subtotal</dt>
        <dd className="tabular-nums text-on-surface">{formatINR(summary.subtotal)}</dd>
      </div>
      <div className="flex justify-between gap-sm">
        <dt className="text-on-surface-variant">Delivery &amp; packaging</dt>
        <dd className="tabular-nums text-on-surface">{formatINR(summary.deliveryFee)}</dd>
      </div>
      <div className="flex items-baseline justify-between gap-sm border-t border-outline pt-xs">
        <dt className="font-headline text-headline-sm text-on-surface">Total</dt>
        <dd className="font-headline text-headline-sm tabular-nums text-on-surface">
          {formatINR(summary.total)}
        </dd>
      </div>
    </dl>
  );
}

export function OverCapNotice({
  summary,
  cap,
  onRaise,
}: {
  summary: CartSummary;
  cap: number;
  onRaise: (nextCap: number) => void;
}) {
  if (!summary.overCap) return null;
  return (
    <div className="flex flex-col gap-sm rounded-input border border-error bg-error-container p-md">
      <p className="text-body-sm text-on-error-container">
        <span className="font-semibold text-error">
          {formatINR(summary.overCapBy)} over your {formatINR(cap)} limit.
        </span>{" "}
        Raise the limit or remove a dish.
      </p>
      <button
        type="button"
        onClick={() => onRaise(summary.total)}
        className="btn btn-secondary min-h-[44px] w-full px-md text-label-sm"
      >
        Raise limit to {formatINR(summary.total)}
      </button>
    </div>
  );
}
