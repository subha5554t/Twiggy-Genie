"use client";

import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ConfirmationBody } from "./ConfirmationBody";
import { useApp } from "@/components/providers/AppProvider";
import { useNow } from "@/components/providers/useNow";
import { useDialogFocusTrap } from "@/components/ui/useDialogFocusTrap";
import { cn } from "@/lib/cn";
import type { Order, Preview } from "@/lib/types";

const BACKDROP_BY_RESTAURANT: Record<string, string> = {
  "filter-room": "/images/dosa.webp",
  "nizam-street": "/images/paneer-roll.webp",
  "deccan-spice": "/images/misal-pav.webp",
  "ghar-ka-tadka": "/images/food-spread.webp",
};

export function confirmationBackdrop(preview: Preview): {
  image: string;
  wrapperClass: string;
  stripeClass: string;
} {
  if (preview.highValue) {
    return {
      image: "/images/biryani.webp",
      wrapperClass: "bg-primary",
      stripeClass: "bg-primary",
    };
  }
  return {
    image: BACKDROP_BY_RESTAURANT[preview.restaurantId] ?? "/images/food-spread.webp",
    wrapperClass: "bg-turmeric",
    stripeClass: "bg-turmeric",
  };
}

interface SheetPanelProps {
  preview: Preview;
  limit: number;
  onClose: () => void;
  onRefresh: () => void;
  onPlaced: (order: Order) => void;
}

function SheetPanel({ preview, limit, onClose, onRefresh, onPlaced }: SheetPanelProps) {
  const { placeOrder } = useApp();
  const now = useNow(250);
  const remainingMs = preview.expiresAt - now;
  const [acknowledged, setAcknowledged] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const submittingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const titleId = useId();

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  const stableClose = useCallback(() => {
    if (!submittingRef.current) onCloseRef.current();
  }, []);

  useDialogFocusTrap(panelRef, stableClose);

  const backdrop = confirmationBackdrop(preview);

  async function handlePlace() {
    if (submittingRef.current) return;
    if (remainingMs <= 0) {
      setError("This confirmation has expired. Refresh the quote to try again.");
      return;
    }
    if (preview.highValue && !acknowledged) {
      setError("Tick the confirmation box before placing this high-value order.");
      return;
    }
    submittingRef.current = true;
    setPlacing(true);
    setError(null);
    try {
      const result = await placeOrder(preview, acknowledged);
      if (result.ok && result.order) {
        onPlaced(result.order);
        return;
      }
      setError(result.reason ?? "The order could not be placed. Check your tiffin and try again.");
    } catch {
      setError("The order could not be placed. Check your connection and try again.");
    } finally {
      submittingRef.current = false;
      setPlacing(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-lg">
      <motion.div
        className="absolute inset-0 bg-on-surface/55"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={stableClose}
        aria-hidden="true"
      />
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        initial={{ opacity: 0, y: 48 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 36 }}
        transition={{ duration: 0.25, ease: [0.2, 0, 0, 1] }}
        className={cn(
          "relative z-10 w-full max-w-[560px] overflow-hidden rounded-t-sheet border border-outline shadow-2xl focus:outline-none sm:rounded-panel",
          backdrop.wrapperClass,
        )}
      >
        <Image
          src={backdrop.image}
          alt=""
          aria-hidden="true"
          fill
          sizes="(min-width: 640px) 560px, 100vw"
          className="object-cover"
        />
        <div
          aria-hidden="true"
          className={cn("absolute inset-y-0 left-0 w-3", backdrop.stripeClass)}
        />
        <div className="relative z-10 max-h-[90dvh] overflow-y-auto p-md sm:p-xl">
          <div className="glass flex flex-col gap-lg rounded-panel p-lg sm:p-xl">
            <ConfirmationBody
              preview={preview}
              limit={limit}
              remainingMs={remainingMs}
              acknowledged={acknowledged}
              onAcknowledgedChange={(value) => {
                setAcknowledged(value);
                if (value) setError(null);
              }}
              onPlace={handlePlace}
              onChangeSomething={stableClose}
              onRefresh={onRefresh}
              placing={placing}
              error={error}
              titleId={titleId}
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}

export interface ConfirmationSheetProps {
  open: boolean;
  preview: Preview | null;
  limit: number;
  onClose: () => void;
  onRefresh: () => void;
  onPlaced: (order: Order) => void;
}

export function ConfirmationSheet({
  open,
  preview,
  limit,
  onClose,
  onRefresh,
  onPlaced,
}: ConfirmationSheetProps) {
  return (
    <AnimatePresence>
      {open && preview && (
        <SheetPanel
          key={preview.id}
          preview={preview}
          limit={limit}
          onClose={onClose}
          onRefresh={onRefresh}
          onPlaced={onPlaced}
        />
      )}
    </AnimatePresence>
  );
}
