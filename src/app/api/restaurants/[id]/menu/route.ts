import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getMenu } from "@/services/catalog.service";
import { httpStatus } from "@/lib/http-error";
import { normaliseAllergens } from "@/lib/rules";
import type { Allergen, Diet } from "@/lib/rules";

const VALID_DIETS: ReadonlyArray<Diet> = ["veg", "jain", "eggetarian", "nonveg"];

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const { searchParams } = new URL(req.url);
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

  try {
    const result = await getMenu({
      userId: user.userId,
      restaurantId: id,
      diet,
      allergens,
    });
    return NextResponse.json(result);
  } catch (e) {
    const status = httpStatus(e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Menu failed" },
      { status },
    );
  }
}
