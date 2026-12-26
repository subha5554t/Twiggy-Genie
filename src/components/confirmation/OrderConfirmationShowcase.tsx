"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmationBody } from "./ConfirmationBody";
import { useHydrated } from "@/components/providers/useHydrated";
import { useNow } from "@/components/providers/useNow";
import { DISH_MAP, makeOrderItem } from "@/lib/catalog";
import { calculateTotals, HIGH_VALUE_THRESHOLD } from "@/lib/policy";
import type { Preview } from "@/lib/types";

const TEN_MINUTES = 10 * 60 * 1000;
const SHOWCASE_LIMIT = 500;

function makeFixturePreview(
  id: string,
  dishLines: Array<[string, number]>,
  etaMinutes: number,
  expiresAt: number,
): Preview {
  const items = dishLines.map(([dishId, qty]) => makeOrderItem(DISH_MAP[dishId], qty));
  const first = DISH_MAP[dishLines[0][0]];
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
  const { deliveryFee, total } = calculateTotals(subtotal);
  return {
    id,
    expiresAt,
    restaurantId: first.restaurantId,
    restaurantName: first.restaurantName,
    area: first.area,
    items,
    subtotal,
    deliveryFee,
    total,
    address: "12th Main, Indiranagar",
    etaMinutes,
    highValue: total > HIGH_VALUE_THRESHOLD,
  };
}

function buildPreviews(): { standard: Preview; group: Preview } {
  const expiresAt = Date.now() + TEN_MINUTES;
  return {
    standard: makeFixturePreview(
      "showcase-standard",
      [
        ["demo-dosa", 1],
        ["demo-coffee", 1],
      ],
      22,
      expiresAt,
    ),
    group: makeFixturePreview(
      "showcase-group",
      [
        ["demo-biryani", 6],
        ["demo-salan", 6],
      ],
      34,
      expiresAt,
    ),
  };
}

interface ShowcasePanelProps {
  kind: "standard" | "group";
  preview: Preview;
  remainingMs: number;
  onRefresh: () => void;
}

function ShowcasePanel({ kind, preview, remainingMs, onRefresh }: ShowcasePanelProps) {
  const router = useRouter();
  const [acknowledged, setAcknowledged] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placedLabel, setPlacedLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const placingRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const highValue = preview.highValue;
  const backdrop = highValue
    ? {
        image: "/images/biryani.webp",
        wrapperClass: "bg-primary",
        stripeClass: "bg-primary",
      }
    : {
        image: "/images/dosa.webp",
        wrapperClass: "bg-turmeric",
        stripeClass: "bg-turmeric",
      };

  function resetFresh() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    placingRef.current = false;
    setPlacing(false);
    setPlacedLabel(null);
    setError(null);
    setAcknowledged(false);
    onRefresh();
  }

  function handlePlace() {
    if (placingRef.current) return;
    if (remainingMs <= 0) {
      setError("This confirmation has expired. Refresh the quote to try again.");
      return;
    }
    if (highValue && !acknowledged) {
      setError("Tick the confirmation box before placing this high-value order.");
      return;
    }
    placingRef.current = true;
    setPlacing(true);
    setError(null);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      placingRef.current = false;
      setPlacing(false);
      setPlacedLabel(
        `Order placed — preview #${kind === "group" ? "TG-4822" : "TG-4823"}`,
      );
    }, 450);
  }

  return (
    <div
      className={`relative overflow-hidden rounded-panel border border-outline p-md md:p-xl ${backdrop.wrapperClass}`}
    >
      <Image
        src={backdrop.image}
        alt=""
        aria-hidden="true"
        fill
        sizes="(min-width: 1024px) 50vw, 100vw"
        className="object-cover"
      />
      <div aria-hidden="true" className={`absolute inset-y-0 left-0 w-3 ${backdrop.stripeClass}`} />
      <section
        className="glass relative z-10 flex flex-col gap-lg rounded-panel p-lg md:p-xl"
        aria-label={highValue ? "High-value confirmation preview" : "Standard confirmation preview"}
      >
        <ConfirmationBody
          preview={preview}
          limit={SHOWCASE_LIMIT}
          remainingMs={remainingMs}
          acknowledged={acknowledged}
          onAcknowledgedChange={(value) => {
            setAcknowledged(value);
            if (value) setError(null);
          }}
          onPlace={handlePlace}
          onChangeSomething={() => router.push("/genie")}
          onRefresh={resetFresh}
          placing={placing}
          placedLabel={placedLabel}
          onReset={resetFresh}
          error={error}
        />
      </section>
    </div>
  );
}

export function OrderConfirmationShowcase() {
  const hydrated = useHydrated();
  const now = useNow(1000, hydrated);
  const [previews, setPreviews] = useState(buildPreviews);

  function refresh(kind: "standard" | "group") {
    setPreviews((current) => ({
      ...current,
      [kind]: {
        ...current[kind],
        id: `${current[kind].id}-${Date.now()}`,
        expiresAt: Date.now() + TEN_MINUTES,
      },
    }));
  }

  const remainingFor = (preview: Preview) =>
    hydrated ? Math.max(0, preview.expiresAt - now) : TEN_MINUTES;

  return (
    <>
      <div className="mb-xl">
        <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
          Confirm your order
        </h1>
        <p className="mt-xs text-body-md text-on-surface-variant">
          Genie never places an order until you review the items, address, and rupee total.
        </p>
      </div>

      <div className="grid grid-cols-1 items-start gap-xl lg:grid-cols-2">
        <ShowcasePanel
          kind="standard"
          preview={previews.standard}
          remainingMs={remainingFor(previews.standard)}
          onRefresh={() => refresh("standard")}
        />
        <ShowcasePanel
          kind="group"
          preview={previews.group}
          remainingMs={remainingFor(previews.group)}
          onRefresh={() => refresh("group")}
        />
      </div>

      <p className="mt-xl max-w-prose text-body-sm text-on-surface-variant">
        Preview of both confirmation variants using sample tiffins. Placing an order here does not
        add to your order history — review and place live demo orders from{" "}
        <a href="/genie" className="text-link">
          Genie
        </a>
        .
      </p>
    </>
  );
}
