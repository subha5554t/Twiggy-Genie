import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { placeOrder } from "@/services/checkout.service";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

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

  if (typeof b.confirmationId !== "string") {
    return NextResponse.json({ error: "confirmationId is required" }, { status: 400 });
  }

  try {
    const result = await placeOrder({
      userId: user.userId,
      confirmationId: b.confirmationId,
      highValueAck: b.highValueAck === true,
    });
    return NextResponse.json(result);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Place failed" },
      { status },
    );
  }
}
