import { config } from "dotenv";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

config();
import * as schema from "./schema";
import { getDb } from "./client";

type RawRestaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};

type RawDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

function loadDataset(dir: string) {
  const restaurants = JSON.parse(
    readFileSync(join(dir, "restaurants.json"), "utf8"),
  ) as RawRestaurant[];
  const dishes = JSON.parse(
    readFileSync(join(dir, "dishes.json"), "utf8"),
  ) as RawDish[];
  const intents = JSON.parse(
    readFileSync(join(dir, "intents.json"), "utf8"),
  );
  return { restaurants, dishes, intents };
}

function hhmmToMinutes(hhmm: string): { open: number; close: number } {
  const [openStr, closeStr] = hhmm.split("-");
  return { open: minutes(openStr), close: minutes(closeStr) };
}

function minutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

/** Idempotent seed. Running twice changes nothing. */
export async function seed(options: {
  datasetDir: string;
  reset?: boolean;
}) {
  const db = getDb();
  const { restaurants, dishes, intents } = loadDataset(options.datasetDir);

  if (options.reset) {
    // Delete dependent rows first so dish/restaurant deletes cascade cleanly.
    await db.delete(schema.orderEvents);
    await db.delete(schema.orderItems);
    await db.delete(schema.orders);
    await db.delete(schema.confirmations);
    await db.delete(schema.cartItems);
    await db.delete(schema.carts);
    await db.delete(schema.dishes);
    await db.delete(schema.restaurants);
  }

  // Restaurants: explicit field mapping (never set the raw dataset object).
  for (const r of restaurants) {
    const { open, close } = hhmmToMinutes(r.open_hours);
    await db
      .insert(schema.restaurants)
      .values({
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openMinute: open,
        closeMinute: close,
        isOpen: r.is_open,
        priceBand: r.price_band,
      })
      .onConflictDoUpdate({
        target: schema.restaurants.id,
        set: {
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating,
          openMinute: open,
          closeMinute: close,
          isOpen: r.is_open,
          priceBand: r.price_band,
        },
      })
      .execute();
  }

  // Dishes: on-conflict do nothing so a second run changes nothing.
  await db
    .insert(schema.dishes)
    .values(
      dishes.map((d) => ({
        id: d.id,
        restaurantId: d.restaurant_id,
        name: d.name,
        vegType: d.veg_type,
        jainFriendly: d.jain_friendly,
        spiceLevel: d.spice_level,
        allergens: d.allergens ?? [],
        price: d.price,
        prepMinutes: d.prep_minutes,
        rating: d.rating,
      })),
    )
    .onConflictDoNothing()
    .execute();

  const summary = {
    restaurants: restaurants.length,
    dishes: dishes.length,
    intents: intents.length,
    closedRestaurants: restaurants.filter((r) => !r.is_open).length,
  };
  // Keep stdout only; do not write seed-summary.json to the project root.
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

// ESM entrypoint check (no require.main).
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  seed({ datasetDir: join(process.cwd(), "data/dataset"), reset: true })
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
