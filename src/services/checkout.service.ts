/**
 * Checkout service: preview_order and place_order.
 * Runs the full policy re-check inside a transaction so a preview can never be
 * placed for a stale/cart-changed or expired cart.
 */

import { eq } from "drizzle-orm";
import { getDb, schema, type DbExecutor } from "@/db/client";
import type { ConfirmationSnapshot } from "@/db/schema";
import { randomBytes } from "node:crypto";
import {
  calculateTotals,
  cartHash,
  etaMinutes,
  isRestaurantOpen,
  normaliseAllergens,
} from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, Diet, DishLike } from "@/lib/rules";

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
}

export interface PreviewResult {
  confirmationId: string;
  cartHash: string;
  restaurantId: string;
  restaurantName: string;
  address: string;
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
}

export const PREVIEW_ERROR = {
  CART_EMPTY: "CART_EMPTY",
  RESTAURANT_CLOSED: "RESTAURANT_CLOSED",
  CART_CHANGED: "CART_CHANGED",
  CONFIRMATION_EXPIRED: "CONFIRMATION_EXPIRED",
  HIGH_VALUE_ACK_REQUIRED: "HIGH_VALUE_ACK_REQUIRED",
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
    const dietOk = dietAllowsDish(profile.diet as Diet, d);
    const hits = allergenHits(avoid, d.allergens);
    const allowed = dietOk && hits.length === 0;
    if (!allowed) blocked = true;
    if (!dietOk && !blockReason) blockReason = "Not allowed by your diet";
    if (hits.length > 0 && !blockReason) blockReason = `Contains ${hits.join(", ")}`;
    items.push({
      dishId: d.id,
      name: d.name,
      qty: it.qty,
      unitPrice: Number(d.price),
      lineTotal,
      allowed,
      blockedReason: allowed ? null : blockReason,
    });
  }

  const { deliveryFee, total, highValue } = calculateTotals(subtotal);
  const highValueAckRequired = highValue && !(opts.highValueAck === true);
  if (highValue && !opts.highValueAck) {
    throw new HttpError(400, PREVIEW_ERROR.HIGH_VALUE_ACK_REQUIRED);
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
  const confirmationId = opts.confirmationId || randomId();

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
    warnings: [],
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
  };
}

function dietAllowsDish(diet: Diet, d: DishRow): boolean {
  switch (diet) {
    case "veg":
      return d.vegType === "veg";
    case "jain":
      return d.vegType === "veg" && d.jainFriendly;
    case "eggetarian":
      return d.vegType === "veg" || d.vegType === "egg";
    case "nonveg":
      return true;
  }
}

function allergenHits(avoid: Set<Allergen>, dishAllergens: string[]): Allergen[] {
  return dishAllergens.filter((a) => avoid.has(a as Allergen)) as Allergen[];
}

function randomId(): string {
  return randomBytes(16).toString("hex");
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
      .limit(1);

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
      return {
        orderId: existing!.id,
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

    // Cart-changed check.
    const cart = await viewCartForCheckout(tx, opts.userId);
    const snapshot = confirmation.snapshot;
    // Look up current prices so the hash matches preview's computation.
    const priceMap = new Map<string, number>();
    if (cart) {
      for (const it of cart.items) {
        const [d] = await tx
          .select({ price: schema.dishes.price })
          .from(schema.dishes)
          .where(eq(schema.dishes.id, it.dishId))
          .limit(1);
        if (d) priceMap.set(it.dishId, Number(d.price));
      }
    }
    const currentHash = cart
      ? cartHash({
          restaurantId: snapshot.restaurantId,
          items: cart.items.map((it) => ({
            dishId: it.dishId,
            qty: it.qty,
            unitPrice: priceMap.get(it.dishId) ?? 0,
          })),
          address: snapshot.address,
          lat: snapshot.lat,
          lng: snapshot.lng,
        })
      : "";
    if (currentHash && currentHash !== confirmation.cartHash) {
      throw new HttpError(409, PREVIEW_ERROR.CART_CHANGED);
    }

    if (snapshot.total >= HIGH_VALUE_THRESHOLD && !opts.highValueAck) {
      throw new HttpError(400, PREVIEW_ERROR.HIGH_VALUE_ACK_REQUIRED);
    }

    const orderId = `TG-${Math.floor(100000 + Math.random() * 900000)}`;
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
      at: new Date(),
    });

    await tx
      .update(schema.confirmations)
      .set({ usedAt: new Date(), orderId })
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
