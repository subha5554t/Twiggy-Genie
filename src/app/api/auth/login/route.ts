import { NextResponse } from "next/server";
import { login } from "@/services/auth.service";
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
    result = await login({ email: b.email, password: b.password });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Login failed" },
      { status },
    );
  }

  const res = NextResponse.json({ userId: result.userId, email: result.email });
  setSessionCookie(res.headers, result.sessionToken);
  return res;
}
