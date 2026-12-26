"use client";

import { motion, useScroll } from "motion/react";
import { AlertCircle, Check } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { HomeLenis } from "@/components/layout/HomeLenis";
import { HomeFooter } from "@/components/layout/HomeFooter";
import { TiffinStage } from "@/components/tiffin/TiffinStage";
import { useApp } from "@/components/providers/AppProvider";
import { CITY_DISHES } from "@/lib/catalog";
import { buildSafetyChecks, formatINR } from "@/lib/policy";
import { cn } from "@/lib/cn";

const EXAMPLES = [
  "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian",
  "ghar jaisa dal khichdi aur dahi, mild spice, under ₹220",
  "high-protein lunch near Koramangala, no soy or shellfish",
] as const;

const STEPS = [
  {
    title: "1. Ask",
    desktop:
      "Write what you feel like eating in English or Hinglish, with your time limit and budget.",
    mobile: "Say what you want in English or Hinglish.",
  },
  {
    title: "2. Check",
    desktop:
      "Genie filters out your allergens, verifies vegetarian or Jain rules, and packs matching dishes into your tiffin.",
    mobile: "Genie verifies diet, allergies, and rupee budget.",
  },
  {
    title: "3. Confirm",
    desktop:
      "Review the exact items, rupee total, and arrival time. Nothing is ordered until you press Place order.",
    mobile: "Approve your tiffin before any order is placed.",
  },
] as const;

export function HomeView() {
  const router = useRouter();
  const { askGenie, cartSummary, genie, profile } = useApp();
  const { scrollYProgress } = useScroll();
  const [query, setQuery] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const safety = buildSafetyChecks(cartSummary, {
    profile,
    queryDiet: genie.queryDiet,
    extraAllergens: genie.extraAllergens,
    cap: genie.cap,
  });

  const tierCount = cartSummary.tierCount;
  const physicalNote =
    tierCount > 0 && cartSummary.renderedTierCount < tierCount
      ? `Showing ${cartSummary.renderedTierCount} of ${tierCount} tiers · ${cartSummary.etaMinutes} min`
      : tierCount > 0
        ? `Each dish adds a new tier · ${cartSummary.etaMinutes} min`
        : "Each dish adds a new tier · Ask Genie to start";

  function goToGenie(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      setFormError("Tell Genie what you feel like eating first.");
      return;
    }
    setFormError(null);
    askGenie(trimmed);
    router.push("/genie");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    goToGenie(query);
  }

  return (
    <>
      <HomeLenis />
      <main id="main-content" tabIndex={-1} className="flex-1">
        {/* Asymmetric 60 / 40 editorial hero */}
        <section className="mx-auto grid max-w-[1440px] grid-cols-1 items-stretch lg:grid-cols-10">
          <div className="flex flex-col justify-center gap-lg px-md py-xl md:px-2xl md:py-2xl lg:col-span-6 lg:gap-xl lg:py-3xl">
            <div className="flex max-w-2xl flex-col gap-md">
              <h1 className="text-balance font-headline text-display-lg-mobile text-on-surface md:text-display-lg">
                Say what you want to eat
              </h1>
              <p className="hidden max-w-prose text-pretty font-body text-body-md text-on-surface-variant md:block">
                Type in plain English or Hinglish. Genie checks your diet, allergies, and budget,
                fills your tiffin, and never places an order until you say yes.
              </p>
              <p className="font-body text-body-md text-on-surface-variant md:hidden">
                Tell Genie your craving, diet, and budget. Nothing is ordered until you say yes.
              </p>
            </div>

            <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-sm sm:flex-row">
              <label className="sr-only" htmlFor="home-query">
                What do you want to eat?
              </label>
              <div className="flex-1">
                <input
                  id="home-query"
                  name="query"
                  type="text"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  aria-invalid={formError ? "true" : undefined}
                  aria-describedby={formError ? "home-query-error" : undefined}
                  placeholder="something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian"
                  className={cn("field min-h-[48px] sm:min-h-[52px]", formError && "field-error")}
                />
                {formError && (
                  <p id="home-query-error" role="alert" className="mt-xs text-body-sm text-error">
                    {formError}
                  </p>
                )}
              </div>
              <button
                type="submit"
                className="btn btn-primary min-h-[48px] shrink-0 px-xl sm:min-h-[52px]"
              >
                Find food
              </button>
            </form>

            <div className="flex max-w-2xl flex-col gap-sm">
              <p className="text-body-sm text-on-surface-variant">Try asking:</p>
              <ul className="flex flex-col items-start gap-sm">
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => goToGenie(example)}
                      className="text-left text-body-md text-on-surface underline decoration-outline underline-offset-4 transition-colors duration-state-change hover:decoration-primary"
                    >
                      “{example}”
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Tiffin hero */}
          <div className="relative flex min-h-[420px] items-end overflow-hidden border-outline bg-surface-steel p-md md:min-h-[520px] lg:col-span-4 lg:min-h-[620px] lg:border-l lg:p-lg">
            <div
              aria-hidden="true"
              className="absolute inset-x-0 bottom-0 h-[42%] bg-turmeric"
            />
            <div aria-hidden="true" className="absolute inset-y-0 left-0 z-10 w-2 bg-primary" />
            <div className="absolute inset-0">
              <TiffinStage
                tierCount={tierCount}
                scrollProgress={scrollYProgress}
                sizes="(min-width: 1024px) 40vw, 100vw"
                posterClassName="object-cover object-center"
              />
            </div>

            <div className="glass relative z-10 flex w-full flex-col gap-sm rounded-panel p-md">
              <div className="flex items-baseline justify-between gap-sm">
                <div>
                  <h2 className="font-headline text-headline-sm text-on-surface">
                    {tierCount === 0
                      ? "Empty steel tiffin"
                      : `${tierCount}-tier steel tiffin`}
                  </h2>
                  <p className="text-body-sm text-on-surface">{physicalNote}</p>
                </div>
                <span className="shrink-0 font-headline text-headline-sm tabular-nums text-on-surface">
                  {formatINR(cartSummary.total)}
                </span>
              </div>
              <div className="flex flex-wrap gap-xs border-t border-outline pt-xs">
                {safety.map((check, index) => (
                  <motion.span
                    key={check.key}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: 0.1 + index * 0.05, ease: "easeOut" }}
                    className={cn(
                      "inline-flex items-center gap-xs rounded-input px-sm py-xs text-label-sm",
                      check.ok
                        ? "bg-primary-container text-primary"
                        : "bg-error-container text-error",
                    )}
                  >
                    {check.ok ? (
                      <Check aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5" />
                    ) : (
                      <AlertCircle aria-hidden="true" strokeWidth={1.5} className="h-3.5 w-3.5" />
                    )}
                    {check.label}
                  </motion.span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Editorial strip of dish photos in uneven widths */}
        <section className="mx-auto max-w-[1440px] border-t border-outline px-md py-xl md:px-2xl md:py-2xl">
          <div className="mb-lg flex items-baseline justify-between gap-md">
            <h2 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-md">
              <span className="md:hidden">Across six cities</span>
              <span className="hidden md:inline">Across six cities tonight</span>
            </h2>
            <span className="hidden text-body-sm text-on-surface-variant md:inline">
              Bengaluru · Mumbai · Delhi · Hyderabad · Chennai · Pune
            </span>
          </div>

          <div className="grid grid-cols-12 gap-sm md:gap-md">
            {CITY_DISHES.map((dish, index) => {
              const tallDesktop = index < 3;
              const shortMobile = dish.id === "city-biryani" || dish.id === "city-misal";
              return (
                <motion.article
                  key={dish.id}
                  data-cursor="grow"
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: "-40px" }}
                  transition={{ duration: 0.4, delay: index * 0.05, ease: [0.2, 0, 0, 1] }}
                  className={cn(
                    "group flex flex-col overflow-hidden rounded-photo border border-outline bg-surface",
                    dish.className,
                  )}
                >
                  <div
                    className={cn(
                      "relative w-full overflow-hidden border-b border-outline",
                      shortMobile ? "h-32" : "h-36",
                      tallDesktop ? "md:h-[250px]" : "md:h-[220px]",
                    )}
                  >
                    <Image
                      src={dish.image}
                      alt={dish.alt}
                      fill
                      sizes="(min-width: 768px) 40vw, 60vw"
                      className="object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-baseline justify-between gap-xs bg-surface px-sm py-xs md:gap-sm md:px-md md:py-sm">
                    <h3 className="truncate text-label-sm font-medium text-on-surface md:font-headline md:text-headline-sm md:font-semibold">
                      <span className="md:hidden">{dish.shortName}</span>
                      <span className="hidden md:inline">{dish.name}</span>
                    </h3>
                    <span className="shrink-0 text-label-sm text-on-surface-variant md:text-body-sm">
                      {dish.city}
                    </span>
                  </div>
                </motion.article>
              );
            })}
          </div>
          <p className="mt-md text-body-sm text-on-surface-variant">
            Photos are illustrative, not a specific kitchen&apos;s dish.
          </p>
        </section>

        {/* Three-step sequence */}
        <section className="border-t border-outline bg-surface-steel">
          <div className="mx-auto max-w-[1440px] px-md py-xl md:px-2xl md:py-2xl">
            <h2 className="mb-xl hidden font-headline text-headline-md text-on-surface md:block">
              How a tiffin comes together
            </h2>
            <ol className="grid grid-cols-1 gap-lg md:grid-cols-3 md:gap-xl md:border-t md:border-outline md:pt-lg">
              {STEPS.map((step) => (
                <li key={step.title} className="flex flex-col gap-xs md:gap-sm">
                  <span className="font-headline text-headline-sm tabular-nums text-primary">
                    {step.title}
                  </span>
                  <p className="text-body-md text-on-surface md:hidden">{step.mobile}</p>
                  <p className="hidden text-body-md text-on-surface md:block">{step.desktop}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <HomeFooter />
    </>
  );
}
