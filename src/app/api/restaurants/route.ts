import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { searchRestaurants } from "@/services/catalog.service";
import { httpStatus } from "@/lib/http-error";
import { normaliseAllergens } from "@/lib/rules";
import type { Allergen, Diet } from "@/lib/rules";

const VALID_DIETS: ReadonlyArray<Diet> = ["veg", "jain", "eggetarian", "nonveg"];

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const city = searchParams.get("city") || "";
  const lat = Number(searchParams.get("lat") || "0");
  const lng = Number(searchParams.get("lng") || "0");
  const cuisine = searchParams.get("cuisine") || undefined;
  const dish = searchParams.get("dish") || undefined;
  const dietParam = searchParams.get("diet");
  if (dietParam && !VALID_DIETS.includes(dietParam as Diet)) {
    return NextResponse.json({ error: "Invalid diet" }, { status: 400 });
  }
  const diet: Diet | null = dietParam ? (dietParam as Diet) : null;
  const allergensParam = searchParams.get("allergens") || "";
  const tokens = allergensParam
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const normalised = normaliseAllergens(tokens);
  if (normalised.unknown.length > 0) {
    return NextResponse.json(
      { error: `Unknown allergen(s): ${normalised.unknown.join(", ")}` },
      { status: 400 },
    );
  }
  const allergens: Allergen[] = normalised.ok;
  const maxPrice = searchParams.get("maxPrice")
    ? Number(searchParams.get("maxPrice"))
    : undefined;
  const minRating = searchParams.get("minRating")
    ? Number(searchParams.get("minRating"))
    : undefined;
  const maxEta = searchParams.get("maxEta")
    ? Number(searchParams.get("maxEta"))
    : undefined;
  const minSpice = searchParams.get("minSpice")
    ? Number(searchParams.get("minSpice"))
    : undefined;
  const maxSpice = searchParams.get("maxSpice")
    ? Number(searchParams.get("maxSpice"))
    : undefined;
  const openOnly = searchParams.get("openOnly") === "true";
  const orderByParam = searchParams.get("orderBy");
  const orderBy:
    | "rating"
    | "eta"
    | "price"
    | undefined = orderByParam === "rating" || orderByParam === "eta" || orderByParam === "price" ? orderByParam : undefined;
  const limit = searchParams.get("limit") ? Number(searchParams.get("limit")) : undefined;

  try {
    const result = await searchRestaurants({
      userId: user.userId,
      city,
      lat,
      lng,
      cuisine,
      dish,
      diet,
      allergens,
      maxPrice,
      minRating,
      maxEta,
      minSpice,
      maxSpice,
      openOnly,
      orderBy,
      limit,
    });
    return NextResponse.json(result);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Search failed" },
      { status },
    );
  }
}
