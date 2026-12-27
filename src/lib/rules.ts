/**
 * Pure, DB-free business rules shared by commerce services, the MCP server and
 * the Genie agent. Importable without a database connection.
 *
 * Allergens: normalises synonyms / Hinglish / plural / case (moongphali, kaju,
 * nuts, ...) before matching against the seven dataset tags.
 * Hours: Asia/Kolkata (UTC+5:30) with midnight wrap for overnight restaurants
 * (e.g. 18:00-02:00).
 */

import { createHash } from "node:crypto";

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";
export type City =
  | "Bengaluru"
  | "Mumbai"
  | "Delhi"
  | "Hyderabad"
  | "Chennai"
  | "Pune";
export type Allergen =
  | "peanut"
  | "tree_nut"
  | "dairy"
  | "gluten"
  | "egg"
  | "soy"
  | "shellfish";
export type VegType = "veg" | "egg" | "nonveg";

export interface DishLike {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
}

export interface RestaurantLike {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  openMinute: number;
  closeMinute: number;
  isOpen: boolean;
}

export interface CartLineLike {
  dishId: string;
  qty: number;
  unitPrice: number;
}

export interface CartHashInput {
  restaurantId: string;
  items: CartLineLike[];
  address: string;
  lat: number;
  lng: number;
}

export const HIGH_VALUE_THRESHOLD = 2000;
export const STANDARD_DELIVERY_FEE = 25;
export const HIGH_VALUE_DELIVERY_FEE = 50;
export const MAX_QTY_PER_LINE = 20;
export const DEFAULT_TRAVEL_SPEED_KMH = 20;

// IST = UTC + 5:30
const IST_OFFSET_MINUTES = 5 * 60 + 30;

/* -------------------------------------------------------------------------- */
// Diet
/* -------------------------------------------------------------------------- */

export const DIET_RANK: Record<Diet, number> = {
  nonveg: 1,
  eggetarian: 2,
  veg: 3,
  jain: 4,
};

export const DIET_LABEL: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-vegetarian",
};

export function dietAllows(
  diet: Diet,
  dish: Pick<DishLike, "vegType" | "jainFriendly">,
): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function dietaryBlockReason(
  diet: Diet,
  dish: Pick<DishLike, "vegType" | "jainFriendly">,
): string | null {
  if (dietAllows(diet, dish)) return null;
  if (diet === "jain") return "Not Jain-friendly";
  if (diet === "veg")
    return dish.vegType === "egg" ? "Contains egg" : "Not vegetarian";
  if (diet === "eggetarian") return "Not vegetarian or eggetarian";
  return "Does not fit your diet";
}

export function stricterDiet(a: Diet, b: Diet | null): Diet {
  if (!b) return a;
  return DIET_RANK[b] > DIET_RANK[a] ? b : a;
}

/* -------------------------------------------------------------------------- */
// Allergen normalisation
/* -------------------------------------------------------------------------- */

export const ALLERGEN_LABEL: Record<Allergen, string> = {
  peanut: "Peanut",
  tree_nut: "Tree nut",
  dairy: "Dairy",
  gluten: "Gluten",
  egg: "Egg",
  soy: "Soy",
  shellfish: "Shellfish",
};

const ALIASES: Record<string, Allergen> = {
  // peanut
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  moongphali: "peanut",
  "moong phali": "peanut",
  "p-nut": "peanut",
  // tree nut
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  nuts: "tree_nut",
  nut: "tree_nut",
  kaju: "tree_nut",
  cashew: "tree_nut",
  almond: "tree_nut",
  badam: "tree_nut",
  pista: "tree_nut",
  walnut: "tree_nut",
  akhrot: "tree_nut",
  // dairy
  dairy: "dairy",
  milk: "dairy",
  paneer: "dairy",
  cheese: "dairy",
  butter: "dairy",
  cream: "dairy",
  ghee: "dairy",
  curd: "dairy",
  dahi: "dairy",
  // gluten
  gluten: "gluten",
  wheat: "gluten",
  maida: "gluten",
  atta: "gluten",
  barley: "gluten",
  // egg
  egg: "egg",
  eggs: "egg",
  anda: "egg",
  // soy
  soy: "soy",
  soya: "soy",
  "soya bean": "soy",
  tofu: "soy",
  // shellfish
  shellfish: "shellfish",
  prawn: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
  lobster: "shellfish",
  fish: "shellfish",
};

function normaliseToken(token: string): Allergen | null {
  const key = token.trim().toLowerCase().replace(/\s+/g, " ");
  return ALIASES[key] ?? null;
}

/**
 * Normalise a list of free-text allergen inputs. Returns the recognised
 * allergens and any tokens that could not be mapped.
 */
export function normaliseAllergens(inputs: string[]): {
  ok: Allergen[];
  unknown: string[];
} {
  const seen = new Set<Allergen>();
  const ok: Allergen[] = [];
  const unknown: string[] = [];
  for (const raw of inputs) {
    const mapped = normaliseToken(raw);
    if (!mapped) {
      unknown.push(raw);
      continue;
    }
    if (!seen.has(mapped)) {
      seen.add(mapped);
      ok.push(mapped);
    }
  }
  return { ok, unknown };
}

export function allergenHits(
  allergens: readonly Allergen[],
  dish: Pick<DishLike, "allergens">,
): Allergen[] {
  return allergens.filter((allergen) => dish.allergens.includes(allergen));
}

export function dishIsSafe(
  dish: Pick<DishLike, "vegType" | "jainFriendly" | "allergens">,
  opts: {
    profile: { diet: Diet; allergens: Allergen[] };
    queryDiet?: Diet | null;
    extraAllergens?: readonly Allergen[];
  },
): boolean {
  if (!dietAllows(stricterDiet(opts.profile.diet, opts.queryDiet ?? null), dish))
    return false;
  const avoid = new Set<Allergen>([
    ...opts.profile.allergens,
    ...(opts.extraAllergens ?? []),
  ]);
  return dish.allergens.every((a) => !avoid.has(a as Allergen));
}

/* -------------------------------------------------------------------------- */
// Opening hours (Asia/Kolkata, midnight wrap)
/* -------------------------------------------------------------------------- */

/** Minutes since midnight in Asia/Kolkata for the given instant. */
export function istMinutesAt(instant: Date): number {
  const ms = instant.getTime() + IST_OFFSET_MINUTES * 60 * 1000;
  const d = new Date(ms);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** Default opening minute for Twiggy kitchens (10:00 AM IST). */
export const DEFAULT_OPEN_MINUTE = 600;

/** True when the current IST time is before the default kitchen opening time. */
export function isBeforeOpeningHours(now: Date = new Date()): boolean {
  return istMinutesAt(now) < DEFAULT_OPEN_MINUTE;
}

/** Human-readable opening time, e.g. "10:00 AM". */
export function openingTimeString(): string {
  const h = Math.floor(DEFAULT_OPEN_MINUTE / 60);
  const m = DEFAULT_OPEN_MINUTE % 60;
  return `${h}:${m.toString().padStart(2, "0")} AM`;
}

export function isRestaurantOpen(
  restaurant: Pick<
    RestaurantLike,
    "isOpen" | "openMinute" | "closeMinute"
  >,
  now: Date = new Date(),
): boolean {
  if (!restaurant.isOpen) return false;
  const m = istMinutesAt(now);
  const { openMinute, closeMinute } = restaurant;
  if (closeMinute > openMinute) {
    // Same-day window, e.g. 10:00-23:00
    return m >= openMinute && m < closeMinute;
  }
  // Overnight window, e.g. 18:00-02:00 (closeMinute <= openMinute wraps)
  return m >= openMinute || m < closeMinute;
}

/* -------------------------------------------------------------------------- */
// Distance / ETA
/* -------------------------------------------------------------------------- */

/** Haversine distance in km between two lat/lng points. */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const R = 6371; // earth radius, km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Travel minutes for a distance at a given speed (km/h). */
export function travelMinutes(distanceKm: number, speedKmh: number): number {
  if (speedKmh <= 0) return 0;
  return (distanceKm / speedKmh) * 60;
}

/**
 * ETA in minutes for a set of dishes from one restaurant to a user location.
 * ETA = max(prep minutes across items) + travel(restaurant -> user).
 * Zero items => 0.
 */
export function etaMinutes(
  dishes: DishLike[],
  userLat: number,
  userLng: number,
  restaurantLat: number,
  restaurantLng: number,
  speedKmh: number = DEFAULT_TRAVEL_SPEED_KMH,
): number {
  if (dishes.length === 0) return 0;
  const distance = haversineKm(restaurantLat, restaurantLng, userLat, userLng);
  const prep = Math.max(...dishes.map((d) => d.prepMinutes));
  return Math.ceil(prep + travelMinutes(distance, speedKmh));
}

/* -------------------------------------------------------------------------- */
// Totals / delivery fee / high-value gate
/* -------------------------------------------------------------------------- */

export function getDeliveryFee(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= HIGH_VALUE_THRESHOLD
    ? HIGH_VALUE_DELIVERY_FEE
    : STANDARD_DELIVERY_FEE;
}

export function calculateTotals(subtotal: number): {
  deliveryFee: number;
  total: number;
  highValue: boolean;
} {
  const deliveryFee = getDeliveryFee(subtotal);
  const total = subtotal + deliveryFee;
  return { deliveryFee, total, highValue: total >= HIGH_VALUE_THRESHOLD };
}

export function isHighValue(total: number): boolean {
  return total >= HIGH_VALUE_THRESHOLD;
}

/* -------------------------------------------------------------------------- */
// Cart hash (stable under item order; changes with qty, price, address)
/* -------------------------------------------------------------------------- */

export function cartHash(input: CartHashInput): string {
  const items = [...input.items].sort((a, b) =>
    a.dishId < b.dishId ? -1 : a.dishId > b.dishId ? 1 : 0,
  );
  const payload = JSON.stringify({
    restaurantId: input.restaurantId,
    items: items.map((i) => ({ dishId: i.dishId, qty: i.qty, unitPrice: i.unitPrice })),
    address: input.address,
    lat: input.lat,
    lng: input.lng,
  });
  return createHash("sha256").update(payload).digest("hex");
}

/* -------------------------------------------------------------------------- */
// City default coordinates (used when a profile has no address yet)
/* -------------------------------------------------------------------------- */

export interface CityDefault {
  city: string;
  lat: number;
  lng: number;
}

export const CITY_DEFAULTS: ReadonlyArray<CityDefault> = [
  { city: "Bengaluru", lat: 12.9716, lng: 77.5946 },
  { city: "Mumbai", lat: 19.076, lng: 72.8777 },
  { city: "Delhi", lat: 28.6139, lng: 77.209 },
  { city: "Hyderabad", lat: 17.385, lng: 78.4867 },
  { city: "Chennai", lat: 13.0827, lng: 80.2707 },
  { city: "Pune", lat: 18.5204, lng: 73.8567 },
];

export function cityDefault(city: string): CityDefault | undefined {
  return CITY_DEFAULTS.find((c) => c.city.toLowerCase() === city.toLowerCase());
}

/** Clamp a quantity to 0..MAX_QTY_PER_LINE. Non-finite => 0. */
export function clampQty(qty: number): number {
  if (!Number.isFinite(qty)) return 0;
  return Math.min(MAX_QTY_PER_LINE, Math.max(0, Math.trunc(qty)));
}
