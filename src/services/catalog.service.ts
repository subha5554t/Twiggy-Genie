/**
 * Catalog service: search restaurants and get a restaurant's menu.
 * Purely DB-backed; never returns restaurant descriptions (they may contain
 * prompt injections). Policy (diet and allergens) is enforced in code here so
 * search results and menu flags are safe for the authenticated user.
 */

import { and, eq, gte, ilike, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import {
  dietAllows,
  dietaryBlockReason,
  isRestaurantOpen,
  normaliseAllergens,
  stricterDiet,
} from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, Diet, VegType } from "@/lib/rules";

const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;
const DEFAULT_SPEED_KMH = 20;
const NOMINAL_PREP_MIN = 15;

export interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  priceBand: number;
  isOpen: boolean;
  openMinute: number;
  closeMinute: number;
  lat: number;
  lng: number;
  etaMinutes: number;
  openNow: boolean;
}

export interface DishCard {
  id: string;
  restaurantId: string;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  allowed: boolean;
  blockedReason: string | null;
}

export interface SearchOpts {
  userId: string;
  city: string;
  lat: number;
  lng: number;
  cuisine?: string;
  dish?: string;
  diet?: Diet | null;
  allergens: Allergen[];
  maxPrice?: number;
  minRating?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  openOnly?: boolean;
  orderBy?: "rating" | "eta" | "price";
  limit?: number;
}

interface UserPolicy {
  diet: Diet;
  allergens: Allergen[];
}

/** Load the user's diet and allergens. Missing profile fails closed (veg, no allergens). */
async function loadUserPolicy(
  db: ReturnType<typeof getDb>,
  userId: string,
): Promise<UserPolicy> {
  const [p] = await db
    .select({ diet: schema.profiles.diet, allergens: schema.profiles.allergens })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId))
    .limit(1);
  const diet = (p?.diet ?? "veg") as Diet;
  const { ok } = normaliseAllergens((p?.allergens ?? []).map((a) => String(a)));
  return { diet, allergens: ok };
}

/** Validate + normalise a list of allergen tokens; unknown tokens are rejected. */
function parseAllergens(input: readonly string[] | undefined): Allergen[] {
  if (!input || input.length === 0) return [];
  const { ok, unknown } = normaliseAllergens(input.map((a) => String(a)));
  if (unknown.length > 0) {
    throw new HttpError(400, `Unknown allergen(s): ${unknown.join(", ")}`);
  }
  return ok;
}

export async function searchRestaurants(opts: SearchOpts): Promise<{
  restaurants: RestaurantCard[];
  total: number;
}> {
  const db = getDb();
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  const queryAllergens = parseAllergens(opts.allergens);
  const profilePolicy = await loadUserPolicy(db, opts.userId);
  const effectiveDiet = stricterDiet(profilePolicy.diet, opts.diet ?? null);
  const avoid = new Set<Allergen>([...profilePolicy.allergens, ...queryAllergens]);

  const conds = [eq(schema.restaurants.city, opts.city)];
  if (opts.cuisine) conds.push(ilike(schema.restaurants.cuisine, `%${opts.cuisine}%`));
  if (opts.openOnly === true) conds.push(eq(schema.restaurants.isOpen, true));
  if (opts.minRating !== undefined && Number.isFinite(opts.minRating)) {
    conds.push(gte(schema.restaurants.rating, opts.minRating));
  }

  const rows = await db
    .select({
      id: schema.restaurants.id,
      name: schema.restaurants.name,
      city: schema.restaurants.city,
      cuisine: schema.restaurants.cuisine,
      rating: schema.restaurants.rating,
      priceBand: schema.restaurants.priceBand,
      isOpen: schema.restaurants.isOpen,
      openMinute: schema.restaurants.openMinute,
      closeMinute: schema.restaurants.closeMinute,
      lat: schema.restaurants.lat,
      lng: schema.restaurants.lng,
    })
    .from(schema.restaurants)
    .where(and(...conds));

  if (rows.length === 0) return { restaurants: [], total: 0 };

  // A restaurant qualifies when it has at least one dish that passes every
  // dish-level constraint (diet, allergens, dish keyword, max price, spice).
  const restaurantIds = rows.map((r) => r.id);
  const dishRows = await db
    .select({
      restaurantId: schema.dishes.restaurantId,
      name: schema.dishes.name,
      vegType: schema.dishes.vegType,
      jainFriendly: schema.dishes.jainFriendly,
      spiceLevel: schema.dishes.spiceLevel,
      allergens: schema.dishes.allergens,
      price: schema.dishes.price,
    })
    .from(schema.dishes)
    .where(inArray(schema.dishes.restaurantId, restaurantIds));

  const dishKeyword = opts.dish?.trim().toLowerCase();
  const qualifying = new Set<string>();
  for (const d of dishRows) {
    if (dishKeyword && !d.name.toLowerCase().includes(dishKeyword)) continue;
    if (
      !dietAllows(effectiveDiet, {
        vegType: d.vegType as VegType,
        jainFriendly: d.jainFriendly,
      })
    ) {
      continue;
    }
    if ((d.allergens ?? []).some((a) => avoid.has(a as Allergen))) continue;
    if (opts.maxPrice !== undefined && Number.isFinite(opts.maxPrice) && Number(d.price) > opts.maxPrice) continue;
    if (opts.minSpice !== undefined && Number.isFinite(opts.minSpice) && d.spiceLevel < opts.minSpice) continue;
    if (opts.maxSpice !== undefined && Number.isFinite(opts.maxSpice) && d.spiceLevel > opts.maxSpice) continue;
    qualifying.add(d.restaurantId);
  }

  const now = new Date();
  const cards: RestaurantCard[] = [];
  for (const r of rows) {
    if (!qualifying.has(r.id)) continue;
    const openNow = isRestaurantOpen(r, now);
    if (opts.openOnly && !openNow) continue;

    const distance = haversineKm(opts.lat, opts.lng, Number(r.lat), Number(r.lng));
    const travel = Math.ceil((distance / DEFAULT_SPEED_KMH) * 60);
    const eta = travel + NOMINAL_PREP_MIN;
    if (opts.maxEta !== undefined && Number.isFinite(opts.maxEta) && eta > opts.maxEta) continue;

    cards.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: Number(r.rating),
      priceBand: r.priceBand,
      isOpen: r.isOpen,
      openMinute: r.openMinute,
      closeMinute: r.closeMinute,
      lat: Number(r.lat),
      lng: Number(r.lng),
      etaMinutes: eta,
      openNow,
    });
  }

  cards.sort((a, b) => {
    if (opts.orderBy === "eta") {
      return a.etaMinutes - b.etaMinutes || b.rating - a.rating || a.id.localeCompare(b.id);
    }
    if (opts.orderBy === "price") {
      return a.priceBand - b.priceBand || b.rating - a.rating || a.id.localeCompare(b.id);
    }
    return b.rating - a.rating || a.etaMinutes - b.etaMinutes || a.id.localeCompare(b.id);
  });

  const total = cards.length;
  return { restaurants: cards.slice(0, limit), total };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export async function getMenu(opts: {
  userId: string;
  restaurantId: string;
  diet?: Diet | null;
  allergens: Allergen[];
}): Promise<{
  restaurant: {
    id: string;
    name: string;
    isOpen: boolean;
    openNow: boolean;
  };
  dishes: DishCard[];
}> {
  const db = getDb();
  const [restaurant] = await db
    .select({
      id: schema.restaurants.id,
      name: schema.restaurants.name,
      isOpen: schema.restaurants.isOpen,
      openMinute: schema.restaurants.openMinute,
      closeMinute: schema.restaurants.closeMinute,
    })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, opts.restaurantId))
    .limit(1);
  if (!restaurant) throw new HttpError(404, "Restaurant not found");

  const now = new Date();
  const openNow = isRestaurantOpen(restaurant, now);

  const dishes = await db
    .select({
      id: schema.dishes.id,
      restaurantId: schema.dishes.restaurantId,
      name: schema.dishes.name,
      vegType: schema.dishes.vegType,
      jainFriendly: schema.dishes.jainFriendly,
      spiceLevel: schema.dishes.spiceLevel,
      allergens: schema.dishes.allergens,
      price: schema.dishes.price,
      prepMinutes: schema.dishes.prepMinutes,
      rating: schema.dishes.rating,
    })
    .from(schema.dishes)
    .where(eq(schema.dishes.restaurantId, opts.restaurantId))
    .orderBy(schema.dishes.id);

  const profilePolicy = await loadUserPolicy(db, opts.userId);
  const extraAllergens = parseAllergens(opts.allergens);
  const effectiveDiet = stricterDiet(profilePolicy.diet, opts.diet ?? null);
  const avoid = new Set<Allergen>([...profilePolicy.allergens, ...extraAllergens]);

  const dishCards: DishCard[] = dishes.map((d) => {
    const typedDish = { vegType: d.vegType as VegType, jainFriendly: d.jainFriendly };
    const dietOk = dietAllows(effectiveDiet, typedDish);
    const hits = (d.allergens ?? []).filter((a) => avoid.has(a as Allergen));
    const allowed = dietOk && hits.length === 0;
    let blockedReason: string | null = null;
    if (!allowed) {
      const parts: string[] = [];
      if (!dietOk) {
        parts.push(
          dietaryBlockReason(effectiveDiet, typedDish) ?? "Not allowed by your diet",
        );
      }
      if (hits.length > 0) parts.push(`Contains ${hits.join(", ")}`);
      blockedReason = parts.join(" · ");
    }
    return {
      id: d.id,
      restaurantId: d.restaurantId,
      name: d.name,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      allergens: d.allergens,
      price: Number(d.price),
      prepMinutes: d.prepMinutes,
      rating: Number(d.rating),
      allowed,
      blockedReason,
    };
  });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      isOpen: restaurant.isOpen,
      openNow,
    },
    dishes: dishCards,
  };
}
