/**
 * Session cookie helpers. The session cookie holds an opaque random token
 * (never the user ID). The server looks up the hashed token in `sessions`.
 */

export const SESSION_COOKIE = "twiggy_session";
/** 30 days. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function isProd(): boolean {
  return process.env.NODE_ENV === "production";
}

export function setSessionCookie(headers: Headers, token: string): void {
  headers.set(
    "Set-Cookie",
    `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${
      isProd() ? "; Secure" : ""
    }; Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  );
}

export function clearSessionCookie(headers: Headers): void {
  headers.set(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax${
      isProd() ? "; Secure" : ""
    }; Max-Age=0`,
  );
}

export function getSessionCookie(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(
    /(?:^|;\s*)twiggy_session=([^;]+)/,
  );
  return match ? match[1] : null;
}
