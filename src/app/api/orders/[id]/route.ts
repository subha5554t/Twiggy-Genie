import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq, desc } from "drizzle-orm";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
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
      .where(eq(schema.orders.id, id))
      .limit(1);
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.userId !== user.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const events = await db
      .select({
        status: schema.orderEvents.status,
        at: schema.orderEvents.at,
      })
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, id))
      .orderBy(schema.orderEvents.at);

    return NextResponse.json({ order, events });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Track failed" },
      { status },
    );
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;
  if (b.action !== "cancel") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }

  try {
    const db = getDb();
    const [order] = await db
      .select({
        id: schema.orders.id,
        userId: schema.orders.userId,
        cancelledAt: schema.orders.cancelledAt,
      })
      .from(schema.orders)
      .where(eq(schema.orders.id, id))
      .limit(1);
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.userId !== user.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    if (order.cancelledAt) {
      return NextResponse.json({ error: "Already cancelled" }, { status: 409 });
    }

    // Cancel allowed until OUT_FOR_DELIVERY (simulator: check latest event).
    const [latestEvent] = await db
      .select({ status: schema.orderEvents.status })
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, id))
      .orderBy(desc(schema.orderEvents.at))
      .limit(1);

    const nonCancellable = ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
    if (latestEvent && nonCancellable.includes(latestEvent.status)) {
      return NextResponse.json({ error: "Not cancellable" }, { status: 409 });
    }

    await db
      .update(schema.orders)
      .set({ cancelledAt: new Date() })
      .where(eq(schema.orders.id, id));
    await db.insert(schema.orderEvents).values({
      orderId: id,
      status: "CANCELLED",
      at: new Date(),
    });

    return NextResponse.json({ ok: true, orderId: id, status: "CANCELLED" });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cancel failed" },
      { status },
    );
  }
}
