import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq, desc, inArray } from "drizzle-orm";
import { httpStatus } from "@/lib/http-error";
import { derivedStatus } from "@/services/orders.service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const db = getDb();
    const rows = await db
      .select({
        id: schema.orders.id,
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
      .where(eq(schema.orders.userId, user.userId))
      .orderBy(desc(schema.orders.placedAt));

    const orderIds = rows.map((r) => r.id);
    const confirmationIds = rows.map((r) => r.confirmationId);

    const itemRows = orderIds.length
      ? await db
          .select({
            orderId: schema.orderItems.orderId,
            dishId: schema.orderItems.dishId,
            name: schema.orderItems.name,
            unitPrice: schema.orderItems.unitPrice,
            qty: schema.orderItems.qty,
            vegType: schema.orderItems.vegType,
            allergens: schema.orderItems.allergens,
          })
          .from(schema.orderItems)
          .where(inArray(schema.orderItems.orderId, orderIds))
      : [];

    const confirmationRows = confirmationIds.length
      ? await db
          .select({
            id: schema.confirmations.id,
            snapshot: schema.confirmations.snapshot,
          })
          .from(schema.confirmations)
          .where(inArray(schema.confirmations.id, confirmationIds))
      : [];

    const itemsByOrder = new Map<string, Array<Record<string, unknown>>>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push({
        dishId: item.dishId,
        name: item.name,
        qty: item.qty,
        unitPrice: Number(item.unitPrice),
        vegType: item.vegType,
        allergens: item.allergens ?? [],
        jainFriendly: false,
      });
      itemsByOrder.set(item.orderId, list);
    }
    const cityByConfirmation = new Map<string, string | null>();
    for (const c of confirmationRows) {
      cityByConfirmation.set(c.id, c.snapshot?.city ?? null);
    }

    const now = new Date();
    const orders = rows.map((r) => ({
      ...r,
      city: cityByConfirmation.get(r.confirmationId) ?? null,
      status: derivedStatus(r.placedAt, r.cancelledAt, now),
      items: itemsByOrder.get(r.id) ?? [],
    }));
    return NextResponse.json({ orders });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Orders list failed" },
      { status },
    );
  }
}
