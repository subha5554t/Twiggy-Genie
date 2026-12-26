"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import type { MotionValue } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TiffinErrorBoundary } from "./TiffinErrorBoundary";
import { useMediaQuery } from "./useMediaQuery";
import { MAX_RENDERED_TIERS } from "@/lib/policy";
import { cn } from "@/lib/cn";

const TiffinScene = dynamic(() => import("./TiffinScene"), {
  ssr: false,
  loading: () => null,
});

export interface TiffinStageProps {
  tierCount: number;
  className?: string;
  posterSrc?: string;
  posterClassName?: string;
  scrollProgress?: MotionValue<number>;
  sizes?: string;
}

let cachedWebGLSupport: boolean | null = null;

function supportsWebGL(): boolean {
  if (typeof window === "undefined") return false;
  if (cachedWebGLSupport !== null) return cachedWebGLSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    if (!gl) {
      cachedWebGLSupport = false;
      return false;
    }
    const cores = navigator.hardwareConcurrency ?? 8;
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    cachedWebGLSupport = cores > 2 && memory > 2;
    return cachedWebGLSupport;
  } catch {
    cachedWebGLSupport = false;
    return false;
  }
}

const subscribeNoop = () => () => {};

/** False during SSR and hydration, then reflects real WebGL/low-end capability. */
function useWebGLSupport(): boolean {
  return useSyncExternalStore(subscribeNoop, supportsWebGL, () => false);
}

export function TiffinStage({
  tierCount,
  className,
  posterSrc = "/images/tiffin-fallback.webp",
  posterClassName,
  scrollProgress,
  sizes = "(min-width: 1024px) 40vw, 100vw",
}: TiffinStageProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const webglOk = useWebGLSupport();
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(true);
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const finePointer = useMediaQuery("(pointer: fine)");

  useEffect(() => {
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setInView(entry.isIntersecting);
      },
      { rootMargin: "120px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const physicalTiers = Math.min(MAX_RENDERED_TIERS, Math.max(0, Math.floor(tierCount)));
  const showScene = webglOk && !reducedMotion && !failed;
  const label =
    physicalTiers === 0
      ? "Empty brushed stainless-steel tiffin base"
      : `Brushed stainless-steel Indian tiffin with ${physicalTiers} ${
          physicalTiers === 1 ? "tier" : "tiers"
        }${tierCount > MAX_RENDERED_TIERS ? ` (${tierCount} in total)` : ""}`;

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={showScene ? `${label}. Drag to turn it.` : label}
      className={cn("relative h-full w-full overflow-hidden", className)}
    >
      {(!showScene || !inView) && (
        <Image
          src={posterSrc}
          alt=""
          aria-hidden="true"
          fill
          sizes={sizes}
          className={posterClassName ?? "object-cover object-center"}
        />
      )}
      {showScene && (
        <div
          aria-hidden="true"
          className={cn(
            "tiffin-canvas-wrap absolute inset-0 transition-opacity duration-300",
            inView ? "opacity-100" : "opacity-0",
          )}
        >
          <TiffinErrorBoundary onError={() => setFailed(true)}>
            <TiffinScene
              tierCount={physicalTiers}
              paused={!inView}
              finePointer={finePointer}
              reducedMotion={reducedMotion}
              scrollProgress={scrollProgress}
            />
          </TiffinErrorBoundary>
        </div>
      )}
    </div>
  );
}
