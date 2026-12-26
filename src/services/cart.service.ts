/**
 * Cart service. One restaurant per cart; qty clamped to 1..MAX_QTY_PER_LINE;
 * version bumps on every mutation so preview/place can detect stale carts.
 */

import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { HttpError } from "@/lib/http-error";
import {
  clampQty,
  dietAllows,
  dietaryBlockReason,
  isRestaurantOpen,
  normaliseAllergens,
} from "@/lib/rules";
import type { Allergen, Diet, VegType } from "@/lib/rules";

export interface CartLine {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  restaurantId: string;
  /** Dish metadata so clients can render safety checks without another round-trip. */
  vegType: string;
  jainFriendly: boolean;
  allergens: string[];
  prepMinutes: number;
  spiceLevel: number;
  rating: number;
  restaurantName: string;
  city: string;
}

export interface CartView {
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  version: number;
  items: CartLine[];
  subtotal: number;
  itemCount: number;
}

async function requireRestaurant(
  db: ReturnType<typeof getDb>,
  restaurantId: string,
) {
  const [r] = await db
    .select({
      id: schema.restaurants.id,
      name: schema.restaurants.name,
      isOpen: schema.restaurants.isOpen,
      openMinute: schema.restaurants.openMinute,
      closeMinute: schema.restaurants.closeMinute,
    })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, restaurantId))
    .limit(1);
  if (!r) throw new HttpError(404, "Restaurant not found");
  return r;
}

async function requireProfilePolicy(db: ReturnType<typeof getDb>, userId: string) {
  const [p] = await db
    .select({ diet: schema.profiles.diet, allergens: schema.profiles.allergens })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, userId))
    .limit(1);
  if (!p) throw new HttpError(404, "Profile not found");
  const { ok } = normaliseAllergens((p.allergens ?? []).map((a) => String(a)));
  return { diet: p.diet as Diet, avoid: new Set<Allergen>(ok) };
}

/** View the current cart (empty if none). */
export async function viewCart(userId: string): Promise<CartView> {
  const db = getDb();
  const [cart] = await db
    .select({
      restaurantId: schema.carts.restaurantId,
      version: schema.carts.version,
    })
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);
  if (!cart) {
    return { userId, restaurantId: null, restaurantName: null, version: 0, items: [], subtotal: 0, itemCount: 0 };
  }

  const items = await db
    .select({
      dishId: schema.cartItems.dishId,
      qty: schema.cartItems.qty,
    })
    .from(schema.cartItems)
    .where(eq(schema.cartItems.userId, userId))
    .orderBy(schema.cartItems.dishId);

  let restaurantName: string | null = null;
  if (cart.restaurantId) {
    const [r] = await db
      .select({ name: schema.restaurants.name })
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, cart.restaurantId))
      .limit(1);
    restaurantName = r?.name ?? null;
  }

  // Enrich with dish details in one joined query (no per-item round-trips).
  const rows = items.length
    ? await db
        .select({
          dishId: schema.cartItems.dishId,
          qty: schema.cartItems.qty,
          name: schema.dishes.name,
          price: schema.dishes.price,
          restaurantId: schema.dishes.restaurantId,
          vegType: schema.dishes.vegType,
          jainFriendly: schema.dishes.jainFriendly,
          allergens: schema.dishes.allergens,
          prepMinutes: schema.dishes.prepMinutes,
          spiceLevel: schema.dishes.spiceLevel,
          rating: schema.dishes.rating,
          dishRestaurantName: schema.restaurants.name,
          city: schema.restaurants.city,
        })
        .from(schema.cartItems)
        .innerJoin(schema.dishes, eq(schema.dishes.id, schema.cartItems.dishId))
        .innerJoin(schema.restaurants, eq(schema.restaurants.id, schema.dishes.restaurantId))
        .where(eq(schema.cartItems.userId, userId))
        .orderBy(schema.cartItems.dishId)
    : [];

  const enriched: CartLine[] = [];
  let subtotal = 0;
  let itemCount = 0;
  for (const d of rows) {
    const unitPrice = Number(d.price);
    subtotal += unitPrice * d.qty;
    itemCount += d.qty;
    enriched.push({
      dishId: d.dishId,
      name: d.name,
      qty: d.qty,
      unitPrice,
      restaurantId: d.restaurantId,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      allergens: d.allergens ?? [],
      prepMinutes: d.prepMinutes,
      spiceLevel: d.spiceLevel,
      rating: Number(d.rating),
      restaurantName: d.dishRestaurantName,
      city: d.city,
    });
  }

  return {
    userId,
    restaurantId: cart.restaurantId,
    restaurantName,
    version: cart.version,
    items: enriched,
    subtotal,
    itemCount,
  };
}

/** Add or replace items in the cart. One restaurant per cart. */
export async function modifyCart(opts: {
  userId: string;
  restaurantId: string;
  /** dishId -> qty. qty <= 0 removes the line. */
  items: Record<string, number>;
  replace?: boolean;
}): Promise<CartView> {
  const db = getDb();
  const { userId, restaurantId, items, replace = false } = opts;

  // requireRestaurant throws 404 if the restaurant doesn't exist. Removals are
  // always allowed (even if the restaurant has since closed), additions are not.
  const restaurant = await requireRestaurant(db, restaurantId);
  const hasAdditions = Object.values(items).some((q) => clampQty(q) > 0);
  if (hasAdditions && !isRestaurantOpen(restaurant, new Date())) {
    throw new HttpError(400, "RESTAURANT_CLOSED");
  }

  const [cart] = await db
    .select({ restaurantId: schema.carts.restaurantId, version: schema.carts.version })
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);

  // Enforce single-restaurant cart unless the caller replaces the whole cart
  // or the existing cart is empty (restaurantId cleared below when last line goes).
  if (!replace && cart && cart.restaurantId && cart.restaurantId !== restaurantId) {
    throw new HttpError(409, `Cart already contains items from ${cart.restaurantId}. Clear the cart before switching restaurants.`);
  }

  // Validate quantities, dish existence and diet/allergen policy in code.
  const policy = hasAdditions ? await requireProfilePolicy(db, userId) : null;
  const lines: Array<{ dishId: string; qty: number }> = [];
  for (const [dishId, rawQty] of Object.entries(items)) {
    const qty = clampQty(rawQty);
    if (qty <= 0) continue; // removal
    const [d] = await db
      .select({
        id: schema.dishes.id,
        name: schema.dishes.name,
        restaurantId: schema.dishes.restaurantId,
        vegType: schema.dishes.vegType,
        jainFriendly: schema.dishes.jainFriendly,
        allergens: schema.dishes.allergens,
      })
      .from(schema.dishes)
      .where(eq(schema.dishes.id, dishId))
      .limit(1);
    if (!d) throw new HttpError(404, `Dish not found: ${dishId}`);
    if (d.restaurantId !== restaurantId) {
      throw new HttpError(409, `Dish ${dishId} belongs to ${d.restaurantId}, not ${restaurantId}`);
    }
    if (policy) {
      const veg = {
        vegType: d.vegType as VegType,
        jainFriendly: d.jainFriendly,
      };
      if (!dietAllows(policy.diet, veg)) {
        const reason = dietaryBlockReason(policy.diet, veg) ?? "not allowed by your diet";
        throw new HttpError(400, `Dish "${d.name}" is not allowed: ${reason}`);
      }
      const hits = (d.allergens ?? []).filter((a) => policy.avoid.has(a as Allergen));
      if (hits.length > 0) {
        throw new HttpError(
          400,
          `Dish "${d.name}" contains ${hits.join(", ")}, which is on your allergen list`,
        );
      }
    }
    lines.push({ dishId, qty });
  }

  await db.transaction(async (tx) => {
    const switching = replace || !cart || !cart.restaurantId;
    if (switching) {
      // Replace: clear existing items for this user, set restaurant.
      await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, userId));
      await tx
        .insert(schema.carts)
        .values({ userId, restaurantId, version: (cart?.version ?? 0) + 1 })
        .onConflictDoUpdate({
          target: schema.carts.userId,
          set: { restaurantId, version: (cart?.version ?? 0) + 1, updatedAt: new Date() },
        });
    } else {
      // Same restaurant: bump version only.
      await tx
        .update(schema.carts)
        .set({ version: cart.version + 1, updatedAt: new Date() })
        .where(eq(schema.carts.userId, userId));
    }

    // Upsert each line. The items map is authoritative for the listed dishIds:
    // sending a dish again sets its quantity (it does not increment).
    for (const line of lines) {
      await tx
        .insert(schema.cartItems)
        .values({ userId, dishId: line.dishId, qty: line.qty })
        .onConflictDoUpdate({
          target: [schema.cartItems.userId, schema.cartItems.dishId],
          set: { qty: line.qty },
        });
    }

    // Explicitly delete any dishIds in the request with qty <= 0.
    const removals = Object.entries(items)
      .filter(([, q]) => clampQty(q) <= 0)
      .map(([dishId]) => dishId);
    for (const dishId of removals) {
      await tx.delete(schema.cartItems).where(
        and(eq(schema.cartItems.userId, userId), eq(schema.cartItems.dishId, dishId)),
      );
    }

    // If no lines remain, release the single-restaurant lock so the next add
    // can pick a different restaurant (version stays monotonic).
    const remaining = await tx
      .select({ dishId: schema.cartItems.dishId })
      .from(schema.cartItems)
      .where(eq(schema.cartItems.userId, userId))
      .limit(1);
    if (remaining.length === 0) {
      await tx
        .update(schema.carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(schema.carts.userId, userId));
    }
  });

  return viewCart(userId);
}

/** Clear the cart entirely. */
export async function clearCart(userId: string): Promise<void> {
  const db = getDb();
  await db.delete(schema.cartItems).where(eq(schema.cartItems.userId, userId));
  await db.delete(schema.carts).where(eq(schema.carts.userId, userId));
}
