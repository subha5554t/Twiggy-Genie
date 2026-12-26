"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useApp } from "@/components/providers/AppProvider";
import { cn } from "@/lib/cn";
import {
  ALLERGEN_OPTIONS,
  CITIES,
  DIET_OPTIONS,
  type Allergen,
  type City,
  type Diet,
  type Profile,
} from "@/lib/types";

const MIN_BUDGET = 50;
const MAX_BUDGET = 100_000;

interface FieldErrors {
  address?: string;
  budget?: string;
}

type ProfileDraft = Omit<Profile, "budget">;

export function ProfileView() {
  const { hydrated, userEmail, profile, saveProfile } = useApp();
  const [syncedProfile, setSyncedProfile] = useState(profile);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>({
    address: profile.address,
    city: profile.city,
    diet: profile.diet,
    allergens: profile.allergens,
  });
  const [budgetInput, setBudgetInput] = useState(String(profile.budget));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saved, setSaved] = useState(false);

  // Keep the form in sync when persisted data arrives after hydration or after a save.
  if (profile !== syncedProfile) {
    setSyncedProfile(profile);
    setDraft({
      address: profile.address,
      city: profile.city,
      diet: profile.diet,
      allergens: profile.allergens,
    });
    setBudgetInput(String(profile.budget));
  }

  function editDraft(patch: Partial<ProfileDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    setSaved(false);
  }

  function toggleAllergen(allergen: Allergen) {
    const next = draft.allergens.includes(allergen)
      ? draft.allergens.filter((item) => item !== allergen)
      : [...draft.allergens, allergen];
    const ordered = ALLERGEN_OPTIONS.map((option) => option.id).filter((id) => next.includes(id));
    editDraft({ allergens: ordered });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const nextErrors: FieldErrors = {};
    const address = draft.address.trim();
    if (!address) nextErrors.address = "Enter the address where your tiffin should arrive.";
    else if (address.length > 200) nextErrors.address = "Keep the address under 200 characters.";

    const parsedBudget = Number(budgetInput);
    if (!budgetInput.trim() || !Number.isFinite(parsedBudget)) {
      nextErrors.budget = "Enter a meal budget in rupees.";
    } else if (parsedBudget < MIN_BUDGET) {
      nextErrors.budget = `The budget must be at least ₹${MIN_BUDGET}.`;
    } else if (parsedBudget > MAX_BUDGET) {
      nextErrors.budget = `The budget cannot be more than ₹${MAX_BUDGET.toLocaleString("en-IN")}.`;
    }

    setErrors(nextErrors);
    if (nextErrors.address || nextErrors.budget) {
      setSaved(false);
      return;
    }

    setSaving(true);
    setSaved(false);
    setSaveError(null);
    const result = await saveProfile({
      address,
      city: draft.city,
      diet: draft.diet,
      allergens: draft.allergens,
      budget: Math.round(parsedBudget),
    });
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.reason ?? "Your preferences could not be saved. Please try again.");
      return;
    }
    setBudgetInput(String(Math.round(parsedBudget)));
    setSaved(true);
  }

  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto w-full max-w-3xl flex-1 px-md py-2xl md:px-2xl"
    >
      <h1 className="mb-sm font-headline text-headline-lg-mobile text-on-surface md:text-headline-lg">
        Diet, allergies, and address
      </h1>
      <p className="mb-2xl text-body-md text-on-surface-variant">
        Genie checks these rules on every single dish before adding it to your tiffin.
      </p>

      {hydrated && !userEmail && (
        <div className="mb-xl flex flex-col gap-sm rounded-panel border border-outline bg-surface p-lg sm:flex-row sm:items-center sm:justify-between">
          <p className="text-body-md text-on-surface">
            Log in or create an account to save these preferences to your Twiggy profile.
          </p>
          <div className="flex shrink-0 flex-wrap gap-sm">
            <Link href="/login" className="btn btn-primary min-h-[44px] px-lg">
              Log in
            </Link>
            <Link href="/signup" className="btn btn-secondary min-h-[44px] px-lg">
              Sign up
            </Link>
          </div>
        </div>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-2xl">
        <section className="flex flex-col gap-md border-b border-outline pb-xl">
          <h2 className="font-headline text-headline-md text-on-surface">Where we deliver</h2>
          <div className="grid grid-cols-1 gap-md md:grid-cols-3">
            <label className="flex flex-col gap-xs md:col-span-2">
              <span className="text-label-lg text-on-surface">Delivery address</span>
              <input
                type="text"
                name="address"
                autoComplete="street-address"
                value={draft.address}
                onChange={(event) => {
                  editDraft({ address: event.target.value });
                  if (errors.address) setErrors((current) => ({ ...current, address: undefined }));
                }}
                aria-invalid={errors.address ? "true" : undefined}
                aria-describedby={errors.address ? "profile-address-error" : undefined}
                className={cn("field", errors.address && "field-error")}
              />
              {errors.address && (
                <span id="profile-address-error" role="alert" className="text-body-sm text-error">
                  {errors.address}
                </span>
              )}
            </label>
            <label className="flex flex-col gap-xs">
              <span className="text-label-lg text-on-surface">City</span>
              <select
                name="city"
                value={draft.city}
                onChange={(event) => editDraft({ city: event.target.value as City })}
                className="field appearance-none"
              >
                {CITIES.map((city) => (
                  <option key={city} value={city}>
                    {city}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </section>

        <section className="flex flex-col gap-md border-b border-outline pb-xl">
          <h2 className="font-headline text-headline-md text-on-surface">Dietary preference</h2>
          <div className="grid grid-cols-1 gap-md sm:grid-cols-2">
            {DIET_OPTIONS.map((option) => {
              const selected = draft.diet === option.id;
              return (
                <label
                  key={option.id}
                  className={cn(
                    "flex min-h-[64px] cursor-pointer items-center justify-between gap-md rounded-input p-md transition-colors duration-state-change has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary/40 has-[:focus-visible]:ring-offset-2",
                    selected
                      ? "border-2 border-primary bg-primary-container"
                      : "border border-outline bg-surface hover:bg-surface-steel",
                  )}
                >
                  <span className="flex flex-col">
                    <span className="text-label-lg text-on-surface">{option.label}</span>
                    <span className="text-body-sm text-on-surface-variant">
                      {option.description}
                    </span>
                  </span>
                  <input
                    type="radio"
                    name="diet"
                    value={option.id}
                    checked={selected}
                    onChange={() => editDraft({ diet: option.id as Diet })}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />
                </label>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-md border-b border-outline pb-xl">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Allergens to block</h2>
            <p className="mt-xs text-body-sm text-on-surface-variant">
              Selected ingredients are strictly excluded from all recommendations.
            </p>
          </div>
          <div className="flex flex-wrap gap-sm" role="group" aria-label="Allergens to block">
            {ALLERGEN_OPTIONS.map((option) => {
              const pressed = draft.allergens.includes(option.id);
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={pressed}
                  onClick={() => toggleAllergen(option.id)}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-xs rounded-input border px-md text-label-sm transition-colors duration-state-change active:scale-[0.98]",
                    pressed
                      ? "border-error bg-error-container text-error"
                      : "border-outline bg-surface-steel text-on-surface-steel hover:bg-outline",
                  )}
                >
                  {pressed && <Check aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />}
                  <span>{option.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-md">
          <label className="flex max-w-xs flex-col gap-xs">
            <span className="font-headline text-headline-md text-on-surface">
              Default meal budget (₹)
            </span>
            <span className="text-body-sm text-on-surface-variant">
              Orders above this amount ask for an extra check.
            </span>
            <input
              type="number"
              name="budget"
              inputMode="numeric"
              min={MIN_BUDGET}
              max={MAX_BUDGET}
              step={10}
              value={budgetInput}
              onChange={(event) => {
                setBudgetInput(event.target.value);
                setSaved(false);
                if (errors.budget) setErrors((current) => ({ ...current, budget: undefined }));
              }}
              aria-invalid={errors.budget ? "true" : undefined}
              aria-describedby={errors.budget ? "profile-budget-error" : undefined}
              className={cn(
                "field mt-xs tabular-nums",
                errors.budget && "field-error",
              )}
            />
            {errors.budget && (
              <span id="profile-budget-error" role="alert" className="text-body-sm text-error">
                {errors.budget}
              </span>
            )}
          </label>
        </section>

        <div className="flex flex-col gap-sm">
          <div>
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary min-h-[48px] px-xl"
            >
              {saving ? "Saving…" : "Save preferences"}
            </button>
          </div>
          {saveError && (
            <p role="alert" className="text-body-sm text-error">
              {saveError}
            </p>
          )}
          <div aria-live="polite">
            <AnimatePresence>
              {saved && (
                <motion.p
                  role="status"
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.2 }}
                  className="inline-flex items-center gap-xs text-body-sm text-primary"
                >
                  <Check aria-hidden="true" strokeWidth={1.5} className="h-4 w-4" />
                  Preferences saved. Genie will apply these rules to every dish.
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>
      </form>
    </main>
  );
}
