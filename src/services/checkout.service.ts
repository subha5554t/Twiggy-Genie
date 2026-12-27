/**
 * Checkout service: preview_order and place_order.
 * Runs the full policy re-check inside a transaction so a preview can never be
 * placed for a stale/cart-changed or expired cart.
 */

import { eq, inArray } from "drizzle-orm";
import { getDb, schema, type DbExecutor } from "@/db/client";
import type { ConfirmationSnapshot } from "@/db/schema";
import { randomBytes, randomUUID } from "node:crypto";
import {
  calculateTotals,
  cartHash,
  dietAllows,
  dietaryBlockReason,
  etaMinutes,
  isRestaurantOpen,
  normaliseAllergens,
} from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, Diet, DishLike, VegType } from "@/lib/rules";

const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes
const HIGH_VALUE_THRESHOLD = 2000;

export interface PreviewItem {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  allowed: boolean;
  blockedReason: string | null;
  vegType: string;
  allergens: string[];
  jainFriendly: boolean;
}

export interface PreviewResult {
  confirmationId: string;
  cartHash: string;
  restaurantId: string;
  restaurantName: string;
  address: string;
  city: string;
  etaMinutes: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  highValue: boolean;
  highValueAckRequired: boolean;
  expiresAt: number;
  items: PreviewItem[];
  blocked: boolean;
  blockReason: string | null;
  warnings: string[];
}

export const PREVIEW_ERROR = {
  CART_EMPTY: "CART_EMPTY",
  RESTAURANT_CLOSED: "RESTAURANT_CLOSED",
  CART_CHANGED: "CART_CHANGED",
  CONFIRMATION_EXPIRED: "CONFIRMATION_EXPIRED",
  HIGH_VALUE_ACK_REQUIRED: "HIGH_VALUE_ACK_REQUIRED",
  POLICY_BLOCKED: "POLICY_BLOCKED",
} as const;

interface PreviewOpts {
  userId: string;
  confirmationId?: string;
  highValueAck?: boolean;
}

interface DishRow {
  id: string;
  name: string;
  price: number;
  prepMinutes: number;
  allergens: string[];
  vegType: string;
  jainFriendly: boolean;
}

interface CartLine {
  dishId: string;
  qty: number;
}

interface CartView {
  restaurantId: string | null;
  version: number;
  items: CartLine[];
}

export async function previewOrder(opts: PreviewOpts): Promise<PreviewResult> {
  const db = getDb();
  const cart = await viewCartForCheckout(db, opts.userId);
  if (!cart || cart.items.length === 0) {
    throw new HttpError(400, PREVIEW_ERROR.CART_EMPTY);
  }

  const restaurantId = cart.restaurantId!;
  const [restaurant] = await db
    .select({
      id: schema.restaurants.id,
      name: schema.restaurants.name,
      lat: schema.restaurants.lat,
      lng: schema.restaurants.lng,
      openMinute: schema.restaurants.openMinute,
      closeMinute: schema.restaurants.closeMinute,
      isOpen: schema.restaurants.isOpen,
    })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, restaurantId))
    .limit(1);
  if (!restaurant) throw new HttpError(404, "Restaurant not found");

  const now = new Date();
  const openNow = isRestaurantOpen(restaurant, now);
  if (!openNow) throw new HttpError(400, PREVIEW_ERROR.RESTAURANT_CLOSED);

  const [profile] = await db
    .select({
      diet: schema.profiles.diet,
      allergens: schema.profiles.allergens,
      address: schema.profiles.address,
      lat: schema.profiles.lat,
      lng: schema.profiles.lng,
      city: schema.profiles.city,
      budget: schema.profiles.budget,
    })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, opts.userId))
    .limit(1);
  if (!profile) throw new HttpError(404, "Profile not found");

  const dishMap = new Map<string, DishRow>();
  for (const it of cart.items) {
    const [d] = await db
      .select({
        id: schema.dishes.id,
        name: schema.dishes.name,
        price: schema.dishes.price,
        prepMinutes: schema.dishes.prepMinutes,
        allergens: schema.dishes.allergens,
        vegType: schema.dishes.vegType,
        jainFriendly: schema.dishes.jainFriendly,
      })
      .from(schema.dishes)
      .where(eq(schema.dishes.id, it.dishId))
      .limit(1);
    if (d) dishMap.set(d.id, d as DishRow);
  }

  const { ok: normAllergens, unknown } = normaliseAllergens(
    (profile.allergens ?? []).map((a) => String(a)),
  );
  const avoid = new Set([...normAllergens, ...unknown.map((u) => u as Allergen)]);

  const items: PreviewItem[] = [];
  let subtotal = 0;
  let blocked = false;
  let blockReason: string | null = null;
  for (const it of cart.items) {
    const d = dishMap.get(it.dishId);
    if (!d) continue;
    const lineTotal = Number(d.price) * it.qty;
    subtotal += lineTotal;
    const veg = { vegType: d.vegType as VegType, jainFriendly: d.jainFriendly };
    const dietOk = dietAllows(profile.diet as Diet, veg);
    const hits = allergenHits(avoid, d.allergens);
    const allowed = dietOk && hits.length === 0;
    let itemReason: string | null = null;
    if (!dietOk) {
      itemReason = dietaryBlockReason(profile.diet as Diet, veg) ?? "Not allowed by your diet";
    } else if (hits.length > 0) {
      itemReason = `Contains ${hits.join(", ")}`;
    }
    if (!allowed) {
      blocked = true;
      if (!blockReason) blockReason = itemReason;
    }
    items.push({
      dishId: d.id,
      name: d.name,
      qty: it.qty,
      unitPrice: Number(d.price),
      lineTotal,
      allowed,
      blockedReason: itemReason,
      vegType: d.vegType,
      allergens: d.allergens ?? [],
      jainFriendly: d.jainFriendly,
    });
  }

  // Fail closed: never hand out a confirmation for a cart that breaks diet or allergen policy.
  if (blocked) {
    throw new HttpError(400, `${PREVIEW_ERROR.POLICY_BLOCKED}: ${blockReason ?? "cart is not allowed"}`);
  }

  const { deliveryFee, total, highValue } = calculateTotals(subtotal);
  const highValueAckRequired = highValue && !(opts.highValueAck === true);
  if (highValue && !opts.highValueAck) {
    throw new HttpError(400, PREVIEW_ERROR.HIGH_VALUE_ACK_REQUIRED);
  }

  const warnings: string[] = [];
  if (Number(profile.budget) > 0 && total > Number(profile.budget)) {
    warnings.push(
      `Total ₹${total} exceeds your budget of ₹${profile.budget}. Consider removing items or choosing cheaper dishes.`,
    );
  }

  const dishesForEta = cart.items
    .map((it) => dishMap.get(it.dishId))
    .filter((d): d is DishRow => d !== undefined);
  const eta = etaMinutes(
    dishesForEta as unknown as DishLike[],
    Number(profile.lat),
    Number(profile.lng),
    Number(restaurant.lat),
    Number(restaurant.lng),
  );

  const cartHashValue = cartHash({
    restaurantId,
    items: cart.items.map((it) => ({
      dishId: it.dishId,
      qty: it.qty,
      unitPrice: dishMap.get(it.dishId)?.price ?? 0,
    })),
    address: profile.address,
    lat: Number(profile.lat),
    lng: Number(profile.lng),
  });

  const expiresAt = Date.now() + CONFIRMATION_TTL_MS;
  let confirmationId = randomId();
  if (opts.confirmationId) {
    // Re-preview may only reuse a confirmation owned by the same user.
    const [existing] = await db
      .select({
        id: schema.confirmations.id,
        userId: schema.confirmations.userId,
        usedAt: schema.confirmations.usedAt,
      })
      .from(schema.confirmations)
      .where(eq(schema.confirmations.id, opts.confirmationId))
      .limit(1);
    if (!existing) throw new HttpError(404, "Confirmation not found");
    if (existing.userId !== opts.userId) {
      throw new HttpError(403, "Confirmation belongs to another user");
    }
    if (existing.usedAt) throw new HttpError(409, "Confirmation already used");
    confirmationId = existing.id;
  }

  const snapshot: ConfirmationSnapshot = {
    restaurantId,
    restaurantName: restaurant.name,
    city: profile.city,
    items: items.map((i) => ({
      dishId: i.dishId,
      name: i.name,
      unitPrice: i.unitPrice,
      qty: i.qty,
      vegType: dishMap.get(i.dishId)?.vegType ?? "",
      allergens: dishMap.get(i.dishId)?.allergens ?? [],
    })),
    subtotal,
    deliveryFee,
    total,
    address: profile.address,
    lat: Number(profile.lat),
    lng: Number(profile.lng),
    etaMinutes: eta,
    warnings,
  };

  await db
    .insert(schema.confirmations)
    .values({
      id: confirmationId,
      userId: opts.userId,
      cartHash: cartHashValue,
      snapshot,
      total,
      expiresAt: new Date(expiresAt),
    })
    .onConflictDoUpdate({
      target: schema.confirmations.id,
      set: {
        cartHash: cartHashValue,
        snapshot,
        total,
        expiresAt: new Date(expiresAt),
        usedAt: null,
        orderId: null,
      },
    });

  return {
    confirmationId,
    cartHash: cartHashValue,
    restaurantId,
    restaurantName: restaurant.name,
    address: profile.address,
    city: profile.city,
    etaMinutes: eta,
    subtotal,
    deliveryFee,
    total,
    highValue,
    highValueAckRequired,
    expiresAt,
    items,
    blocked,
    blockReason,
    warnings,
  };
}

function allergenHits(avoid: Set<Allergen>, dishAllergens: string[]): Allergen[] {
  return dishAllergens.filter((a) => avoid.has(a as Allergen)) as Allergen[];
}

function randomId(): string {
  // Canonical UUID form, matching what Postgres returns for the uuid column.
  return randomUUID();
}

export interface PlaceResult {
  orderId: string;
  confirmationId: string;
  status: "PLACED";
  total: number;
  etaMinutes: number;
  idempotent: boolean;
}

interface PlaceOpts {
  userId: string;
  confirmationId: string;
  highValueAck: boolean;
}

export async function placeOrder(opts: PlaceOpts): Promise<PlaceResult> {
  const db = getDb();
  return await db.transaction(async (tx) => {
    // Lock the confirmation row so concurrent places serialize: the first one
    // creates the order, the rest see usedAt and return it idempotently.
    const [confirmation] = await tx
      .select({
        id: schema.confirmations.id,
        userId: schema.confirmations.userId,
        cartHash: schema.confirmations.cartHash,
        snapshot: schema.confirmations.snapshot,
        total: schema.confirmations.total,
        expiresAt: schema.confirmations.expiresAt,
        usedAt: schema.confirmations.usedAt,
        orderId: schema.confirmations.orderId,
      })
      .from(schema.confirmations)
      .where(eq(schema.confirmations.id, opts.confirmationId))
      .limit(1)
      .for("update");

    if (!confirmation) throw new HttpError(404, "Confirmation not found");
    if (confirmation.userId !== opts.userId) {
      throw new HttpError(403, "Confirmation belongs to another user");
    }

    // Idempotent retry: if already used, return the existing order.
    if (confirmation.usedAt) {
      const [existing] = await tx
        .select({ id: schema.orders.id })
        .from(schema.orders)
        .where(eq(schema.orders.confirmationId, confirmation.id))
        .limit(1);
      if (!existing) throw new HttpError(409, "Confirmation already used");
      return {
        orderId: existing.id,
        confirmationId: confirmation.id,
        status: "PLACED",
        total: Number(confirmation.total),
        etaMinutes: confirmation.snapshot.etaMinutes,
        idempotent: true,
      };
    }

    if (confirmation.expiresAt < new Date()) {
      throw new HttpError(400, PREVIEW_ERROR.CONFIRMATION_EXPIRED);
    }

    const snapshot = confirmation.snapshot;

    // Closed restaurants cannot take orders.
    const [restaurant] = await tx
      .select({
        id: schema.restaurants.id,
        isOpen: schema.restaurants.isOpen,
        openMinute: schema.restaurants.openMinute,
        closeMinute: schema.restaurants.closeMinute,
      })
      .from(schema.restaurants)
      .where(eq(schema.restaurants.id, snapshot.restaurantId))
      .limit(1);
    if (!restaurant) throw new HttpError(404, "Restaurant not found");
    if (!isRestaurantOpen(restaurant, new Date())) {
      throw new HttpError(400, PREVIEW_ERROR.RESTAURANT_CLOSED);
    }

    const [profile] = await tx
      .select({
        diet: schema.profiles.diet,
        allergens: schema.profiles.allergens,
        address: schema.profiles.address,
        lat: schema.profiles.lat,
        lng: schema.profiles.lng,
      })
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, opts.userId))
      .limit(1);
    if (!profile) throw new HttpError(404, "Profile not found");

    // Re-check diet/allergen policy against the live dish rows.
    const dishIds = Array.from(new Set(snapshot.items.map((it) => it.dishId)));
    const dishRows = dishIds.length
      ? await tx
          .select({
            id: schema.dishes.id,
            name: schema.dishes.name,
            price: schema.dishes.price,
            vegType: schema.dishes.vegType,
            jainFriendly: schema.dishes.jainFriendly,
            allergens: schema.dishes.allergens,
          })
          .from(schema.dishes)
          .where(inArray(schema.dishes.id, dishIds))
      : [];
    const dishMap = new Map(dishRows.map((d) => [d.id, d]));
    const { ok: profileAllergens } = normaliseAllergens(
      (profile.allergens ?? []).map((a) => String(a)),
    );
    const avoid = new Set<Allergen>(profileAllergens);
    for (const it of snapshot.items) {
      const d = dishMap.get(it.dishId);
      if (!d) {
        throw new HttpError(400, `${PREVIEW_ERROR.POLICY_BLOCKED}: Dish ${it.dishId} no longer exists`);
      }
      const veg = { vegType: d.vegType as VegType, jainFriendly: d.jainFriendly };
      if (!dietAllows(profile.diet as Diet, veg)) {
        const reason = dietaryBlockReason(profile.diet as Diet, veg) ?? "not allowed by your diet";
        throw new HttpError(400, `${PREVIEW_ERROR.POLICY_BLOCKED}: ${d.name} — ${reason}`);
      }
      const hits = (d.allergens ?? []).filter((a) => avoid.has(a as Allergen));
      if (hits.length > 0) {
        throw new HttpError(
          400,
          `${PREVIEW_ERROR.POLICY_BLOCKED}: ${d.name} contains ${hits.join(", ")}`,
        );
      }
    }

    // Cart-changed check: qty, items, restaurant, prices and delivery address
    // must all still match what was previewed.
    const cart = await viewCartForCheckout(tx, opts.userId);
    if (!cart || cart.items.length === 0 || cart.restaurantId !== snapshot.restaurantId) {
      throw new HttpError(409, PREVIEW_ERROR.CART_CHANGED);
    }
    const currentHash = cartHash({
      restaurantId: cart.restaurantId,
      items: cart.items.map((it) => ({
        dishId: it.dishId,
        qty: it.qty,
        unitPrice: Number(dishMap.get(it.dishId)?.price ?? 0),
      })),
      address: profile.address,
      lat: Number(profile.lat),
      lng: Number(profile.lng),
    });
    if (currentHash !== confirmation.cartHash) {
      throw new HttpError(409, PREVIEW_ERROR.CART_CHANGED);
    }

    if (snapshot.total >= HIGH_VALUE_THRESHOLD && !opts.highValueAck) {
      throw new HttpError(400, PREVIEW_ERROR.HIGH_VALUE_ACK_REQUIRED);
    }

    const orderId = `TG-${randomBytes(4).toString("hex").toUpperCase()}`;
    const placedAt = new Date();
    await tx.insert(schema.orders).values({
      id: orderId,
      userId: opts.userId,
      restaurantId: snapshot.restaurantId,
      restaurantName: snapshot.restaurantName,
      subtotal: snapshot.subtotal,
      deliveryFee: snapshot.deliveryFee,
      total: snapshot.total,
      address: snapshot.address,
      etaMinutes: snapshot.etaMinutes,
      confirmationId: confirmation.id,
      placedAt,
    });

    for (const it of snapshot.items) {
      await tx.insert(schema.orderItems).values({
        orderId,
        dishId: it.dishId,
        name: it.name,
        unitPrice: it.unitPrice,
        qty: it.qty,
        vegType: it.vegType,
        allergens: it.allergens,
      });
    }

    await tx.insert(schema.orderEvents).values({
      orderId,
      status: "PLACED",
      at: placedAt,
    });

    await tx
      .update(schema.confirmations)
      .set({ usedAt: placedAt, orderId })
      .where(eq(schema.confirmations.id, confirmation.id));

    await tx.delete(schema.cartItems).where(eq(schema.cartItems.userId, opts.userId));
    await tx.delete(schema.carts).where(eq(schema.carts.userId, opts.userId));

    return {
      orderId,
      confirmationId: confirmation.id,
      status: "PLACED",
      total: snapshot.total,
      etaMinutes: snapshot.etaMinutes,
      idempotent: false,
    };
  });
}

async function viewCartForCheckout(
  txOrDb: DbExecutor,
  userId: string,
): Promise<CartView | null> {
  const [cart] = await txOrDb
    .select({ restaurantId: schema.carts.restaurantId, version: schema.carts.version })
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);
  if (!cart) return null;
  const items = await txOrDb
    .select({ dishId: schema.cartItems.dishId, qty: schema.cartItems.qty })
    .from(schema.cartItems)
    .where(eq(schema.cartItems.userId, userId));
  return { restaurantId: cart.restaurantId, version: cart.version, items };
}
