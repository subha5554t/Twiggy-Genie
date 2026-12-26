import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq } from "drizzle-orm";
import { cityDefault } from "@/lib/rules";
import { HttpError } from "@/lib/http-error";
import type { Allergen, City, Diet } from "@/lib/rules";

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

function asCity(v: unknown): City {
  if (typeof v === "string" && VALID_CITIES.includes(v as City)) return v as City;
  throw new HttpError(400, "Invalid city");
}
function asDiet(v: unknown): Diet {
  if (typeof v === "string" && VALID_DIETS.includes(v as Diet)) return v as Diet;
  throw new HttpError(400, "Invalid diet");
}
function asAllergens(v: unknown): Allergen[] {
  if (!Array.isArray(v)) throw new HttpError(400, "allergens must be an array");
  return v
    .map((x) => (typeof x === "string" ? x : String(x)))
    .filter((a) => VALID_ALLERGENS.includes(a as Allergen)) as Allergen[];
}

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const [profile] = await db
    .select({
      address: schema.profiles.address,
      city: schema.profiles.city,
      diet: schema.profiles.diet,
      allergens: schema.profiles.allergens,
      budget: schema.profiles.budget,
      lat: schema.profiles.lat,
      lng: schema.profiles.lng,
    })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, user.userId))
    .limit(1);
  if (!profile) throw new HttpError(404, "Profile not found");
  return NextResponse.json({ userId: user.userId, profile });
}

export async function PUT(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  const b = body as Record<string, unknown>;

  const updates: Record<string, unknown> = {};
  if (b.address !== undefined) {
    if (typeof b.address !== "string") throw new HttpError(400, "address must be a string");
    updates.address = b.address;
  }
  if (b.city !== undefined) updates.city = asCity(b.city);
  if (b.diet !== undefined) updates.diet = asDiet(b.diet);
  if (b.allergens !== undefined) updates.allergens = asAllergens(b.allergens);
  if (b.budget !== undefined) {
    const n = Number(b.budget);
    if (!Number.isFinite(n) || n < 50 || n > 100_000) throw new HttpError(400, "budget must be 50-100000");
    updates.budget = n;
  }

  const db = getDb();
  if (updates.city) {
    const def = cityDefault(updates.city as City);
    updates.lat = def?.lat ?? 12.9716;
    updates.lng = def?.lng ?? 77.5946;
  }

  await db
    .update(schema.profiles)
    .set(updates)
    .where(eq(schema.profiles.userId, user.userId));

  const [profile] = await db
    .select({
      address: schema.profiles.address,
      city: schema.profiles.city,
      diet: schema.profiles.diet,
      allergens: schema.profiles.allergens,
      budget: schema.profiles.budget,
      lat: schema.profiles.lat,
      lng: schema.profiles.lng,
    })
    .from(schema.profiles)
    .where(eq(schema.profiles.userId, user.userId))
    .limit(1);
  return NextResponse.json({ userId: user.userId, profile });
}
