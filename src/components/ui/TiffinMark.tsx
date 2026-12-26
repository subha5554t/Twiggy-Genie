import { cn } from "@/lib/cn";

export function TiffinMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("h-6 w-6 shrink-0 text-primary", className)}
    >
      <path d="M7 6h10" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <rect x="6" y="6" width="12" height="5" rx="1" />
      <rect x="6" y="11" width="12" height="5" rx="1" />
      <rect x="6" y="16" width="12" height="5" rx="1" />
    </svg>
  );
}
