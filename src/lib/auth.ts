/**
 * Auth primitives: password hashing (scrypt, no extra dependency) and opaque
 * token generation/hashing. All hashes stored in DB; raw tokens are only ever
 * returned to the caller once (at signup/login/eval-token time).
 */

import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_SALT_LEN = 16;

export function randomToken(): string {
  return randomBytes(32).toString("hex");
}

/** SHA-256 hash of an opaque bearer/session token (we never store raw tokens). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export interface PasswordHash {
  hash: string;
  salt: string;
}

/** scrypt password hash. Returns { salt, hash } as hex strings. */
export function hashPassword(password: string): PasswordHash {
  const salt = randomBytes(SCRYPT_SALT_LEN).toString("hex");
  const key = scryptSync(password, Buffer.from(salt, "hex"), SCRYPT_KEYLEN);
  return { salt, hash: key.toString("hex") };
}

/** Verify a password against a stored { salt, hash }. Constant-time compare. */
export async function verifyPassword(
  password: string,
  stored: PasswordHash,
): Promise<boolean> {
  const key = scryptSync(
    password,
    Buffer.from(stored.salt, "hex"),
    SCRYPT_KEYLEN,
  );
  const expected = Buffer.from(stored.hash, "hex");
  const actual = Buffer.from(key);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
