/**
 * Catalog service: search restaurants and get a restaurant's menu.
 * Purely DB-backed; never returns restaurant descriptions (they may contain
 * prompt injections). Filtering happens in SQL where possible, with ETA and
 * diet/allergen checks applied in memory over the fetched page.
 */

import { and, eq, ilike } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import {
  dietAllows,
  dietaryBlockReason,
  isRestaurantOpen,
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

interface SearchOpts {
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

export async function searchRestaurants(opts: SearchOpts): Promise<{
  restaurants: RestaurantCard[];
  total: number;
}> {
  const db = getDb();
  const limit = Math.min(Math.max(opts.limit ?? DEFAULT_LIMIT, 1), MAX_LIMIT);

  const conds = [eq(schema.restaurants.city, opts.city)];
  if (opts.cuisine) conds.push(ilike(schema.restaurants.cuisine, `%${opts.cuisine}%`));
  if (opts.openOnly === true) conds.push(eq(schema.restaurants.isOpen, true));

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
    .where(and(...conds))
    .limit(100);

  const now = new Date();

  const cards: RestaurantCard[] = [];
  for (const r of rows) {
    const openNow = isRestaurantOpen(r, now);
    if (opts.openOnly && !openNow) continue;

    const distance = haversineKm(opts.lat, opts.lng, Number(r.lat), Number(r.lng));
    const travel = Math.ceil((distance / DEFAULT_SPEED_KMH) * 60);
    const eta = travel + NOMINAL_PREP_MIN;
    if (opts.maxEta !== undefined && eta > opts.maxEta) continue;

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
    if (opts.orderBy === "eta") return a.etaMinutes - b.etaMinutes;
    if (opts.orderBy === "price") return a.priceBand - b.priceBand;
    return b.rating - a.rating;
  });

  const total = cards.length;
  return { restaurants: cards.slice(0, limit), total };
}

async function userDiet(db: ReturnType<typeof getDb>, userId: string): Promise<Diet> {
  const [p] = await db
    .select({ diet: schema.profiles.diet })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId))
    .limit(1);
  return (p?.diet ?? "veg") as Diet;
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

  const profileDiet = await userDiet(db, opts.userId);
  const effectiveDiet = stricterDiet(profileDiet, opts.diet ?? null);
  const avoid = new Set(opts.allergens);

  const dishCards: DishCard[] = dishes.map((d) => {
    const typedDish = { vegType: d.vegType as VegType, jainFriendly: d.jainFriendly };
    const dietOk = dietAllows(effectiveDiet, typedDish);
    const hits = allergenHits(avoid, d.allergens);
    const allowed = dietOk && hits.length === 0;
    let blockedReason: string | null = null;
    if (!allowed) {
      const parts: string[] = [];
      if (!dietOk)
        parts.push(
          dietaryBlockReason(effectiveDiet, typedDish) ?? "Not allowed by your diet",
        );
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

function allergenHits(avoid: Set<Allergen>, dishAllergens: string[]): Allergen[] {
  return dishAllergens.filter((a) => avoid.has(a as Allergen)) as Allergen[];
}
