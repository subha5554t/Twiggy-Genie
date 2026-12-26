"use client";

import { motion } from "motion/react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CartLineRow, CartTotals, OverCapNotice } from "./CartParts";
import { MobileCartSheet } from "./MobileCartSheet";
import { ConfirmationSheet } from "@/components/confirmation/ConfirmationSheet";
import { useApp } from "@/components/providers/AppProvider";
import { TiffinStage } from "@/components/tiffin/TiffinStage";
import { useMediaQuery } from "@/components/tiffin/useMediaQuery";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ReasoningDisclosure } from "@/components/ui/ReasoningDisclosure";
import { SafetyPills } from "@/components/ui/SafetyPills";
import { TiffinMark } from "@/components/ui/TiffinMark";
import { VegMark } from "@/components/ui/VegMark";
import { DISH_MAP } from "@/lib/catalog";
import { buildSafetyChecks, formatINR, formatSpice, MAX_RENDERED_TIERS } from "@/lib/policy";
import type { Dish, Order, Preview } from "@/lib/types";

function DishRow({
  dish,
  index,
  disabled,
  onAdd,
}: {
  dish: Dish;
  index: number;
  disabled: boolean;
  onAdd: (dishId: string) => void;
}) {
  return (
    <motion.article
      data-cursor="grow"
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05, ease: [0.2, 0, 0, 1] }}
      className="flex flex-col justify-between gap-md border-b border-outline py-lg sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-md">
        <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-photo border border-outline bg-surface-steel sm:h-24 sm:w-24">
          {dish.image ? (
            <Image
              src={dish.image}
              alt={dish.name}
              fill
              sizes="96px"
              className="object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center" aria-hidden="true">
              <TiffinMark className="h-7 w-7 text-on-surface-variant" />
            </span>
          )}
        </div>
        <div className="flex flex-col gap-xs">
          <header className="flex items-center gap-sm">
            <VegMark vegType={dish.vegType} size="sm" className="sm:hidden" />
            <VegMark vegType={dish.vegType} className="hidden sm:inline-flex" />
            <h2 className="font-headline text-headline-sm text-on-surface">{dish.name}</h2>
          </header>
          <p className="text-body-sm text-on-surface-variant">
            {dish.restaurantName} · {formatSpice(dish.spiceLabel)} · {dish.etaMinutes} min
          </p>
          <p className="text-label-lg tabular-nums text-on-surface">{formatINR(dish.price)}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onAdd(dish.id)}
        disabled={disabled}
        className="btn btn-primary min-h-[44px] w-full shrink-0 px-lg sm:w-auto"
      >
        Add to cart
      </button>
    </motion.article>
  );
}

export function GenieView() {
  const router = useRouter();
  const {
    profile,
    genie,
    cartSummary: summary,
    addToCart,
    increment,
    setQty,
    raiseCap,
    submitGenie,
    createPreview,
  } = useApp();

  const [input, setInput] = useState("");
  const [composerError, setComposerError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [cartError, setCartError] = useState<string | null>(null);
  const [pendingDishId, setPendingDishId] = useState<string | null>(null);
  const [confirmPreview, setConfirmPreview] = useState<Preview | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const previousMessageCount = useRef(genie.messages.length);
  const previousStatus = useRef(genie.status);
  const hasInteracted = useRef(false);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  useEffect(() => {
    const grew = genie.messages.length > previousMessageCount.current;
    const startedSearching =
      genie.status === "searching" && previousStatus.current !== "searching";
    previousMessageCount.current = genie.messages.length;
    previousStatus.current = genie.status;
    if (hasInteracted.current && (grew || startedSearching)) {
      endRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [genie.messages.length, genie.status]);

  const checks = buildSafetyChecks(summary, {
    profile,
    queryDiet: genie.queryDiet,
    extraAllergens: genie.extraAllergens,
    cap: genie.cap,
  });
  const searching = genie.status === "searching";
  const reviewBlockReason =
    summary.count === 0
      ? null
      : summary.hasBlockedItems
        ? "Remove dishes that conflict with your diet or allergens."
        : summary.overCap
          ? "Raise your limit or remove a dish to review the order."
          : null;
  const canReview = summary.count > 0 && !summary.hasBlockedItems && !summary.overCap && !searching;

  const tiffinMeta =
    summary.count === 0
      ? "Empty tiffin · Ask Genie for a meal"
      : `${summary.tierCount} ${summary.tierCount === 1 ? "tier" : "tiers"} · Arrives in ${summary.etaMinutes} min`;

  const pendingDish = pendingDishId ? DISH_MAP[pendingDishId] : null;

  function focusComposer() {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: "center" });
  }

  function handleAdd(dishId: string) {
    const dish = DISH_MAP[dishId];
    if (!dish) return;
    const result = addToCart(dishId, 1);
    if (result.ok) {
      setFeedback(`${dish.name} added to your tiffin.`);
      setCartError(null);
      return;
    }
    if (result.code === "CART_OTHER_RESTAURANT") {
      setPendingDishId(dishId);
      return;
    }
    setCartError(result.reason ?? "That dish could not be added to your tiffin.");
  }

  function handleConfirmReplace() {
    if (!pendingDishId) return;
    const dish = DISH_MAP[pendingDishId];
    const result = addToCart(pendingDishId, 1, { replace: true });
    setPendingDishId(null);
    if (result.ok && dish) {
      setFeedback(`Started a fresh tiffin with ${dish.name}.`);
      setCartError(null);
    } else {
      setCartError(result.reason ?? "That dish could not be added to your tiffin.");
    }
  }

  function handleIncrement(dishId: string) {
    increment(dishId, 1);
    setCartError(null);
  }

  function handleDecrement(dishId: string) {
    increment(dishId, -1);
    setCartError(null);
  }

  function handleRemove(dishId: string) {
    setQty(dishId, 0);
    setCartError(null);
  }

  function handleRaiseCap(nextCap: number) {
    raiseCap(nextCap);
    setCartError(null);
    setFeedback(`Budget limit raised to ${formatINR(nextCap)}.`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching) return;
    const trimmed = input.trim();
    if (!trimmed) {
      setComposerError("Type what you feel like eating or what you want to change.");
      inputRef.current?.focus();
      return;
    }
    setComposerError(null);
    setInput("");
    hasInteracted.current = true;
    submitGenie(trimmed);
  }

  function handleAlternative(name: string, meta: string) {
    if (searching) return;
    hasInteracted.current = true;
    submitGenie(`${name} ${meta}`);
  }

  function openReview() {
    if (!canReview) return;
    const preview = createPreview();
    if (!preview) {
      setCartError("Your tiffin can't be reviewed right now. Check your items and budget.");
      return;
    }
    setCartError(null);
    setConfirmPreview(preview);
    setConfirmOpen(true);
  }

  function closeConfirm() {
    setConfirmOpen(false);
  }

  function refreshConfirm() {
    const next = createPreview();
    if (next) {
      setConfirmPreview(next);
      return;
    }
    setConfirmOpen(false);
    setCartError("Your tiffin changed and can't be reviewed. Check your items and budget.");
  }

  function handlePlaced(order: Order) {
    setConfirmOpen(false);
    setConfirmPreview(null);
    setFeedback("");
    router.push(`/orders/${order.id}?placed=1`);
  }

  return (
    <>
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 items-stretch lg:grid-cols-10"
      >
        {/* Left 60%: conversation and dish results */}
        <section className="flex flex-col justify-between gap-xl border-outline px-md py-lg pb-48 md:px-2xl md:py-xl lg:col-span-6 lg:border-r lg:pb-xl">
          <div className="flex flex-col gap-lg">
            {genie.messages.length === 0 ? (
              <div className="flex flex-col gap-sm">
                <h1 className="font-headline text-headline-md text-on-surface">What are you craving?</h1>
                <p className="max-w-prose text-body-md text-on-surface-variant">
                  Ask in English or Hinglish. Genie checks your diet, allergies, and budget before
                  suggesting anything.
                </p>
              </div>
            ) : (
              <h1 className="sr-only">Order food with Genie</h1>
            )}

            {genie.messages.map((message) =>
              message.role === "user" ? (
                <div key={message.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-panel border border-outline bg-surface-steel px-lg py-md sm:max-w-lg">
                    <p className="text-body-md text-on-surface">{message.text}</p>
                  </div>
                </div>
              ) : (
                <div key={message.id} className="flex flex-col gap-md">
                  {message.stepsLabel && message.steps && message.steps.length > 0 && (
                    <ReasoningDisclosure label={message.stepsLabel} steps={message.steps} />
                  )}
                  <div className="max-w-prose">
                    <p className="text-body-md text-on-surface">{message.text}</p>
                  </div>

                  {message.fallback && (
                    <div className="flex max-w-xl flex-col gap-md">
                      <div className="rounded-input border border-error bg-error-container p-md">
                        <p className="text-label-lg text-error">{message.fallback.title}</p>
                        <p className="mt-xs text-body-sm text-on-error-container">
                          {message.fallback.detail}
                        </p>
                      </div>
                      {message.fallback.alternatives.length > 0 && (
                        <div className="flex flex-col items-start gap-xs">
                          <span className="text-label-sm text-on-surface-variant">
                            Safe alternatives nearby:
                          </span>
                          {message.fallback.alternatives.map((alternative) => (
                            <button
                              key={alternative.name}
                              type="button"
                              disabled={searching}
                              onClick={() => handleAlternative(alternative.name, alternative.meta)}
                              className="text-link text-left text-body-md disabled:opacity-50"
                            >
                              {alternative.name} ({alternative.meta})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {message.results && message.results.length > 0 && (
                    <div className="flex flex-col border-t border-outline">
                      {message.results.map((dishId, index) => {
                        const dish = DISH_MAP[dishId];
                        if (!dish) return null;
                        return (
                          <DishRow
                            key={`${message.id}-${dishId}-${index}`}
                            dish={dish}
                            index={index}
                            disabled={searching}
                            onAdd={handleAdd}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
              ),
            )}

            {searching && (
              <div className="flex flex-col gap-md" aria-busy="true">
                <p className="text-body-sm text-on-surface-variant">
                  Searching kitchens in {genie.locality || "your area"} for dishes that fit your
                  rules…
                </p>
                <div className="flex flex-col border-t border-outline">
                  {[0, 1, 2].map((row) => (
                    <div
                      key={row}
                      className="flex items-center justify-between gap-md border-b border-outline py-lg"
                    >
                      <div className="flex items-start gap-md">
                        <div className="h-20 w-20 shrink-0 animate-pulse rounded-photo bg-surface-steel sm:h-24 sm:w-24" />
                        <div className="flex flex-col gap-sm pt-xs">
                          <div className="h-5 w-44 animate-pulse rounded-photo bg-surface-steel sm:w-56" />
                          <div className="h-4 w-32 animate-pulse rounded-photo bg-surface-steel" />
                          <div className="h-4 w-16 animate-pulse rounded-photo bg-surface-steel" />
                        </div>
                      </div>
                      <div className="hidden h-11 w-28 animate-pulse rounded-input bg-surface-steel sm:block" />
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div ref={endRef} aria-hidden="true" className="scroll-mb-44 lg:scroll-mb-6" />
          </div>

          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-sm border-t border-outline pt-md">
            {composerError && (
              <p id="composer-error" role="alert" className="text-body-sm text-error">
                {composerError}
              </p>
            )}
            <div className="flex gap-sm">
              <label className="sr-only" htmlFor="chat-input">
                Reply to Genie
              </label>
              <input
                ref={inputRef}
                id="chat-input"
                name="chat"
                type="text"
                autoComplete="off"
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  if (composerError) setComposerError(null);
                }}
                aria-invalid={composerError ? "true" : undefined}
                aria-describedby={composerError ? "composer-error" : undefined}
                placeholder="Ask for a drink, swap spice level, or change budget..."
                className="field min-h-[48px] flex-1"
              />
              <button
                type="submit"
                disabled={searching}
                className="btn btn-primary min-h-[48px] shrink-0 px-lg"
              >
                {searching ? "Searching…" : "Send"}
              </button>
            </div>
          </form>
        </section>

        {/* Right 40%: photo + flat turmeric edge behind the glass cart panel */}
        <aside className="relative hidden overflow-hidden bg-turmeric p-lg md:p-xl lg:col-span-4 lg:flex lg:flex-col lg:justify-between">
          <Image
            src="/images/food-spread.webp"
            alt=""
            aria-hidden="true"
            fill
            sizes="(min-width: 1024px) 40vw, 100vw"
            className="object-cover"
          />
          <div aria-hidden="true" className="absolute inset-y-0 left-0 w-3 bg-turmeric" />

          <div className="glass relative z-10 flex flex-col gap-lg rounded-panel p-lg">
            <div className="flex items-start justify-between gap-md">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">Your tiffin</h2>
                <p className="text-body-sm text-on-surface">{tiffinMeta}</p>
              </div>
              <span className="font-headline text-headline-sm tabular-nums text-on-surface">
                {formatINR(summary.count > 0 ? summary.subtotal : 0)}
              </span>
            </div>

            <div className="flex flex-col items-center gap-xs py-xs">
              <div className="relative h-44 w-40 overflow-hidden rounded-photo border border-outline bg-surface shadow-sm">
                {isDesktop ? (
                  <TiffinStage
                    tierCount={summary.renderedTierCount}
                    sizes="160px"
                    posterClassName="object-contain p-sm"
                  />
                ) : (
                  <Image
                    src="/images/tiffin-fallback.webp"
                    alt=""
                    aria-hidden="true"
                    fill
                    sizes="160px"
                    className="object-contain p-sm"
                  />
                )}
              </div>
              {summary.tierCount > MAX_RENDERED_TIERS && (
                <p className="text-body-sm text-on-surface-variant">
                  Showing {summary.renderedTierCount} of {summary.tierCount} tiers
                </p>
              )}
            </div>

            <SafetyPills checks={checks} />

            {summary.count === 0 ? (
              <div className="flex flex-col items-center gap-sm rounded-input border border-dashed border-outline bg-surface/70 p-lg text-center">
                <p className="font-headline text-headline-sm text-on-surface">
                  Your tiffin is empty
                </p>
                <p className="text-body-sm text-on-surface-variant">
                  Ask Genie for a meal and every dish you pick becomes a new tier.
                </p>
                <button
                  type="button"
                  onClick={focusComposer}
                  className="btn btn-primary mt-xs min-h-[44px] px-md"
                >
                  Find food
                </button>
              </div>
            ) : (
              <>
                <ul className="flex flex-col divide-y divide-outline border-y border-outline">
                  {summary.lines.map((line) => (
                    <CartLineRow
                      key={line.item.dishId}
                      line={line}
                      onIncrement={handleIncrement}
                      onDecrement={handleDecrement}
                      onRemove={handleRemove}
                    />
                  ))}
                </ul>
                <CartTotals summary={summary} />
              </>
            )}

            <OverCapNotice summary={summary} cap={genie.cap} onRaise={handleRaiseCap} />

            {cartError && (
              <p
                role="alert"
                className="rounded-input border border-error bg-error-container px-md py-sm text-body-sm text-error"
              >
                {cartError}
              </p>
            )}

            <div className="flex flex-col gap-xs">
              <button
                type="button"
                onClick={openReview}
                disabled={!canReview}
                aria-describedby={reviewBlockReason ? "review-block-reason" : undefined}
                className="btn btn-primary min-h-[48px] w-full"
              >
                Review order
              </button>
              {reviewBlockReason && (
                <p id="review-block-reason" className="text-body-sm text-on-surface-variant">
                  {reviewBlockReason}
                </p>
              )}
            </div>
          </div>
        </aside>
      </main>

      <p className="sr-only" role="status" aria-live="polite">
        {searching ? "Searching restaurants for dishes that fit your rules." : feedback}
      </p>

      <MobileCartSheet
        summary={summary}
        checks={checks}
        cap={genie.cap}
        cartError={cartError}
        canReview={canReview}
        reviewBlockReason={reviewBlockReason}
        onIncrement={handleIncrement}
        onDecrement={handleDecrement}
        onRemove={handleRemove}
        onRaise={handleRaiseCap}
        onReview={openReview}
        onFindFood={focusComposer}
      />

      <ConfirmDialog
        open={pendingDish !== null}
        title="Replace your tiffin?"
        description={
          <>
            <p>
              Your tiffin already has dishes from {summary.restaurantName ?? "another kitchen"}.
              Adding {pendingDish?.name} starts a fresh tiffin from {pendingDish?.restaurantName}.
            </p>
            <p className="mt-sm">The current items will be cleared.</p>
          </>
        }
        confirmLabel="Replace tiffin"
        cancelLabel="Keep current tiffin"
        onConfirm={handleConfirmReplace}
        onCancel={() => setPendingDishId(null)}
      />

      <ConfirmationSheet
        open={confirmOpen && confirmPreview !== null}
        preview={confirmPreview}
        limit={profile.budget}
        onClose={closeConfirm}
        onRefresh={refreshConfirm}
        onPlaced={handlePlaced}
      />
    </>
  );
}
