/**
 * Eval-token issuance: POST /api/eval/token creates a fresh user + profile and
 * returns a single-use bearer API token ({ token }). The same bearer token is
 * used for the /mcp server and for authenticated REST calls.
 */

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { hashPassword, hashToken, randomToken } from "@/lib/auth";
import { cityDefault, normaliseAllergens } from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, City, Diet } from "@/lib/rules";

const DEFAULT_CITY: City = "Bengaluru";
const DEFAULT_DIET: Diet = "veg";
const API_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const MAX_ACTIVE_USER_TOKENS = 20;

const VALID_DIETS: ReadonlyArray<Diet> = ["veg", "jain", "eggetarian", "nonveg"];
const VALID_CITIES: ReadonlyArray<City> = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
];

export interface EvalTokenResult {
  token: string;
  userId: string;
}

function normalizeDiet(diet?: string): Diet {
  if (VALID_DIETS.includes(diet as Diet)) return diet as Diet;
  return DEFAULT_DIET;
}

function normalizeCity(city?: string): City {
  if (VALID_CITIES.includes(city as City)) return city as City;
  return DEFAULT_CITY;
}

function normalizeBudget(input?: unknown): number {
  if (input === undefined || input === null || input === "") return 500;
  const n = Number(input);
  if (!Number.isFinite(n)) return 500;
  return Math.min(100_000, Math.max(50, n));
}

export function validateEvalInput(body: unknown): {
  ok: true;
  diet: Diet;
  allergens: Allergen[];
  city: City;
  budget: number;
} | { ok: false; reason: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, reason: "Request body must be a JSON object" };
  }
  const b = body as Record<string, unknown>;

  const diet = normalizeDiet(typeof b.diet === "string" ? b.diet : undefined);
  const city = normalizeCity(typeof b.city === "string" ? b.city : undefined);
  const budget = normalizeBudget(b.budget);

  const allergensInput = b.allergens;
  let allergens: Allergen[] = [];
  let unknown: string[] = [];
  if (Array.isArray(allergensInput)) {
    const normalised = normaliseAllergens(
      allergensInput.map((v) => (typeof v === "string" ? v : String(v))),
    );
    allergens = normalised.ok;
    unknown = normalised.unknown;
  } else if (allergensInput !== undefined && allergensInput !== null) {
    return { ok: false, reason: "allergens must be an array" };
  }

  if (unknown.length > 0) {
    return {
      ok: false,
      reason: `Unknown allergen(s): ${unknown.join(", ")}`,
    };
  }

  return { ok: true, diet, allergens, city, budget };
}

export async function createEvalToken(body: unknown): Promise<EvalTokenResult> {
  const validated = validateEvalInput(body);
  if (!validated.ok) {
    throw new HttpError(400, validated.reason);
  }
  const { diet, allergens, city, budget } = validated;

  const db = getDb();
  const email = `eval-${randomToken().slice(0, 12)}@twiggy.local`;
  const { hash } = hashPassword(randomToken()); // unusable password; bearer token is the credential

  const [user] = await db
    .insert(schema.users)
    .values({ email, passwordHash: hash })
    .returning({ id: schema.users.id });

  const def = cityDefault(city);
  await db.insert(schema.profiles).values({
    userId: user.id,
    address: `${city} (default)`,
    lat: def?.lat ?? 12.9716,
    lng: def?.lng ?? 77.5946,
    city,
    diet,
    allergens,
    budget,
  });

  const token = randomToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + API_TOKEN_TTL_MS);
  await db.insert(schema.apiTokens).values({
    userId: user.id,
    tokenHash,
    label: "eval",
    expiresAt,
  });

  return { token, userId: user.id };
}

export interface UserTokenResult {
  token: string;
  expiresAt: string;
}

/**
 * Mint a personal bearer token for an already authenticated user. Only the
 * SHA-256 hash is stored; the plaintext token is returned once.
 */
export async function createUserApiToken(userId: string): Promise<UserTokenResult> {
  const db = getDb();
  const now = new Date();
  const existing = await db
    .select({ expiresAt: schema.apiTokens.expiresAt })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.userId, userId));
  const active = existing.filter((row) => !row.expiresAt || row.expiresAt > now).length;
  if (active >= MAX_ACTIVE_USER_TOKENS) {
    throw new HttpError(
      429,
      `You already have ${MAX_ACTIVE_USER_TOKENS} active tokens. Reuse an existing token or wait for one to expire.`,
    );
  }

  const token = randomToken();
  const expiresAt = new Date(now.getTime() + API_TOKEN_TTL_MS);
  await db.insert(schema.apiTokens).values({
    userId,
    tokenHash: hashToken(token),
    label: "connect",
    expiresAt,
  });
  return { token, expiresAt: expiresAt.toISOString() };
}

/** Verify a bearer API token. Returns { userId } or null if invalid/expired. */
export async function verifyApiToken(
  token: string,
): Promise<{ userId: string } | null> {
  const db = getDb();
  const tokenHash = hashToken(token);
  const [row] = await db
    .select({
      userId: schema.apiTokens.userId,
      expiresAt: schema.apiTokens.expiresAt,
    })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.tokenHash, tokenHash))
    .limit(1);
  if (!row) return null;
  if (row.expiresAt && row.expiresAt < new Date()) return null;
  return { userId: row.userId };
}
