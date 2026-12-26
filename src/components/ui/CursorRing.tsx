"use client";

import { useEffect, useRef } from "react";

/** Small ring on fine pointers only; grows over dish cards. Native cursor stays visible. */
export function CursorRing() {
  const ringRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const ring = ringRef.current;
    if (!ring) return;
    const finePointer = window.matchMedia("(pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    let hovering = false;

    const move = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const target = event.target as Element | null;
      hovering = Boolean(target?.closest('[data-cursor="grow"]'));
      ring.style.opacity = "1";
      ring.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%) scale(${hovering ? 2.2 : 1})`;
    };

    const leave = () => {
      ring.style.opacity = "0";
    };

    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      ring.style.opacity = "0";
    };
  }, []);

  return (
    <div
      ref={ringRef}
      aria-hidden="true"
      className="pointer-events-none fixed left-0 top-0 z-[95] hidden h-6 w-6 rounded-full border-[1.5px] border-primary opacity-0 transition-[transform,opacity] duration-150 ease-out lg:block"
    />
  );
}
