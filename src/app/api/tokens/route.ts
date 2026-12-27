import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { httpStatus } from "@/lib/http-error";
import { createUserApiToken } from "@/services/token.service";

export const runtime = "nodejs";

/**
 * Mint a personal MCP/API bearer token for the logged-in browser session.
 * Bearer tokens cannot mint further tokens; only the browser session can.
 */
export async function POST(req: Request) {
  let user;
  try {
    user = await currentUser(req);
  } catch {
    return NextResponse.json({ error: "Could not verify your session. Try again." }, { status: 503 });
  }
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.source !== "session") {
    return NextResponse.json(
      { error: "Sign in in the browser to create a personal token." },
      { status: 403 },
    );
  }

  try {
    const result = await createUserApiToken(user.userId);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to create token" },
      { status: httpStatus(e) },
    );
  }
}
