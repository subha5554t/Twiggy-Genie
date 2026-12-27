import { DISH_MAP } from "./catalog";
import {
  HIGH_VALUE_THRESHOLD,
  STANDARD_DELIVERY_FEE,
  HIGH_VALUE_DELIVERY_FEE,
  MAX_QTY_PER_LINE,
  DIET_RANK,
  DIET_LABEL,
  ALLERGEN_LABEL,
  dietAllows,
  dietaryBlockReason,
  stricterDiet,
  allergenHits,
  dishIsSafe,
  getDeliveryFee,
  calculateTotals,
  clampQty,
} from "./rules";
import type {
  Allergen,
  CartItem,
  Diet,
  Dish,
  OrderItem,
  Profile,
  SafetyCheck,
  VegType,
} from "./types";

export const MAX_RENDERED_TIERS = 6;
export const MIN_BUDGET = 50;
export const MAX_BUDGET = 100_000;

export const ALLERGEN_PLURAL: Record<Allergen, string> = {
  peanut: "peanuts",
  tree_nut: "tree nuts",
  dairy: "dairy",
  gluten: "gluten",
  egg: "egg",
  soy: "soy",
  shellfish: "shellfish",
};

export function allergenLabels(allergens: readonly Allergen[]): string[] {
  return allergens.map((allergen) => ALLERGEN_LABEL[allergen]);
}

export function getTierCount(items: ReadonlyArray<Pick<CartItem, "qty">>): number {
  return items.reduce((sum, item) => sum + Math.max(0, Math.trunc(item.qty)), 0);
}

export function getRenderedTierCount(items: ReadonlyArray<Pick<CartItem, "qty">>): number {
  return Math.min(MAX_RENDERED_TIERS, getTierCount(items));
}

export interface CartSummary {
  lines: Array<{ item: CartItem; dish: Dish; lineTotal: number; blockedReason: string | null }>;
  count: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  etaMinutes: number;
  restaurantId: string | null;
  restaurantName: string | null;
  area: string | null;
  tierCount: number;
  renderedTierCount: number;
  hasBlockedItems: boolean;
  overCap: boolean;
  overCapBy: number;
}

export type DishLookup = (dishId: string) => Dish | undefined;

export function summarizeCart(
  items: readonly CartItem[],
  profile: Pick<Profile, "diet" | "allergens">,
  opts: { cap: number; queryDiet?: Diet | null; extraAllergens?: readonly Allergen[] },
  lookup: DishLookup = (dishId) => DISH_MAP[dishId],
): CartSummary {
  const avoid = new Set<Allergen>([...profile.allergens, ...(opts.extraAllergens ?? [])]);
  const lines = items.flatMap((item) => {
    const dish = lookup(item.dishId);
    if (!dish || item.qty <= 0) return [];
    const reasons: string[] = [];
    const dietReason = dietaryBlockReason(
      stricterDiet(profile.diet, opts.queryDiet ?? null),
      dish,
    );
    if (dietReason) reasons.push(dietReason);
    const hits = dish.allergens.filter((allergen) => avoid.has(allergen));
    if (hits.length > 0) {
      reasons.push(`Contains ${hits.map((a) => ALLERGEN_LABEL[a].toLowerCase()).join(", ")}`);
    }
    return [
      {
        item,
        dish,
        lineTotal: dish.price * item.qty,
        blockedReason: reasons.length > 0 ? reasons.join(" · ") : null,
      },
    ];
  });

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  const { deliveryFee, total } = calculateTotals(subtotal);
  const first = lines[0]?.dish ?? null;
  const count = getTierCount(lines.map((line) => line.item));
  const overCap = count > 0 && total > opts.cap;

  return {
    lines,
    count,
    subtotal,
    deliveryFee,
    total,
    etaMinutes: lines.reduce((max, line) => Math.max(max, line.dish.etaMinutes), 0),
    restaurantId: first?.restaurantId ?? null,
    restaurantName: first?.restaurantName ?? null,
    area: first?.area ?? null,
    tierCount: count,
    renderedTierCount: Math.min(MAX_RENDERED_TIERS, count),
    hasBlockedItems: lines.some((line) => line.blockedReason !== null),
    overCap,
    overCapBy: overCap ? total - opts.cap : 0,
  };
}

export function buildSafetyChecks(
  summary: CartSummary,
  opts: {
    profile: Pick<Profile, "diet" | "allergens">;
    queryDiet?: Diet | null;
    extraAllergens?: readonly Allergen[];
    cap: number;
  },
): SafetyCheck[] {
  const checks: SafetyCheck[] = [];
  const effectiveDiet = stricterDiet(opts.profile.diet, opts.queryDiet ?? null);

  const dietOk = summary.lines.every((line) => dietAllows(effectiveDiet, line.dish));
  checks.push({
    key: "diet",
    label: DIET_LABEL[effectiveDiet],
    ok: dietOk,
    tone: dietOk ? "ok" : "error",
  });

  const avoid = Array.from(
    new Set<Allergen>([...opts.profile.allergens, ...(opts.extraAllergens ?? [])]),
  ).sort();
  for (const allergen of avoid) {
    const ok = summary.lines.every((line) => !line.dish.allergens.includes(allergen));
    checks.push({
      key: `allergen-${allergen}`,
      label: `No ${ALLERGEN_LABEL[allergen].toLowerCase()}`,
      ok,
      tone: ok ? "ok" : "error",
    });
  }

  const within = summary.count === 0 ? true : !summary.overCap;
  checks.push({
    key: "budget",
    label: summary.overCap ? `₹${summary.overCapBy} over ₹${opts.cap}` : `Within ₹${opts.cap}`,
    ok: within,
    tone: within ? "ok" : "error",
  });

  return checks;
}

export function orderItemsAreSafe(
  items: readonly OrderItem[],
  profile: Pick<Profile, "diet" | "allergens">,
): { ok: boolean; reason: string | null } {
  const avoid = new Set(profile.allergens);
  for (const item of items) {
    if (!dietAllows(profile.diet, item)) {
      return { ok: false, reason: `${item.name} does not fit your ${DIET_LABEL[profile.diet]} preference.` };
    }
    const hit = item.allergens.find((allergen) => avoid.has(allergen));
    if (hit) {
      return {
        ok: false,
        reason: `${item.name} contains ${ALLERGEN_LABEL[hit].toLowerCase()}, which is on your allergen list.`,
      };
    }
  }
  return { ok: true, reason: null };
}

export function vegLabel(vegType: VegType): string {
  if (vegType === "veg") return "Vegetarian";
  if (vegType === "egg") return "Contains egg";
  return "Non-vegetarian";
}

/** "Extra spicy" stays as-is; other labels read as "High spice", "Mild spice". */
export function formatSpice(label: string): string {
  const trimmed = label.trim();
  return /spicy$/i.test(trimmed) ? trimmed : `${trimmed} spice`;
}

export function formatINR(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString("en-IN")}`;
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/* Re-export shared rules from ./rules so existing imports from @/lib/policy keep working. */
export {
  HIGH_VALUE_THRESHOLD,
  STANDARD_DELIVERY_FEE,
  HIGH_VALUE_DELIVERY_FEE,
  MAX_QTY_PER_LINE,
  DIET_RANK,
  DIET_LABEL,
  ALLERGEN_LABEL,
  dietAllows,
  dietaryBlockReason,
  stricterDiet,
  allergenHits,
  dishIsSafe,
  getDeliveryFee,
  calculateTotals,
  clampQty,
};
