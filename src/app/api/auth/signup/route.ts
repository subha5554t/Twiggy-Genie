import { NextResponse } from "next/server";
import { signup } from "@/services/auth.service";
import { setSessionCookie } from "@/lib/cookies";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const b = body as Record<string, unknown>;

  if (typeof b.email !== "string" || typeof b.password !== "string") {
    return NextResponse.json({ error: "email and password are required" }, { status: 400 });
  }

  let result;
  try {
    result = await signup({
      email: b.email,
      password: b.password,
      city: typeof b.city === "string" ? b.city : undefined,
      diet: typeof b.diet === "string" ? b.diet : undefined,
      allergens: Array.isArray(b.allergens) ? b.allergens : undefined,
      budget: b.budget,
      address: typeof b.address === "string" ? b.address : undefined,
    });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Signup failed" },
      { status },
    );
  }

  const res = NextResponse.json({ userId: result.userId, email: result.email });
  setSessionCookie(res.headers, result.sessionToken);
  return res;
}
