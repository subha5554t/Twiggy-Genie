"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { useId, useState } from "react";

/**
 * Collapsible reasoning summary. Collapsed by default, matching the Stitch
 * "Searched restaurants in Indiranagar (3 steps)" disclosure.
 */
export function ReasoningDisclosure({
  label,
  steps,
}: {
  label: string;
  steps: string[];
}) {
  const [open, setOpen] = useState(false);
  const regionId = useId();

  return (
    <div className="max-w-xl rounded-input border border-outline bg-surface px-md py-sm">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls={regionId}
        className="flex min-h-[36px] w-full items-center justify-between gap-sm text-left text-body-sm font-medium text-on-surface-variant"
      >
        <span className="flex items-center gap-sm">
          <Check aria-hidden="true" strokeWidth={1.5} className="h-4 w-4 shrink-0 text-primary" />
          {label}
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.5}
          className={`h-4 w-4 shrink-0 text-on-surface-variant transition-transform duration-150 ease-out ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={regionId}
            key="steps"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
            className="overflow-hidden"
          >
            <ol className="mt-sm flex flex-col gap-xs border-t border-outline pt-sm text-body-sm text-on-surface-variant">
              {steps.map((step, index) => (
                <li key={step} className="flex gap-xs">
                  <span className="tabular-nums">{index + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
