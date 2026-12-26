/**
 * Web auth: email/password signup and login. Creates a user, a profile and a
 * session. Returns the opaque session token (to be set as an httpOnly cookie
 * by the route).
 */

import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { hashPassword, hashToken, randomToken, verifyPassword } from "@/lib/auth";
import { cityDefault } from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, City, Diet } from "@/lib/rules";

const DEFAULT_CITY: City = "Bengaluru";
const DEFAULT_DIET: Diet = "veg";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const VALID_DIETS: ReadonlyArray<Diet> = ["veg", "jain", "eggetarian", "nonveg"];
const VALID_ALLERGENS: ReadonlyArray<Allergen> = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "egg",
  "soy",
  "shellfish",
];

const VALID_CITIES: ReadonlyArray<City> = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
];

export interface AuthResult {
  userId: string;
  email: string;
  sessionToken: string;
}

function normalizeDiet(diet?: string): Diet {
  if (VALID_DIETS.includes(diet as Diet)) return diet as Diet;
  return DEFAULT_DIET;
}

function normalizeCity(city?: string): City {
  if (VALID_CITIES.includes(city as City)) return city as City;
  return DEFAULT_CITY;
}

function normalizeAllergens(input?: unknown): Allergen[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((v) => (typeof v === "string" ? v : String(v)))
    .filter((a) => VALID_ALLERGENS.includes(a as Allergen)) as Allergen[];
}

function normalizeBudget(input?: unknown): number {
  const n = Number(input);
  return Number.isFinite(n) && n >= 50 && n <= 100_000 ? n : 500;
}

async function ensureProfile(
  db: ReturnType<typeof getDb>,
  userId: string,
  opts: {
    city: City;
    diet: Diet;
    allergens: Allergen[];
    budget: number;
    address?: string;
  },
) {
  const def = cityDefault(opts.city);
  await db.insert(schema.profiles).values({
    userId,
    address: opts.address ?? `${opts.city} (default)`,
    lat: def?.lat ?? 12.9716,
    lng: def?.lng ?? 77.5946,
    city: opts.city,
    diet: opts.diet,
    allergens: opts.allergens,
    budget: opts.budget,
  });
}

export async function signup(opts: {
  email: string;
  password: string;
  city?: string;
  diet?: string;
  allergens?: unknown;
  budget?: unknown;
  address?: string;
}): Promise<AuthResult> {
  const email = typeof opts.email === "string" ? opts.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "Enter a valid email address");
  }
  if (typeof opts.password !== "string" || opts.password.length < 8) {
    throw new HttpError(400, "Password must be at least 8 characters long");
  }

  const db = getDb();
  const city = normalizeCity((opts.city ?? DEFAULT_CITY) as string);
  const diet = normalizeDiet(opts.diet);
  const allergens = normalizeAllergens(opts.allergens);
  const budget = normalizeBudget(opts.budget);

  const existing = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (existing.length > 0) {
    throw new HttpError(409, "Email already registered");
  }

  const { salt, hash } = hashPassword(opts.password);
  const [user] = await db
    .insert(schema.users)
    .values({ email, passwordHash: `${salt}.$${hash}` })
    .returning({ id: schema.users.id });

  await ensureProfile(db, user.id, { city, diet, allergens, budget, address: opts.address });

  const sessionToken = await createSession(db, user.id);
  return { userId: user.id, email, sessionToken };
}

export async function login(opts: {
  email: string;
  password: string;
}): Promise<AuthResult> {
  const email = typeof opts.email === "string" ? opts.email.trim().toLowerCase() : "";
  if (!email || typeof opts.password !== "string" || opts.password.length === 0) {
    throw new HttpError(401, "Invalid email or password");
  }
  const db = getDb();
  const [user] = await db
    .select({
      id: schema.users.id,
      email: schema.users.email,
      passwordHash: schema.users.passwordHash,
    })
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (!user) {
    throw new HttpError(401, "Invalid email or password");
  }

  const [salt, hash] = user.passwordHash.split(".$");
  if (!salt || !hash) {
    throw new HttpError(401, "Invalid email or password");
  }

  const ok = await verifyPassword(opts.password, { salt, hash });
  if (!ok) {
    throw new HttpError(401, "Invalid email or password");
  }

  const sessionToken = await createSession(db, user.id);
  return { userId: user.id, email: user.email, sessionToken };
}

async function createSession(db: ReturnType<typeof getDb>, userId: string) {
  const token = randomToken();
  const tokenHash = hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(schema.sessions).values({
    userId,
    tokenHash,
    expiresAt,
  });
  return token;
}
