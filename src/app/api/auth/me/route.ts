import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq } from "drizzle-orm";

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
  if (!profile) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

  return NextResponse.json({ userId: user.userId, profile });
}
