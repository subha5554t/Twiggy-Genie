"use client";

import { AlertCircle, Check } from "lucide-react";
import { formatCountdown, formatINR } from "@/lib/policy";
import type { Preview } from "@/lib/types";

export function shortAddress(address: string, area: string): string {
  const parts = address
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length >= 2) return parts.slice(-2).join(", ");
  return parts[0] ?? area;
}

export interface ConfirmationBodyProps {
  preview: Preview;
  limit: number;
  remainingMs: number;
  acknowledged: boolean;
  onAcknowledgedChange: (value: boolean) => void;
  onPlace: () => void;
  onChangeSomething: () => void;
  onRefresh?: () => void;
  placing?: boolean;
  placedLabel?: string | null;
  onReset?: () => void;
  error?: string | null;
  titleId?: string;
}

export function ConfirmationBody({
  preview,
  limit,
  remainingMs,
  acknowledged,
  onAcknowledgedChange,
  onPlace,
  onChangeSomething,
  onRefresh,
  placing = false,
  placedLabel = null,
  onReset,
  error = null,
  titleId,
}: ConfirmationBodyProps) {
  const expired = remainingMs <= 0;
  const title = preview.highValue ? `Group tiffin (${formatINR(preview.total)})` : "Standard tiffin";
  const placeDisabled = placing || expired || (preview.highValue && !acknowledged) || Boolean(placedLabel);

  return (
    <>
      <div className="flex items-start justify-between gap-md border-b border-outline pb-md">
        <div>
          <h2 id={titleId} className="font-headline text-headline-md text-on-surface">
            {title}
          </h2>
          <p className="mt-xs text-body-sm text-on-surface">
            Arrives in {preview.etaMinutes} min · {shortAddress(preview.address, preview.area)}
          </p>
        </div>
        <span
          className={`shrink-0 whitespace-nowrap rounded-input border px-sm py-xs text-label-sm tabular-nums ${
            expired
              ? "border-error bg-error-container text-error"
              : "border-outline bg-surface text-on-surface"
          }`}
        >
          {expired ? "Expired" : `Valid for ${formatCountdown(remainingMs)}`}
        </span>
      </div>

      {expired ? (
        <>
          <div className="flex flex-col gap-sm rounded-input border-2 border-error bg-error-container p-md">
            <p className="text-label-lg text-error">Confirmation expired</p>
            <p className="text-body-sm text-on-error-container">
              Your 10-minute price and delivery window for {preview.restaurantName} has ended.
              Prices or kitchen wait times may have changed.
            </p>
          </div>
          <div className="flex flex-col gap-sm sm:flex-row">
            <button
              type="button"
              onClick={onRefresh}
              disabled={!onRefresh}
              className="btn btn-primary min-h-[48px] px-lg sm:flex-1"
            >
              Refresh quote
            </button>
            <button
              type="button"
              onClick={onChangeSomething}
              className="btn btn-secondary min-h-[48px] px-lg"
            >
              Change something
            </button>
          </div>
        </>
      ) : (
        <>
          {preview.highValue && (
            <div className="flex flex-col gap-sm rounded-input border-2 border-error bg-error-container p-md">
              <div className="flex items-start gap-sm">
                <AlertCircle
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="mt-0.5 h-5 w-5 shrink-0 text-error"
                />
                <p className="text-body-sm font-medium text-on-error-container">
                  This order is above your usual {formatINR(limit)} meal limit. Confirm the amount
                  below before placing it.
                </p>
              </div>
              <label className="flex min-h-[44px] cursor-pointer items-center gap-sm">
                <input
                  type="checkbox"
                  checked={acknowledged}
                  disabled={placing || Boolean(placedLabel)}
                  onChange={(event) => onAcknowledgedChange(event.target.checked)}
                  className="h-5 w-5 shrink-0 rounded-photo border-error"
                  style={{ accentColor: "#B93222" }}
                />
                <span className="text-label-lg text-on-error-container">
                  I want to order {formatINR(preview.total)} of food
                </span>
              </label>
            </div>
          )}

          <ul className="flex flex-col divide-y divide-outline">
            {preview.items.map((item) => (
              <li
                key={item.dishId}
                className="flex justify-between gap-md py-sm text-body-md text-on-surface"
              >
                <span>
                  {item.qty} × {item.name}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatINR(item.unitPrice * item.qty)}
                </span>
              </li>
            ))}
            <li className="flex justify-between gap-md py-sm text-body-sm text-on-surface">
              <span>Delivery &amp; packaging</span>
              <span className="tabular-nums">{formatINR(preview.deliveryFee)}</span>
            </li>
          </ul>

          <div className="flex items-baseline justify-between gap-md border-t border-outline pt-sm">
            <span className="font-headline text-headline-sm text-on-surface">Total to pay</span>
            <span className="font-headline text-headline-md tabular-nums text-on-surface">
              {formatINR(preview.total)}
            </span>
          </div>

          {error && (
            <p role="alert" className="text-body-sm text-error">
              {error}
            </p>
          )}

          {placedLabel && (
            <div
              role="status"
              className="flex items-start gap-sm rounded-input border border-primary bg-primary-container p-md text-label-lg text-primary"
            >
              <Check aria-hidden="true" strokeWidth={1.5} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>{placedLabel}</span>
            </div>
          )}

          <div className="flex flex-col gap-sm sm:flex-row">
            {placedLabel && onReset ? (
              <button
                type="button"
                onClick={onReset}
                className="btn btn-steel min-h-[48px] px-lg sm:flex-1"
              >
                Preview again
              </button>
            ) : (
              <button
                type="button"
                onClick={onPlace}
                disabled={placeDisabled}
                className="btn btn-primary min-h-[48px] px-lg sm:flex-1"
              >
                {placing ? "Placing order…" : "Place order"}
              </button>
            )}
            <button
              type="button"
              onClick={onChangeSomething}
              disabled={placing}
              className="btn btn-secondary min-h-[48px] px-lg"
            >
              Change something
            </button>
          </div>
        </>
      )}
    </>
  );
}
