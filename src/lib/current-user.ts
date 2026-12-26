/**
 * Resolve the authenticated user for a request. Accepts either:
 *   - Authorization: Bearer <api token>   (MCP / eval-token clients)
 *   - Cookie: twiggy_session=<session>    (web browser)
 * Returns { userId, source } or null when unauthenticated.
 *
 * Token hashes are computed in JS and compared as SQL literals, so the unique
 * indexes on sessions.token_hash / api_tokens.token_hash are used.
 */

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { hashToken } from "@/lib/auth";
import { verifyApiToken } from "@/services/token.service";
import { getSessionCookie } from "@/lib/cookies";

export interface CurrentUser {
  userId: string;
  source: "bearer" | "session";
}

export async function currentUser(
  request: Request,
): Promise<CurrentUser | null> {
  // Bearer token takes precedence.
  const auth = request.headers.get("Authorization");
  if (auth && auth.startsWith("Bearer ")) {
    const token = auth.slice(7).trim();
    const verified = await verifyApiToken(token);
    if (verified) return { userId: verified.userId, source: "bearer" };
    return null;
  }

  // Session cookie.
  const sessionToken = getSessionCookie(request.headers.get("Cookie"));
  if (!sessionToken) return null;

  const db = getDb();
  const sessionHash = hashToken(sessionToken);
  const [session] = await db
    .select({
      userId: schema.sessions.userId,
      expiresAt: schema.sessions.expiresAt,
    })
    .from(schema.sessions)
    .where(eq(schema.sessions.tokenHash, sessionHash))
    .limit(1);

  if (!session) return null;
  if (session.expiresAt && session.expiresAt < new Date()) return null;
  return { userId: session.userId, source: "session" };
}
