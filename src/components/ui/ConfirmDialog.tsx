"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, type ReactNode } from "react";
import { useDialogFocusTrap } from "./useDialogFocusTrap";
import { cn } from "@/lib/cn";

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "primary" | "danger";
  onConfirm: () => void;
  onCancel: () => void;
}

function DialogPanel({
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onCancel,
}: Omit<ConfirmDialogProps, "open">) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCancelRef = useRef(onCancel);
  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);
  const close = useCallback(() => onCancelRef.current(), []);
  useDialogFocusTrap(panelRef, close);

  const titleId = useId();
  const descriptionId = useId();

  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center p-md">
      <motion.div
        className="absolute inset-0 bg-on-surface/45"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        onClick={onCancel}
        aria-hidden="true"
      />
      <motion.div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        tabIndex={-1}
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
        className="relative z-10 w-full max-w-md rounded-panel border border-outline bg-surface p-lg shadow-xl focus:outline-none"
      >
        <h2 id={titleId} className="font-headline text-headline-sm text-on-surface">
          {title}
        </h2>
        <div id={descriptionId} className="mt-sm text-body-md text-on-surface-variant">
          {description}
        </div>
        <div className="mt-lg flex flex-col-reverse gap-sm sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} className="btn btn-secondary sm:flex-1">
            {cancelLabel ?? "Keep it"}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn("btn sm:flex-1", tone === "danger" ? "btn-danger" : "btn-primary")}
          >
            {confirmLabel}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export function ConfirmDialog({ open, ...props }: ConfirmDialogProps) {
  return (
    <AnimatePresence>{open && <DialogPanel key="dialog" {...props} />}</AnimatePresence>
  );
}
