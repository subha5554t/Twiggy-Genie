import { NextResponse } from "next/server";
import { currentUser } from "@/lib/current-user";
import { getDb, schema } from "@/db/client";
import { eq } from "drizzle-orm";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const user = await currentUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = getDb();
  const [row] = await db
    .select({
      email: schema.users.email,
      address: schema.profiles.address,
      city: schema.profiles.city,
      diet: schema.profiles.diet,
      allergens: schema.profiles.allergens,
      budget: schema.profiles.budget,
      lat: schema.profiles.lat,
      lng: schema.profiles.lng,
    })
    .from(schema.profiles)
    .innerJoin(schema.users, eq(schema.users.id, schema.profiles.userId))
    .where(eq(schema.profiles.userId, user.userId))
    .limit(1);
  if (!row) return NextResponse.json({ error: "Profile not found" }, { status: 404 });

  const { email, ...profile } = row;
  return NextResponse.json({ userId: user.userId, email, profile });
}
