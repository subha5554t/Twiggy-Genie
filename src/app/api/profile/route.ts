import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq } from "drizzle-orm";
import { cityDefault, normaliseAllergens } from "@/lib/rules";
import { HttpError, httpStatus } from "@/lib/http-error";
import type { Allergen, City, Diet } from "@/lib/rules";

const VALID_DIETS: ReadonlyArray<Diet> = ["veg", "jain", "eggetarian", "nonveg"];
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
  const inputs = v.map((x) => (typeof x === "string" ? x : String(x)));
  const { ok, unknown } = normaliseAllergens(inputs);
  if (unknown.length > 0) {
    throw new HttpError(400, `Unknown allergen(s): ${unknown.join(", ")}`);
  }
  return Array.from(new Set(ok));
}

function profileFields() {
  return {
    address: schema.profiles.address,
    city: schema.profiles.city,
    diet: schema.profiles.diet,
    allergens: schema.profiles.allergens,
    budget: schema.profiles.budget,
    lat: schema.profiles.lat,
    lng: schema.profiles.lng,
  };
}

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const db = getDb();
    const [profile] = await db
      .select(profileFields())
      .from(schema.profiles)
      .where(eq(schema.profiles.userId, user.userId))
      .limit(1);
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    return NextResponse.json({ userId: user.userId, profile });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Profile fetch failed" },
      { status },
    );
  }
}

export async function PUT(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      throw new HttpError(400, "Invalid JSON");
    }
    if (!body || typeof body !== "object") {
      throw new HttpError(400, "Request body must be a JSON object");
    }
    const b = body as Record<string, unknown>;

    const updates: Record<string, unknown> = {};
    if (b.address !== undefined) {
      if (typeof b.address !== "string" || b.address.trim() === "") {
        throw new HttpError(400, "address must be a non-empty string");
      }
      updates.address = b.address.trim();
    }
    if (b.city !== undefined) updates.city = asCity(b.city);
    if (b.diet !== undefined) updates.diet = asDiet(b.diet);
    if (b.allergens !== undefined) updates.allergens = asAllergens(b.allergens);
    if (b.budget !== undefined) {
      const n = Number(b.budget);
      if (!Number.isFinite(n) || n < 50 || n > 100_000) {
        throw new HttpError(400, "budget must be 50-100000");
      }
      updates.budget = Math.round(n);
    }
    if (Object.keys(updates).length === 0) {
      throw new HttpError(400, "No profile fields to update");
    }

    const db = getDb();
    if (updates.city) {
      const def = cityDefault(updates.city as City);
      updates.lat = def?.lat ?? 12.9716;
      updates.lng = def?.lng ?? 77.5946;
    }
    updates.updatedAt = new Date();

    const updated = await db
      .update(schema.profiles)
      .set(updates)
      .where(eq(schema.profiles.userId, user.userId))
      .returning(profileFields());
    const profile = updated[0];
    if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });
    return NextResponse.json({ userId: user.userId, profile });
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Profile update failed" },
      { status },
    );
  }
}
