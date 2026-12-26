import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getMenu } from "@/services/catalog.service";
import { httpStatus } from "@/lib/http-error";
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
  const diet: Diet | null =
    dietParam && VALID_DIETS.includes(dietParam as Diet)
      ? (dietParam as Diet)
      : null;
  const allergensParam = searchParams.get("allergens") || "";
  const VALID_ALLERGENS: ReadonlyArray<Allergen> = [
    "peanut",
    "tree_nut",
    "dairy",
    "gluten",
    "egg",
    "soy",
    "shellfish",
  ];
  const allergens: Allergen[] = allergensParam
    .split(",")
    .filter((a): a is Allergen => VALID_ALLERGENS.includes(a as Allergen));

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
