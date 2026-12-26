import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq, desc } from "drizzle-orm";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const db = getDb();
    const orders = await db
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
    return NextResponse.json({ orders });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Orders list failed" },
      { status },
    );
  }
}
