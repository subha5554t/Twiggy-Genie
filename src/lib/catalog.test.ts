import { describe, expect, it } from "vitest";
import {
  CITY_DISHES,
  DEFAULT_PROFILE,
  DISHES,
  DISH_MAP,
  SEED_QUERY,
  SEED_RESULTS,
  createSeedOrders,
  makeOrderItem,
} from "./catalog";
import { deriveOrderStatus } from "./orders";
import { dishIsSafe } from "./policy";
import { CITIES } from "./types";

describe("demo catalogue", () => {
  it("has unique ids and a complete DISH_MAP", () => {
    const ids = DISHES.map((dish) => dish.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(DISH_MAP).sort()).toEqual([...ids].sort());
    for (const dish of DISHES) expect(DISH_MAP[dish.id]).toBe(dish);
  });

  it("gives every dish valid prices, ETAs, spice levels and veg types", () => {
    for (const dish of DISHES) {
      expect(dish.price).toBeGreaterThan(0);
      expect(dish.etaMinutes).toBeGreaterThan(0);
      expect(dish.spice).toBeGreaterThanOrEqual(0);
      expect(dish.spice).toBeLessThanOrEqual(5);
      expect(["veg", "egg", "nonveg"]).toContain(dish.vegType);
      expect(dish.name.trim().length).toBeGreaterThan(0);
      expect(dish.restaurantName.trim().length).toBeGreaterThan(0);
      expect(dish.spiceLabel.trim().length).toBeGreaterThan(0);
    }
  });

  it("keeps dish images under public/images and unique per file", () => {
    for (const dish of DISHES) {
      if (dish.image) expect(dish.image).toMatch(/^\/images\/[a-z0-9-]+\.webp$/);
    }
  });

  it("ships the mock restaurant that satisfies the Stitch seed filters", () => {
    for (const id of SEED_RESULTS) {
      const dish = DISH_MAP[id];
      expect(dish).toBeDefined();
      expect(dish.price).toBeLessThanOrEqual(275);
      expect(dish.etaMinutes).toBeLessThanOrEqual(30);
      expect(dish.spice).toBeGreaterThanOrEqual(3);
      expect(dishIsSafe(dish, { profile: DEFAULT_PROFILE, queryDiet: "veg", extraAllergens: ["peanut"] })).toBe(
        true,
      );
    }
    expect(SEED_QUERY).toContain("₹300");
  });

  it("includes a group tiffin fixture that clears the ₹2,000 high-value threshold", () => {
    const biryani = DISH_MAP["demo-biryani"];
    const salan = DISH_MAP["demo-salan"];
    expect(biryani.price * 6 + salan.price * 6).toBe(2400);
    expect(biryani.restaurantId).toBe(salan.restaurantId);
  });

  it("maps one city card per supported city", () => {
    expect(CITY_DISHES).toHaveLength(6);
    expect(new Set(CITY_DISHES.map((dish) => dish.city))).toEqual(new Set(CITIES));
    expect(new Set(CITY_DISHES.map((dish) => dish.id)).size).toBe(CITY_DISHES.length);
    for (const dish of CITY_DISHES) {
      expect(dish.image).toMatch(/^\/images\/[a-z0-9-]+\.webp$/);
      expect(dish.alt.length).toBeGreaterThan(8);
    }
  });
});

describe("makeOrderItem", () => {
  it("snapshots the dish fields and copies the allergen list", () => {
    const dish = DISH_MAP["demo-paneer-roll"];
    const item = makeOrderItem(dish, 2);
    expect(item).toEqual({
      dishId: dish.id,
      name: dish.name,
      qty: 2,
      unitPrice: dish.price,
      vegType: dish.vegType,
      allergens: dish.allergens,
      jainFriendly: dish.jainFriendly,
      image: dish.image,
    });
    expect(item.allergens).not.toBe(dish.allergens);
    item.allergens.push("soy");
    expect(dish.allergens).not.toContain("soy");
  });
});

describe("createSeedOrders", () => {
  const now = new Date("2026-12-26T12:00:00+05:30").getTime();
  const orders = createSeedOrders(now);

  it("creates five distinct orders with expected totals", () => {
    expect(orders.map((order) => [order.id, order.total])).toEqual([
      ["TG-4821", 275],
      ["TG-4790", 275],
      ["TG-4751", 290],
      ["TG-4702", 235],
      ["TG-4655", 390],
    ]);
    expect(new Set(orders.map((order) => order.id)).size).toBe(orders.length);
  });

  it("keeps the live seed order in PREPARING", () => {
    const live = orders[0];
    expect(live.placedAt).toBe(now - 130_000);
    expect(deriveOrderStatus(live, now)).toBe("PREPARING");
  });

  it("computes every order from its items and delivery fee", () => {
    for (const order of orders) {
      const subtotal = order.items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
      expect(order.subtotal).toBe(subtotal);
      expect(order.deliveryFee).toBe(order.subtotal >= 2000 ? 50 : 25);
      expect(order.total).toBe(order.subtotal + order.deliveryFee);
      expect(order.expectedAt).toBe(order.placedAt + order.etaMinutes * 60_000);
      expect(order.address).toBe(DEFAULT_PROFILE.address);
    }
  });

  it("uses dishes from a single restaurant per order", () => {
    for (const order of orders) {
      const restaurantIds = new Set(
        order.items.map((item) => DISH_MAP[item.dishId]?.restaurantId),
      );
      expect(restaurantIds.size).toBe(1);
      expect(order.restaurantId).toBe(DISH_MAP[order.items[0].dishId].restaurantId);
    }
  });

  it("orders are safe for the default profile", () => {
    for (const order of orders) {
      for (const item of order.items) {
        const dish = DISH_MAP[item.dishId];
        expect(dishIsSafe(dish, { profile: DEFAULT_PROFILE })).toBe(true);
      }
    }
  });
});
