import { NextResponse } from "next/server";
import { createEvalToken } from "@/services/token.service";
import { httpStatus } from "@/lib/http-error";

export const runtime = "nodejs";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  let result;
  try {
    result = await createEvalToken(body);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to issue token" },
      { status },
    );
  }

  return NextResponse.json({ token: result.token });
}
