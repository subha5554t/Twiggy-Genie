import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { hashToken } from "@/lib/auth";
import { clearSessionCookie, getSessionCookie } from "@/lib/cookies";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const token = getSessionCookie(req.headers.get("cookie"));
  if (token) {
    try {
      await getDb()
        .delete(schema.sessions)
        .where(eq(schema.sessions.tokenHash, hashToken(token)));
    } catch {
      // Clearing the cookie still logs the browser out even if the DB is cold.
    }
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res.headers);
  return res;
}
