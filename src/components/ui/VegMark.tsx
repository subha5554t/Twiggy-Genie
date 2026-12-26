import { cn } from "@/lib/cn";
import type { VegType } from "@/lib/types";

const LABEL: Record<VegType, string> = {
  veg: "Vegetarian",
  egg: "Contains egg",
  nonveg: "Non-vegetarian",
};

const FRAME: Record<VegType, string> = {
  veg: "border-primary",
  egg: "border-turmeric",
  nonveg: "border-error",
};

const DOT: Record<VegType, string> = {
  veg: "bg-primary",
  egg: "bg-turmeric",
  nonveg: "bg-error",
};

export function VegMark({
  vegType,
  className,
  size = "md",
}: {
  vegType: VegType;
  className?: string;
  size?: "sm" | "md";
}) {
  return (
    <span
      role="img"
      aria-label={LABEL[vegType]}
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-sm border bg-surface",
        size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4",
        FRAME[vegType],
        className,
      )}
    >
      <span
        className={cn("rounded-full", size === "sm" ? "h-1.5 w-1.5" : "h-2 w-2", DOT[vegType])}
      />
    </span>
  );
}
