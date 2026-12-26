"use client";

import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import type { SafetyCheck } from "@/lib/types";

export function SafetyPills({
  checks,
  className,
  animate = true,
}: {
  checks: SafetyCheck[];
  className?: string;
  animate?: boolean;
}) {
  return (
    <ul className={cn("flex flex-wrap gap-sm", className)} aria-label="Safety checks">
      <AnimatePresence initial={false} mode="popLayout">
        {checks.map((check) => (
          <motion.li
            key={check.key}
            layout={animate}
            initial={animate ? { opacity: 0, scale: 0.92, y: 4 } : false}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={animate ? { opacity: 0, scale: 0.92 } : undefined}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className={cn(
              "inline-flex items-center gap-xs rounded-input px-sm py-xs text-label-sm",
              check.ok
                ? "bg-primary-container text-primary"
                : "bg-error-container text-error",
            )}
          >
            {check.ok ? (
              <Check aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <AlertCircle aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5 shrink-0" />
            )}
            {check.label}
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
