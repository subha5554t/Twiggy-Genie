import { describe, expect, it } from "vitest";
import { DISH_MAP, makeOrderItem } from "./catalog";
import {
  ALLERGEN_LABEL,
  HIGH_VALUE_THRESHOLD,
  MAX_RENDERED_TIERS,
  allergenHits,
  allergenLabels,
  buildSafetyChecks,
  calculateTotals,
  clampQty,
  dietAllows,
  dietaryBlockReason,
  dishIsSafe,
  formatCountdown,
  formatINR,
  formatSpice,
  getDeliveryFee,
  getRenderedTierCount,
  getTierCount,
  orderItemsAreSafe,
  stricterDiet,
  summarizeCart,
  vegLabel,
} from "./policy";
import type { Allergen, CartItem, Diet, OrderItem, VegType } from "./types";

const dietValues: Diet[] = ["nonveg", "eggetarian", "veg", "jain"];
const vegTypes: VegType[] = ["veg", "egg", "nonveg"];
const jainValues = [true, false];

describe("dietAllows", () => {
  // Explicit truth table: every diet x veg/egg/nonveg x Jain-friendly true/false.
  const table: Record<Diet, Record<VegType, [boolean, boolean]>> = {
    // [jainFriendly false, jainFriendly true]
    nonveg: { veg: [true, true], egg: [true, true], nonveg: [true, true] },
    eggetarian: { veg: [true, true], egg: [true, true], nonveg: [false, false] },
    veg: { veg: [true, true], egg: [false, false], nonveg: [false, false] },
    jain: { veg: [false, true], egg: [false, false], nonveg: [false, false] },
  };

  for (const diet of dietValues) {
    for (const vegType of vegTypes) {
      for (const jainFriendly of jainValues) {
        const expected = table[diet][vegType][jainFriendly ? 1 : 0];
        it(`${diet} ${vegType} jainFriendly=${jainFriendly} -> ${expected}`, () => {
          expect(dietAllows(diet, { vegType, jainFriendly })).toBe(expected);
        });
      }
    }
  }

  it("covers all 24 combinations", () => {
    const combos = dietValues.flatMap((diet) =>
      vegTypes.flatMap((vegType) => jainValues.map((jainFriendly) => ({ diet, vegType, jainFriendly }))),
    );
    expect(combos).toHaveLength(24);
  });
});

describe("dietaryBlockReason", () => {
  it("returns null when the dish is allowed", () => {
    expect(dietaryBlockReason("veg", { vegType: "veg", jainFriendly: false })).toBeNull();
    expect(dietaryBlockReason("nonveg", { vegType: "nonveg", jainFriendly: false })).toBeNull();
    expect(dietaryBlockReason("jain", { vegType: "veg", jainFriendly: true })).toBeNull();
  });

  it("explains Jain, vegetarian and eggetarian conflicts", () => {
    expect(dietaryBlockReason("jain", { vegType: "veg", jainFriendly: false })).toBe(
      "Not Jain-friendly",
    );
    expect(dietaryBlockReason("veg", { vegType: "egg", jainFriendly: true })).toBe("Contains egg");
    expect(dietaryBlockReason("veg", { vegType: "nonveg", jainFriendly: false })).toBe(
      "Not vegetarian",
    );
    expect(dietaryBlockReason("eggetarian", { vegType: "nonveg", jainFriendly: false })).toBe(
      "Not vegetarian or eggetarian",
    );
  });
});

describe("stricterDiet", () => {
  it("keeps the stricter of the profile and query diets", () => {
    expect(stricterDiet("nonveg", "veg")).toBe("veg");
    expect(stricterDiet("veg", "jain")).toBe("jain");
    expect(stricterDiet("eggetarian", "veg")).toBe("veg");
    expect(stricterDiet("jain", "nonveg")).toBe("jain");
    expect(stricterDiet("veg", null)).toBe("veg");
    expect(stricterDiet("nonveg", "nonveg")).toBe("nonveg");
  });
});

describe("allergen helpers", () => {
  it("maps allergen ids to labels", () => {
    const all = Object.keys(ALLERGEN_LABEL) as Allergen[];
    expect(allergenLabels(all)).toEqual(all.map((allergen) => ALLERGEN_LABEL[allergen]));
  });

  it("finds the overlapping allergens on a dish", () => {
    expect(allergenHits(["dairy", "peanut", "soy"], { allergens: ["soy", "dairy"] })).toEqual([
      "dairy",
      "soy",
    ]);
    expect(allergenHits(["peanut"], { allergens: [] })).toEqual([]);
  });
});

describe("dishIsSafe", () => {
  const dosa = DISH_MAP["demo-dosa"];
  const roll = DISH_MAP["demo-paneer-roll"];
  const khichdi = DISH_MAP["demo-dal-khichdi"];

  it("blocks dishes that conflict with the profile diet", () => {
    expect(dishIsSafe(roll, { profile: { diet: "jain", allergens: [] } })).toBe(false);
    expect(dishIsSafe(khichdi, { profile: { diet: "jain", allergens: [] } })).toBe(true);
  });

  it("blocks dishes that conflict with profile or extra allergens", () => {
    expect(dishIsSafe(roll, { profile: { diet: "veg", allergens: ["dairy"] } })).toBe(false);
    expect(dishIsSafe(roll, { profile: { diet: "veg", allergens: [] }, extraAllergens: ["gluten"] })).toBe(
      false,
    );
    expect(dishIsSafe(dosa, { profile: { diet: "veg", allergens: ["peanut"] }, extraAllergens: ["soy"] })).toBe(
      true,
    );
  });

  it("applies a stricter dietary query on top of the profile", () => {
    expect(dishIsSafe(roll, { profile: { diet: "nonveg", allergens: [] }, queryDiet: "veg" })).toBe(true);
    expect(dishIsSafe(roll, { profile: { diet: "nonveg", allergens: [] }, queryDiet: "jain" })).toBe(false);
  });
});

describe("totals, quantities and tiers", () => {
  it("applies the standard and high-value delivery fee thresholds", () => {
    expect(HIGH_VALUE_THRESHOLD).toBe(2000);
    expect(getDeliveryFee(0)).toBe(0);
    expect(getDeliveryFee(-10)).toBe(0);
    expect(getDeliveryFee(100)).toBe(25);
    expect(getDeliveryFee(1999)).toBe(25);
    expect(getDeliveryFee(2000)).toBe(50);
    expect(getDeliveryFee(2500)).toBe(50);
  });

  it("calculates delivery fee and total together", () => {
    expect(calculateTotals(250)).toEqual({ deliveryFee: 25, total: 275 });
    expect(calculateTotals(2400)).toEqual({ deliveryFee: 50, total: 2450 });
    expect(calculateTotals(0)).toEqual({ deliveryFee: 0, total: 0 });
  });

  it("clamps quantities to whole numbers between 0 and 20", () => {
    expect(clampQty(0)).toBe(0);
    expect(clampQty(-1)).toBe(0);
    expect(clampQty(1.5)).toBe(1);
    expect(clampQty(9999)).toBe(20);
    expect(clampQty(Number.NaN)).toBe(0);
    expect(clampQty(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampQty(7)).toBe(7);
  });

  it("counts tiers as the sum of quantities and caps rendered tiers at six", () => {
    expect(getTierCount([])).toBe(0);
    expect(getTierCount([{ qty: 1 }, { qty: 2 }])).toBe(3);
    expect(getTierCount([{ qty: 2 }, { qty: 6 }])).toBe(8);
    expect(MAX_RENDERED_TIERS).toBe(6);
    expect(getRenderedTierCount([])).toBe(0);
    expect(getRenderedTierCount([{ qty: 2 }])).toBe(2);
    expect(getRenderedTierCount([{ qty: 6 }])).toBe(6);
    expect(getRenderedTierCount([{ qty: 9 }])).toBe(6);
  });
});

describe("summarizeCart", () => {
  const vegNoAllergens = { diet: "veg" as Diet, allergens: [] as Allergen[] };
  const defaultCart: CartItem[] = [
    { dishId: "demo-dosa", qty: 1 },
    { dishId: "demo-coffee", qty: 1 },
  ];

  it("handles an empty cart", () => {
    const summary = summarizeCart([], vegNoAllergens, { cap: 300 });
    expect(summary.count).toBe(0);
    expect(summary.subtotal).toBe(0);
    expect(summary.deliveryFee).toBe(0);
    expect(summary.total).toBe(0);
    expect(summary.lines).toEqual([]);
    expect(summary.restaurantId).toBeNull();
    expect(summary.restaurantName).toBeNull();
    expect(summary.area).toBeNull();
    expect(summary.etaMinutes).toBe(0);
    expect(summary.tierCount).toBe(0);
    expect(summary.renderedTierCount).toBe(0);
    expect(summary.hasBlockedItems).toBe(false);
    expect(summary.overCap).toBe(false);
    expect(summary.overCapBy).toBe(0);
  });

  it("prices the default dosa + coffee tiffin at ₹275", () => {
    const summary = summarizeCart(defaultCart, vegNoAllergens, { cap: 300 });
    expect(summary.subtotal).toBe(250);
    expect(summary.deliveryFee).toBe(25);
    expect(summary.total).toBe(275);
    expect(summary.count).toBe(2);
    expect(summary.tierCount).toBe(2);
    expect(summary.renderedTierCount).toBe(2);
    expect(summary.etaMinutes).toBe(22);
    expect(summary.restaurantId).toBe("filter-room");
    expect(summary.restaurantName).toBe("The Filter Room");
    expect(summary.area).toBe("Indiranagar");
    expect(summary.lines.map((line) => [line.dish.id, line.lineTotal, line.blockedReason])).toEqual([
      ["demo-dosa", 185, null],
      ["demo-coffee", 65, null],
    ]);
    expect(summary.hasBlockedItems).toBe(false);
    expect(summary.overCap).toBe(false);
  });

  it("drops unknown dishes and non-positive quantities", () => {
    const summary = summarizeCart(
      [
        { dishId: "missing-dish", qty: 1 },
        { dishId: "demo-dosa", qty: 0 },
        { dishId: "demo-dosa", qty: -2 },
      ],
      vegNoAllergens,
      { cap: 300 },
    );
    expect(summary.count).toBe(0);
    expect(summary.total).toBe(0);
  });

  it("marks items that break the diet or an allergen with a reason", () => {
    const summary = summarizeCart(defaultCart, { diet: "veg", allergens: ["dairy"] }, { cap: 500 });
    expect(summary.hasBlockedItems).toBe(true);
    const coffeeLine = summary.lines.find((line) => line.dish.id === "demo-coffee");
    expect(coffeeLine?.blockedReason).toBe("Contains dairy");
    const dosaLine = summary.lines.find((line) => line.dish.id === "demo-dosa");
    expect(dosaLine?.blockedReason).toBeNull();

    const jain = summarizeCart(defaultCart, { diet: "jain", allergens: [] }, { cap: 500 });
    expect(jain.lines[0].blockedReason).toBe("Not Jain-friendly");
    expect(jain.lines[1].blockedReason).toBeNull();
  });

  it("combines diet and allergen reasons and respects query diet and extra allergens", () => {
    const rollCart: CartItem[] = [{ dishId: "demo-paneer-roll", qty: 1 }];
    const summary = summarizeCart(rollCart, { diet: "jain", allergens: ["dairy"] }, { cap: 500 });
    expect(summary.lines[0].blockedReason).toBe("Not Jain-friendly · Contains dairy");

    const queryBlocked = summarizeCart(
      [{ dishId: "demo-dosa", qty: 1 }],
      { diet: "nonveg", allergens: [] },
      { cap: 400, queryDiet: "jain", extraAllergens: ["gluten"] },
    );
    expect(queryBlocked.lines[0].blockedReason).toBe("Not Jain-friendly");
  });

  it("tracks budget overage against the cap", () => {
    const under = summarizeCart(defaultCart, vegNoAllergens, { cap: 275 });
    expect(under.overCap).toBe(false);
    expect(under.overCapBy).toBe(0);

    const over = summarizeCart(defaultCart, vegNoAllergens, { cap: 200 });
    expect(over.overCap).toBe(true);
    expect(over.overCapBy).toBe(75);
  });

  it("applies the high-value delivery fee and caps rendered tiers for a group tiffin", () => {
    const summary = summarizeCart(
      [
        { dishId: "demo-biryani", qty: 6 },
        { dishId: "demo-salan", qty: 6 },
      ],
      vegNoAllergens,
      { cap: 5000 },
    );
    expect(summary.subtotal).toBe(2400);
    expect(summary.deliveryFee).toBe(50);
    expect(summary.total).toBe(2450);
    expect(summary.count).toBe(12);
    expect(summary.tierCount).toBe(12);
    expect(summary.renderedTierCount).toBe(6);
    expect(summary.etaMinutes).toBe(34);
    expect(summary.overCap).toBe(false);
  });
});

describe("buildSafetyChecks", () => {
  const defaultCart: CartItem[] = [
    { dishId: "demo-dosa", qty: 1 },
    { dishId: "demo-coffee", qty: 1 },
  ];

  it("shows diet, allergen and budget pills that all pass for a safe cart", () => {
    const profile = { diet: "veg" as Diet, allergens: ["peanut" as Allergen] };
    const summary = summarizeCart(defaultCart, profile, { cap: 350 });
    const checks = buildSafetyChecks(summary, { profile, cap: 350 });
    expect(checks).toEqual([
      { key: "diet", label: "Vegetarian", ok: true, tone: "ok" },
      { key: "allergen-peanut", label: "No peanut", ok: true, tone: "ok" },
      { key: "budget", label: "Within ₹350", ok: true, tone: "ok" },
    ]);
  });

  it("keeps the diet pill green when only an allergen fails", () => {
    const profile = { diet: "veg" as Diet, allergens: ["dairy" as Allergen] };
    const summary = summarizeCart(defaultCart, profile, { cap: 200 });
    const checks = buildSafetyChecks(summary, { profile, cap: 200 });
    const byKey = Object.fromEntries(checks.map((check) => [check.key, check]));
    expect(byKey.diet).toEqual({ key: "diet", label: "Vegetarian", ok: true, tone: "ok" });
    expect(byKey["allergen-dairy"]).toEqual({
      key: "allergen-dairy",
      label: "No dairy",
      ok: false,
      tone: "error",
    });
    expect(byKey.budget).toEqual({
      key: "budget",
      label: "₹75 over ₹200",
      ok: false,
      tone: "error",
    });
  });

  it("uses the stricter query diet and extra allergens for the pills", () => {
    const profile = { diet: "nonveg" as Diet, allergens: [] as Allergen[] };
    const summary = summarizeCart(
      [{ dishId: "demo-dosa", qty: 1 }],
      profile,
      { cap: 400, queryDiet: "jain", extraAllergens: ["soy"] },
    );
    const checks = buildSafetyChecks(summary, {
      profile,
      cap: 400,
      queryDiet: "jain",
      extraAllergens: ["soy"],
    });
    expect(checks.map((check) => [check.key, check.label, check.ok])).toEqual([
      ["diet", "Jain", false],
      ["allergen-soy", "No soy", true],
      ["budget", "Within ₹400", true],
    ]);
  });

  it("treats an empty tiffin as within budget", () => {
    const profile = { diet: "veg" as Diet, allergens: ["dairy" as Allergen] };
    const summary = summarizeCart([], profile, { cap: 100 });
    const checks = buildSafetyChecks(summary, { profile, cap: 100 });
    expect(checks.map((check) => [check.key, check.label, check.ok])).toEqual([
      ["diet", "Vegetarian", true],
      ["allergen-dairy", "No dairy", true],
      ["budget", "Within ₹100", true],
    ]);
  });
});

describe("orderItemsAreSafe", () => {
  const item = (overrides: Partial<OrderItem>): OrderItem => ({
    dishId: "x",
    name: "Test dish",
    qty: 1,
    unitPrice: 100,
    vegType: "veg",
    allergens: [],
    jainFriendly: true,
    ...overrides,
  });

  it("accepts an order that fits the current profile", () => {
    const items = [makeOrderItem(DISH_MAP["demo-dosa"], 1)];
    expect(orderItemsAreSafe(items, { diet: "veg", allergens: ["peanut"] })).toEqual({
      ok: true,
      reason: null,
    });
  });

  it("rejects a dish that breaks the diet", () => {
    const items = [item({ name: "Chicken curry", vegType: "nonveg", jainFriendly: false })];
    expect(orderItemsAreSafe(items, { diet: "veg", allergens: [] })).toEqual({
      ok: false,
      reason: "Chicken curry does not fit your Vegetarian preference.",
    });
  });

  it("rejects a dish carrying an allergen on the profile", () => {
    const items = [item({ name: "Paneer roll", allergens: ["dairy", "gluten"] })];
    expect(orderItemsAreSafe(items, { diet: "veg", allergens: ["gluten"] })).toEqual({
      ok: false,
      reason: "Paneer roll contains gluten, which is on your allergen list.",
    });
  });

  it("rejects Jain conflicts on previously ordered items", () => {
    const items = [item({ name: "Garlic naan", jainFriendly: false })];
    const result = orderItemsAreSafe(items, { diet: "jain", allergens: [] });
    expect(result.ok).toBe(false);
    expect(result.reason).toContain("Garlic naan");
  });
});

describe("labels and formatting", () => {
  it("labels veg types", () => {
    expect(vegLabel("veg")).toBe("Vegetarian");
    expect(vegLabel("egg")).toBe("Contains egg");
    expect(vegLabel("nonveg")).toBe("Non-vegetarian");
  });

  it("formats rupees with the Indian grouping system", () => {
    expect(formatINR(0)).toBe("₹0");
    expect(formatINR(275)).toBe("₹275");
    expect(formatINR(2450)).toBe("₹2,450");
    expect(formatINR(100000)).toBe("₹1,00,000");
    expect(formatINR(274.6)).toBe("₹275");
    expect(formatINR(-50)).toBe("₹0");
  });

  it("formats spice labels without doubling the word spicy", () => {
    expect(formatSpice("Medium-high")).toBe("Medium-high spice");
    expect(formatSpice("High")).toBe("High spice");
    expect(formatSpice("Medium")).toBe("Medium spice");
    expect(formatSpice("Mild")).toBe("Mild spice");
    expect(formatSpice("Extra spicy")).toBe("Extra spicy");
    expect(formatSpice("  Fiery Spicy ")).toBe("Fiery Spicy");
  });

  it("formats the confirmation countdown as m:ss, rounding up partial seconds", () => {
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-500)).toBe("0:00");
    expect(formatCountdown(1)).toBe("0:01");
    expect(formatCountdown(1000)).toBe("0:01");
    expect(formatCountdown(60_000)).toBe("1:00");
    expect(formatCountdown(582_000)).toBe("9:42");
    expect(formatCountdown(599_500)).toBe("10:00");
    expect(formatCountdown(599_001)).toBe("10:00");
  });
});
