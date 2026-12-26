import type { Dish, Order, OrderItem, Profile } from "./types";

/**
 * Frontend demo catalogue. These are not dataset IDs. When the commerce API is
 * wired in, replace this module with responses from the shared contract.
 */
export const DISHES: Dish[] = [
  {
    id: "demo-dosa",
    name: "Gunpowder Masala Dosa",
    restaurantId: "filter-room",
    restaurantName: "The Filter Room",
    area: "Indiranagar",
    city: "Bengaluru",
    cuisine: "South Indian",
    price: 185,
    etaMinutes: 22,
    spice: 3,
    spiceLabel: "Medium-high",
    vegType: "veg",
    jainFriendly: false,
    allergens: [],
    image: "/images/dosa.webp",
    rating: 4.6,
    tags: ["spicy", "dosa", "south indian", "lunch", "breakfast"],
  },
  {
    id: "demo-paneer-roll",
    name: "Fiery Paneer Tikka Kathi Roll",
    restaurantId: "nizam-street",
    restaurantName: "Nizam Street Kitchen",
    area: "Koramangala",
    city: "Bengaluru",
    cuisine: "North Indian",
    price: 240,
    etaMinutes: 25,
    spice: 4,
    spiceLabel: "High",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["dairy", "gluten"],
    image: "/images/paneer-roll.webp",
    rating: 4.5,
    tags: ["spicy", "roll", "paneer", "high-protein", "lunch"],
  },
  {
    id: "demo-biryani",
    name: "Hyderabadi Subz Dum Biryani",
    restaurantId: "nizam-street",
    restaurantName: "Nizam Street Kitchen",
    area: "Koramangala",
    city: "Bengaluru",
    cuisine: "Hyderabadi",
    price: 320,
    etaMinutes: 34,
    spice: 3,
    spiceLabel: "Medium",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["dairy"],
    image: "/images/biryani.webp",
    rating: 4.7,
    tags: ["biryani", "hyderabadi", "dum", "lunch", "dinner", "group"],
  },
  {
    id: "demo-salan",
    name: "Mirchi Ka Salan & Raita",
    restaurantId: "nizam-street",
    restaurantName: "Nizam Street Kitchen",
    area: "Koramangala",
    city: "Bengaluru",
    cuisine: "Hyderabadi",
    price: 80,
    etaMinutes: 20,
    spice: 2,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["dairy", "gluten"],
    rating: 4.5,
    tags: ["salan", "raita", "side", "biryani", "group"],
  },
  {
    id: "demo-misal",
    name: "Kolhapuri Misal Pav",
    restaurantId: "deccan-spice",
    restaurantName: "Deccan Spice Co.",
    area: "Domlur",
    city: "Bengaluru",
    cuisine: "Maharashtrian",
    price: 165,
    etaMinutes: 28,
    spice: 5,
    spiceLabel: "Extra spicy",
    vegType: "veg",
    jainFriendly: false,
    allergens: ["gluten"],
    image: "/images/misal-pav.webp",
    rating: 4.4,
    tags: ["spicy", "misal", "pav", "extra spicy", "lunch"],
  },
  {
    id: "demo-dal-khichdi",
    name: "Ghar Jaisa Dal Khichdi",
    restaurantId: "ghar-ka-tadka",
    restaurantName: "Ghar Ka Tadka",
    area: "HSR Layout",
    city: "Bengaluru",
    cuisine: "North Indian",
    price: 145,
    etaMinutes: 24,
    spice: 1,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    image: "/images/food-spread.webp",
    rating: 4.5,
    tags: ["mild", "comfort", "khichdi", "dal", "ghar jaisa", "lunch"],
  },
  {
    id: "demo-masala-curd",
    name: "Masala Curd",
    restaurantId: "ghar-ka-tadka",
    restaurantName: "Ghar Ka Tadka",
    area: "HSR Layout",
    city: "Bengaluru",
    cuisine: "North Indian",
    price: 35,
    etaMinutes: 20,
    spice: 0,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    rating: 4.3,
    tags: ["mild", "curd", "dahi", "side"],
  },
  {
    id: "demo-roasted-papad",
    name: "Roasted Papad",
    restaurantId: "ghar-ka-tadka",
    restaurantName: "Ghar Ka Tadka",
    area: "HSR Layout",
    city: "Bengaluru",
    cuisine: "North Indian",
    price: 30,
    etaMinutes: 20,
    spice: 0,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: [],
    rating: 4.2,
    tags: ["mild", "papad", "side"],
  },
  {
    id: "demo-coffee",
    name: "Madras Filter Coffee",
    restaurantId: "filter-room",
    restaurantName: "The Filter Room",
    area: "Indiranagar",
    city: "Bengaluru",
    cuisine: "South Indian",
    price: 65,
    etaMinutes: 18,
    spice: 0,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    rating: 4.7,
    tags: ["drink", "coffee", "mild", "south indian"],
  },
  {
    id: "demo-mint-chaas",
    name: "Mint Chaas",
    restaurantId: "nizam-street",
    restaurantName: "Nizam Street Kitchen",
    area: "Koramangala",
    city: "Bengaluru",
    cuisine: "North Indian",
    price: 25,
    etaMinutes: 20,
    spice: 0,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    rating: 4.3,
    tags: ["drink", "chaas", "mild"],
  },
  {
    id: "demo-solkadhi",
    name: "Solkadhi",
    restaurantId: "deccan-spice",
    restaurantName: "Deccan Spice Co.",
    area: "Domlur",
    city: "Bengaluru",
    cuisine: "Maharashtrian",
    price: 35,
    etaMinutes: 20,
    spice: 0,
    spiceLabel: "Mild",
    vegType: "veg",
    jainFriendly: true,
    allergens: ["dairy"],
    rating: 4.4,
    tags: ["drink", "solkadhi", "mild"],
  },
];

export const DISH_MAP: Readonly<Record<string, Dish>> = Object.fromEntries(
  DISHES.map((dish) => [dish.id, dish]),
);

export const CITY_DISHES: ReadonlyArray<{
  id: string;
  name: string;
  shortName: string;
  city: string;
  image: string;
  alt: string;
  className: string;
}> = [
  {
    id: "city-dosa",
    name: "Gunpowder Masala Dosa",
    shortName: "Masala Dosa",
    city: "Bengaluru",
    image: "/images/dosa.webp",
    alt: "Gunpowder masala dosa served with chutney and sambar",
    className: "order-1 col-span-7 md:col-span-5 md:order-1",
  },
  {
    id: "city-vada",
    name: "Batata Vada Pav",
    shortName: "Vada Pav",
    city: "Mumbai",
    image: "/images/vada-pav.webp",
    alt: "Batata vada pav with green chutney",
    className: "order-2 col-span-5 md:col-span-3 md:order-2",
  },
  {
    id: "city-biryani",
    name: "Subz Dum Biryani",
    shortName: "Dum Biryani",
    city: "Hyderabad",
    image: "/images/biryani.webp",
    alt: "Vegetable dum biryani in a handi",
    className: "order-4 col-span-7 mt-xs md:mt-0 md:col-span-4 md:order-3",
  },
  {
    id: "city-chole",
    name: "Pindi Chole Bhature",
    shortName: "Chole Bhature",
    city: "Delhi",
    image: "/images/chole-bhature.webp",
    alt: "Pindi chole bhature with onion and lime",
    className: "order-5 hidden md:flex md:col-span-4 md:order-4 md:mt-sm",
  },
  {
    id: "city-paneer",
    name: "Paneer Tikka Kathi Roll",
    shortName: "Paneer Roll",
    city: "Chennai",
    image: "/images/paneer-roll.webp",
    alt: "Charred paneer tikka kathi roll",
    className: "order-6 hidden md:flex md:col-span-5 md:order-5 md:mt-sm",
  },
  {
    id: "city-misal",
    name: "Puneri Misal Pav",
    shortName: "Misal Pav",
    city: "Pune",
    image: "/images/misal-pav.webp",
    alt: "Spicy Puneri misal pav with farsan and lime",
    className: "order-3 col-span-5 mt-xs md:mt-0 md:col-span-3 md:order-6",
  },
];

export const DEFAULT_PROFILE: Profile = {
  address: "42, 12th Main Road, HAL 2nd Stage, Indiranagar",
  city: "Bengaluru",
  diet: "veg",
  allergens: ["peanut"],
  budget: 350,
};

export const SEED_QUERY =
  "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian";

export const SEED_RESULTS = ["demo-dosa", "demo-paneer-roll", "demo-misal"];

export function makeOrderItem(dish: Dish, qty: number): OrderItem {
  return {
    dishId: dish.id,
    name: dish.name,
    qty,
    unitPrice: dish.price,
    vegType: dish.vegType,
    allergens: [...dish.allergens],
    jainFriendly: dish.jainFriendly,
    image: dish.image,
  };
}

function snapshotItems(items: Array<[string, number]>): OrderItem[] {
  return items.map(([dishId, qty]) => {
    const dish = DISH_MAP[dishId];
    if (!dish) throw new Error(`Unknown fixture dish: ${dishId}`);
    return makeOrderItem(dish, qty);
  });
}

function sumSubtotal(items: OrderItem[]): number {
  return items.reduce((sum, item) => sum + item.unitPrice * item.qty, 0);
}

function makeOrder(
  id: string,
  placedAt: number,
  etaMinutes: number,
  dishLines: Array<[string, number]>,
  overrides: Partial<Order> = {},
): Order {
  const items = snapshotItems(dishLines);
  const first = DISH_MAP[dishLines[0][0]];
  const subtotal = sumSubtotal(items);
  const deliveryFee = subtotal >= 2000 ? 50 : 25;
  return {
    id,
    restaurantId: first.restaurantId,
    restaurantName: first.restaurantName,
    area: first.area,
    city: first.city,
    items,
    subtotal,
    deliveryFee,
    total: subtotal + deliveryFee,
    address: DEFAULT_PROFILE.address,
    etaMinutes,
    placedAt,
    expectedAt: placedAt + etaMinutes * 60_000,
    ...overrides,
  };
}

/** Builds the demo history, including one live order so tracking has content. */
export function createSeedOrders(now: number): Order[] {
  return [
    makeOrder("TG-4821", now - 130_000, 22, [
      ["demo-dosa", 1],
      ["demo-coffee", 1],
    ]),
    makeOrder(
      "TG-4790",
      new Date("2026-12-24T20:10:00+05:30").getTime(),
      22,
      [
        ["demo-dosa", 1],
        ["demo-coffee", 1],
      ],
    ),
    makeOrder(
      "TG-4751",
      new Date("2026-12-21T13:18:00+05:30").getTime(),
      25,
      [
        ["demo-paneer-roll", 1],
        ["demo-mint-chaas", 1],
      ],
    ),
    makeOrder(
      "TG-4702",
      new Date("2026-12-17T21:02:00+05:30").getTime(),
      24,
      [
        ["demo-dal-khichdi", 1],
        ["demo-roasted-papad", 1],
        ["demo-masala-curd", 1],
      ],
    ),
    makeOrder(
      "TG-4655",
      new Date("2026-12-12T12:45:00+05:30").getTime(),
      28,
      [
        ["demo-misal", 2],
        ["demo-solkadhi", 1],
      ],
    ),
  ];
}
