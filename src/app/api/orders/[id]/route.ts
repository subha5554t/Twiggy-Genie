import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { httpStatus } from "@/lib/http-error";
import { cancelOrder, trackOrder } from "@/services/orders.service";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  try {
    const tracked = await trackOrder(user.userId, id);
    const db = getDb();
    const [confirmation] = await db
      .select({ snapshot: schema.confirmations.snapshot })
      .from(schema.confirmations)
      .where(eq(schema.confirmations.id, tracked.order.confirmationId))
      .limit(1);
    const items = await db
      .select({
        dishId: schema.orderItems.dishId,
        name: schema.orderItems.name,
        unitPrice: schema.orderItems.unitPrice,
        qty: schema.orderItems.qty,
        vegType: schema.orderItems.vegType,
        allergens: schema.orderItems.allergens,
      })
      .from(schema.orderItems)
      .where(eq(schema.orderItems.orderId, id));

    return NextResponse.json({
      order: {
        ...tracked.order,
        userId: user.userId,
        city: confirmation?.snapshot?.city ?? null,
        items: items.map((item) => ({
          dishId: item.dishId,
          name: item.name,
          qty: item.qty,
          unitPrice: Number(item.unitPrice),
          vegType: item.vegType,
          allergens: item.allergens ?? [],
          jainFriendly: false,
        })),
      },
      events: tracked.events,
    });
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
    const result = await cancelOrder(user.userId, id);
    return NextResponse.json(result);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cancel failed" },
      { status },
    );
  }
}
