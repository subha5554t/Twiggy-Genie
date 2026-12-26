import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { viewCart, modifyCart, clearCart } from "@/services/cart.service";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const cart = await viewCart(user.userId);
    return NextResponse.json(cart);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cart view failed" },
      { status },
    );
  }
}

export async function POST(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  if (typeof b.restaurantId !== "string") {
    return NextResponse.json({ error: "restaurantId is required" }, { status: 400 });
  }
  if (!b.items || typeof b.items !== "object") {
    return NextResponse.json({ error: "items (dishId -> qty map) is required" }, { status: 400 });
  }

  try {
    const cart = await modifyCart({
      userId: user.userId,
      restaurantId: b.restaurantId,
      items: b.items as Record<string, number>,
      replace: b.replace === true,
    });
    return NextResponse.json(cart);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cart modify failed" },
      { status },
    );
  }
}

export async function DELETE(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    await clearCart(user.userId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Cart clear failed" },
      { status },
    );
  }
}
