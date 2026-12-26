/**
 * Orders service: track and cancel with a derived lifecycle simulator.
 *
 * Status is derived from elapsed time since placed_at using cumulative
 * thresholds (ORDER_STEP_SECONDS, default 30,90,240,420 seconds):
 *   PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 * Reading an order persists any missing derived events idempotently via the
 * unique (order_id, status) index.
 */

import { asc, desc, eq } from "drizzle-orm";
import { getDb, schema, type DbExecutor } from "@/db/client";
import { HttpError } from "@/lib/http-error";

const DEFAULT_STEP_SECONDS = [30, 90, 240, 420];
const DERIVED_STATUSES = ["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
const STATUS_RANK: Record<string, number> = {
  PLACED: 0,
  ACCEPTED: 1,
  PREPARING: 2,
  OUT_FOR_DELIVERY: 3,
  DELIVERED: 4,
};
const NON_CANCELLABLE = new Set(["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]);

export interface OrderEventView {
  status: string;
  at: string;
}

export interface TrackedOrderView {
  id: string;
  restaurantId: string;
  restaurantName: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  address: string;
  etaMinutes: number;
  placedAt: string;
  cancelledAt: string | null;
  confirmationId: string;
  status: string;
}

export interface TrackOrderResult {
  order: TrackedOrderView;
  events: OrderEventView[];
}

/** Cumulative seconds after placement for ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED. */
export function orderStepSeconds(): number[] {
  const raw = process.env.ORDER_STEP_SECONDS;
  if (!raw) return [...DEFAULT_STEP_SECONDS];
  const parts = raw.split(",").map((part) => Number(part.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return [...DEFAULT_STEP_SECONDS];
  }
  return parts;
}

/** Pure status derivation for tests and diagnostics. */
export function derivedStatus(
  placedAt: Date,
  cancelledAt: Date | null,
  now: Date = new Date(),
): string {
  if (cancelledAt) return "CANCELLED";
  const elapsed = Math.max(0, (now.getTime() - placedAt.getTime()) / 1000);
  const steps = orderStepSeconds();
  let status = "PLACED";
  for (let i = 0; i < DERIVED_STATUSES.length; i += 1) {
    if (elapsed >= steps[i]) status = DERIVED_STATUSES[i];
  }
  return status;
}

/**
 * Insert any derived events that are due, idempotently. Returns all stored
 * events sorted oldest first and the current status of the order.
 */
async function syncLifecycle(
  db: DbExecutor,
  orderId: string,
  placedAt: Date,
  cancelledAt: Date | null,
  now: Date = new Date(),
): Promise<{ events: OrderEventView[]; status: string }> {
  const cutoffMs = cancelledAt ? cancelledAt.getTime() : now.getTime();
  const steps = orderStepSeconds();

  for (let i = 0; i < DERIVED_STATUSES.length; i += 1) {
    const dueAt = placedAt.getTime() + steps[i] * 1000;
    if (dueAt <= cutoffMs) {
      await db
        .insert(schema.orderEvents)
        .values({ orderId, status: DERIVED_STATUSES[i], at: new Date(dueAt) })
        .onConflictDoNothing();
    }
  }

  const stored = await db
    .select({
      id: schema.orderEvents.id,
      status: schema.orderEvents.status,
      at: schema.orderEvents.at,
    })
    .from(schema.orderEvents)
    .where(eq(schema.orderEvents.orderId, orderId))
    .orderBy(asc(schema.orderEvents.at), asc(schema.orderEvents.id));

  if (cancelledAt) {
    return {
      status: "CANCELLED",
      events: stored.map((e) => ({ status: e.status, at: e.at.toISOString() })),
    };
  }

  const derived = derivedStatus(placedAt, null, now);
  let rank = STATUS_RANK[derived] ?? 0;
  for (const event of stored) {
    const r = STATUS_RANK[event.status];
    if (r !== undefined && r > rank) rank = r;
  }
  const status =
    rank === 4 ? "DELIVERED" : rank === 3 ? "OUT_FOR_DELIVERY" : rank === 2 ? "PREPARING" : rank === 1 ? "ACCEPTED" : "PLACED";

  return {
    status,
    events: stored.map((e) => ({ status: e.status, at: e.at.toISOString() })),
  };
}

/** Track an order owned by userId. Foreign orders are rejected with 403. */
export async function trackOrder(userId: string, orderId: string): Promise<TrackOrderResult> {
  const db = getDb();
  const [order] = await db
    .select({
      id: schema.orders.id,
      userId: schema.orders.userId,
      restaurantId: schema.orders.restaurantId,
      restaurantName: schema.orders.restaurantName,
      subtotal: schema.orders.subtotal,
      deliveryFee: schema.orders.deliveryFee,
      total: schema.orders.total,
      address: schema.orders.address,
      etaMinutes: schema.orders.etaMinutes,
      placedAt: schema.orders.placedAt,
      cancelledAt: schema.orders.cancelledAt,
      confirmationId: schema.orders.confirmationId,
    })
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);

  if (!order) throw new HttpError(404, "Order not found");
  if (order.userId !== userId) throw new HttpError(403, "Order belongs to another user");

  const { events, status } = await syncLifecycle(
    db,
    order.id,
    order.placedAt,
    order.cancelledAt,
  );

  return {
    order: {
      id: order.id,
      restaurantId: order.restaurantId,
      restaurantName: order.restaurantName,
      subtotal: Number(order.subtotal),
      deliveryFee: Number(order.deliveryFee),
      total: Number(order.total),
      address: order.address,
      etaMinutes: order.etaMinutes,
      placedAt: order.placedAt.toISOString(),
      cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
      confirmationId: order.confirmationId,
      status,
    },
    events,
  };
}

export interface CancelOrderResult {
  ok: true;
  orderId: string;
  status: "CANCELLED";
}

/**
 * Cancel an order while it is PLACED, ACCEPTED or PREPARING.
 * Locks the order row so parallel cancels serialize; the second one sees
 * cancelled_at and returns 409.
 */
export async function cancelOrder(userId: string, orderId: string): Promise<CancelOrderResult> {
  const db = getDb();
  return await db.transaction(async (tx) => {
    const [order] = await tx
      .select({
        id: schema.orders.id,
        userId: schema.orders.userId,
        placedAt: schema.orders.placedAt,
        cancelledAt: schema.orders.cancelledAt,
      })
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .for("update");

    if (!order) throw new HttpError(404, "Order not found");
    if (order.userId !== userId) throw new HttpError(403, "Order belongs to another user");
    if (order.cancelledAt) throw new HttpError(409, "Order already cancelled");

    const now = new Date();
    const { status } = await syncLifecycle(tx, order.id, order.placedAt, null, now);
    if (NON_CANCELLABLE.has(status)) {
      throw new HttpError(409, "Order cannot be cancelled at this stage");
    }

    await tx
      .update(schema.orders)
      .set({ cancelledAt: now })
      .where(eq(schema.orders.id, orderId));
    await tx
      .insert(schema.orderEvents)
      .values({ orderId, status: "CANCELLED", at: now })
      .onConflictDoNothing();

    return { ok: true as const, orderId, status: "CANCELLED" as const };
  });
}

/** Latest event status for listings (used by order history helpers). */
export async function latestOrderStatus(orderId: string): Promise<string | null> {
  const db = getDb();
  const [latest] = await db
    .select({ status: schema.orderEvents.status })
    .from(schema.orderEvents)
    .where(eq(schema.orderEvents.orderId, orderId))
    .orderBy(desc(schema.orderEvents.at))
    .limit(1);
  return latest?.status ?? null;
}
