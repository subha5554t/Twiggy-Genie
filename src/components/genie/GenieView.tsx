"use client";

import { motion } from "motion/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CartLineRow, CartTotals, OverCapNotice } from "./CartParts";
import { MobileCartSheet } from "./MobileCartSheet";
import { ConfirmationSheet } from "@/components/confirmation/ConfirmationSheet";
import { dishFromChat, useApp } from "@/components/providers/AppProvider";
import { TiffinStage } from "@/components/tiffin/TiffinStage";
import { useMediaQuery } from "@/components/tiffin/useMediaQuery";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ReasoningDisclosure } from "@/components/ui/ReasoningDisclosure";
import { SafetyPills } from "@/components/ui/SafetyPills";
import { TiffinMark } from "@/components/ui/TiffinMark";
import { VegMark } from "@/components/ui/VegMark";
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
  onAdd: (dish: Dish) => void;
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
        onClick={() => onAdd(dish)}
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
    hydrated,
    userEmail,
    city,
    profile,
    genie,
    cartSummary: summary,
    addToCart,
    increment,
    setQty,
    raiseCap,
    submitGenie,
    requestPreview,
  } = useApp();

  const [input, setInput] = useState("");
  const [composerError, setComposerError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [cartError, setCartError] = useState<string | null>(null);
  const [pendingDish, setPendingDish] = useState<Dish | null>(null);
  const [manualPreview, setManualPreview] = useState<Preview | null>(null);
  const [dismissedPreviewId, setDismissedPreviewId] = useState<string | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const previousMessageCount = useRef(genie.messages.length);
  const previousStatus = useRef(genie.status);
  const hasInteracted = useRef(false);
  const isDesktop = useMediaQuery("(min-width: 1024px)");

  const chatPreview =
    genie.preview && genie.preview.id !== dismissedPreviewId ? genie.preview : null;
  const activePreview = manualPreview ?? chatPreview;
  const confirmOpen = activePreview !== null;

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
  const busy = searching || !hydrated;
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

  function focusComposer() {
    inputRef.current?.focus();
    inputRef.current?.scrollIntoView({ block: "center" });
  }

  async function handleAdd(dish: Dish) {
    const result = await addToCart(dish.id, 1);
    if (result.ok) {
      setFeedback(`${dish.name} added to your tiffin.`);
      setCartError(null);
      return;
    }
    if (result.code === "CART_OTHER_RESTAURANT") {
      setPendingDish(dish);
      return;
    }
    setCartError(result.reason ?? "That dish could not be added to your tiffin.");
  }

  async function handleConfirmReplace() {
    if (!pendingDish) return;
    const dish = pendingDish;
    setPendingDish(null);
    const result = await addToCart(dish.id, 1, { replace: true });
    if (result.ok) {
      setFeedback(`Started a fresh tiffin with ${dish.name}.`);
      setCartError(null);
    } else {
      setCartError(result.reason ?? "That dish could not be added to your tiffin.");
    }
  }

  async function handleIncrement(dishId: string) {
    setCartError(null);
    const result = await increment(dishId, 1);
    if (!result.ok && result.reason) setCartError(result.reason);
  }

  async function handleDecrement(dishId: string) {
    setCartError(null);
    const result = await increment(dishId, -1);
    if (!result.ok && result.reason) setCartError(result.reason);
  }

  async function handleRemove(dishId: string) {
    setCartError(null);
    const result = await setQty(dishId, 0);
    if (!result.ok && result.reason) setCartError(result.reason);
  }

  function handleRaiseCap(nextCap: number) {
    raiseCap(nextCap);
    setCartError(null);
    setFeedback(`Budget limit raised to ${formatINR(nextCap)}.`);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = input.trim();
    if (!trimmed) {
      setComposerError("Type what you feel like eating or what you want to change.");
      inputRef.current?.focus();
      return;
    }
    setComposerError(null);
    setInput("");
    hasInteracted.current = true;
    void submitGenie(trimmed);
  }

  function handleAlternative(name: string, meta: string) {
    if (busy) return;
    hasInteracted.current = true;
    void submitGenie(`${name} ${meta}`);
  }

  /** Ask the server for a fresh quote (and a real confirmation id) for the current tiffin. */
  async function openReview() {
    if (!canReview || reviewBusy) return;
    setReviewBusy(true);
    setCartError(null);
    let result = await requestPreview();
    if (!result.ok && result.code === "HIGH_VALUE_ACK_REQUIRED") {
      // Fetch the high-value quote so the sheet can show the amount and checkbox.
      // The server still refuses to place it until highValueAck is sent.
      result = await requestPreview({ highValueAck: true });
    }
    setReviewBusy(false);
    if (!result.ok) {
      setCartError(result.reason);
      return;
    }
    setManualPreview(result.preview);
  }

  function closeConfirm() {
    if (genie.preview) setDismissedPreviewId(genie.preview.id);
    setManualPreview(null);
  }

  async function refreshConfirm() {
    if (!activePreview || reviewBusy) return;
    const current = activePreview;
    setReviewBusy(true);
    setCartError(null);
    const result = await requestPreview({
      confirmationId: current.id,
      highValueAck: current.highValue,
    });
    setReviewBusy(false);
    if (result.ok) {
      setDismissedPreviewId(current.id);
      setManualPreview(result.preview);
      return;
    }
    if (genie.preview) setDismissedPreviewId(genie.preview.id);
    setManualPreview(null);
    setCartError(result.reason);
  }

  function handlePlaced(order: Order) {
    if (genie.preview) setDismissedPreviewId(genie.preview.id);
    setManualPreview(null);
    setFeedback("");
    router.push(`/orders/${order.id}?placed=1`);
  }

  if (hydrated && !userEmail) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-md py-2xl md:px-2xl"
      >
        <div className="flex flex-col gap-md rounded-panel border border-outline bg-surface p-lg md:p-xl">
          <h1 className="font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
            What are you craving?
          </h1>
          <p className="max-w-prose text-body-md text-on-surface-variant">
            Log in to order with Genie. Your diet, allergen exclusions, budget and delivery address
            stay tied to your Twiggy account, so every cart, preview and order is checked for you.
          </p>
          <div className="flex flex-wrap gap-sm">
            <Link href="/login" className="btn btn-primary min-h-[48px] px-lg">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-secondary min-h-[48px] px-lg">
              Create account
            </Link>
          </div>
        </div>
      </main>
    );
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
                    <p className="whitespace-pre-line text-body-md text-on-surface">
                      {message.text}
                    </p>
                  </div>
                  {message.note && (
                    <p className="text-body-sm text-on-surface-variant">{message.note}</p>
                  )}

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
                              disabled={busy}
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

                  {message.dishes && message.dishes.length > 0 && (
                    <div className="flex flex-col border-t border-outline">
                      {message.dishes.map((chatDish, index) => (
                        <DishRow
                          key={`${message.id}-${chatDish.id}-${index}`}
                          dish={dishFromChat(chatDish)}
                          index={index}
                          disabled={busy}
                          onAdd={handleAdd}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ),
            )}

            {!searching && genie.requiresHighValueAck && (
              <div
                role="status"
                className="rounded-input border border-error bg-error-container p-md text-body-sm text-on-error-container"
              >
                High-value order: reply “yes” in chat to confirm the exact amount, then review the
                quote and tick the high-value checkbox before placing it.
              </div>
            )}

            {searching && (
              <div className="flex flex-col gap-md" aria-busy="true">
                <p className="text-body-sm text-on-surface-variant">
                  Genie is checking kitchens in {genie.locality || city} against your rules…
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
                disabled={busy}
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
                disabled={!canReview || reviewBusy}
                aria-describedby={reviewBlockReason ? "review-block-reason" : undefined}
                className="btn btn-primary min-h-[48px] w-full"
              >
                {reviewBusy ? "Preparing quote…" : "Review order"}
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
        canReview={canReview && !reviewBusy}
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
        onCancel={() => setPendingDish(null)}
      />

      <ConfirmationSheet
        open={confirmOpen && activePreview !== null}
        preview={activePreview}
        limit={profile.budget}
        onClose={closeConfirm}
        onRefresh={refreshConfirm}
        onPlaced={handlePlaced}
      />
    </>
  );
}
