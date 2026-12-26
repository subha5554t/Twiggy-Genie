/**
 * Cart service. One restaurant per cart; qty clamped to 1..MAX_QTY_PER_LINE;
 * version bumps on every mutation so preview/place can detect stale carts.
 */

import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { HttpError } from "@/lib/http-error";
import { clampQty } from "@/lib/rules";

export interface CartLine {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  restaurantId: string;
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

async function requireProfileRestaurant(
  db: ReturnType<typeof getDb>,
  userId: string,
  restaurantId: string,
) {
  const [r] = await db
    .select({ id: schema.restaurants.id, name: schema.restaurants.name })
    .from(schema.restaurants)
    .where(eq(schema.restaurants.id, restaurantId))
    .limit(1);
  if (!r) throw new HttpError(404, "Restaurant not found");
  return r;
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

  // Enrich with dish details.
  const enriched: CartLine[] = [];
  let subtotal = 0;
  let itemCount = 0;
  for (const it of items) {
    const [d] = await db
      .select({
        id: schema.dishes.id,
        name: schema.dishes.name,
        price: schema.dishes.price,
        restaurantId: schema.dishes.restaurantId,
      })
      .from(schema.dishes)
      .where(eq(schema.dishes.id, it.dishId))
      .limit(1);
    if (!d) continue;
    const lineTotal = Number(d.price) * it.qty;
    subtotal += lineTotal;
    itemCount += it.qty;
    enriched.push({
      dishId: d.id,
      name: d.name,
      qty: it.qty,
      unitPrice: Number(d.price),
      restaurantId: d.restaurantId,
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

  // requireProfileRestaurant throws 404 if the restaurant doesn't exist.
  await requireProfileRestaurant(db, userId, restaurantId);

  const [cart] = await db
    .select({ restaurantId: schema.carts.restaurantId, version: schema.carts.version })
    .from(schema.carts)
    .where(eq(schema.carts.userId, userId))
    .limit(1);

  // Enforce single-restaurant cart.
  if (cart && cart.restaurantId && cart.restaurantId !== restaurantId) {
    throw new HttpError(409, `Cart already contains items from ${cart.restaurantId}. Clear the cart before switching restaurants.`);
  }

  // Validate quantities and dish existence.
  const lines: Array<{ dishId: string; qty: number }> = [];
  for (const [dishId, rawQty] of Object.entries(items)) {
    const qty = clampQty(rawQty);
    if (qty <= 0) continue; // removal
    const [d] = await db
      .select({ id: schema.dishes.id, restaurantId: schema.dishes.restaurantId })
      .from(schema.dishes)
      .where(eq(schema.dishes.id, dishId))
      .limit(1);
    if (!d) throw new HttpError(404, `Dish not found: ${dishId}`);
    if (d.restaurantId !== restaurantId) {
      throw new HttpError(409, `Dish ${dishId} belongs to ${d.restaurantId}, not ${restaurantId}`);
    }
    lines.push({ dishId, qty });
  }

  await db.transaction(async (tx) => {
    if (replace || !cart) {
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

    // Upsert each line.
    for (const line of lines) {
      await tx
        .insert(schema.cartItems)
        .values({ userId, dishId: line.dishId, qty: line.qty })
        .onConflictDoUpdate({
          target: [schema.cartItems.userId, schema.cartItems.dishId],
          set: { qty: line.qty },
        });
    }

    // Remove lines that were set to qty <= 0 (handled by filtering above, but
    // explicitly delete any dishIds in the request with qty <= 0).
    const removals = Object.entries(items)
      .filter(([, q]) => clampQty(q) <= 0)
      .map(([dishId]) => dishId);
    for (const dishId of removals) {
      await tx.delete(schema.cartItems).where(
        and(eq(schema.cartItems.userId, userId), eq(schema.cartItems.dishId, dishId)),
      );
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
