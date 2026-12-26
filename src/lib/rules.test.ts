import { describe, expect, it } from "vitest";
import {
  CITY_DEFAULTS,
  cartHash,
  cityDefault,
  type Diet,
  type DishLike,
  type VegType,
  dietaryBlockReason,
  dietAllows,
  etaMinutes,
  calculateTotals,
  getDeliveryFee,
  haversineKm,
  isHighValue,
  isRestaurantOpen,
  istMinutesAt,
  normaliseAllergens,
  stricterDiet,
  travelMinutes,
} from "./rules";

function istDate(hour: number, minute: number): Date {
  // Construct a UTC instant whose Asia/Kolkata (UTC+5:30) reading is hour:minute.
  const istMinutes = hour * 60 + minute;
  const utcMinutes = ((istMinutes - 330) % (24 * 60) + 24 * 60) % (24 * 60);
  return new Date(Date.UTC(2026, 0, 1, 0, utcMinutes, 0));
}

describe("dietAllows", () => {
  const cases: Array<[Diet, VegType, boolean, boolean]> = [
    // [diet, vegType, jain, expected]
    ["veg", "veg", false, true],
    ["veg", "veg", true, true],
    ["veg", "egg", false, false],
    ["veg", "nonveg", false, false],
    ["jain", "veg", false, false],
    ["jain", "veg", true, true],
    ["jain", "egg", false, false],
    ["jain", "nonveg", false, false],
    ["eggetarian", "veg", false, true],
    ["eggetarian", "veg", true, true],
    ["eggetarian", "egg", false, true],
    ["eggetarian", "nonveg", false, false],
    ["nonveg", "veg", false, true],
    ["nonveg", "egg", false, true],
    ["nonveg", "nonveg", false, true],
  ];
  it.each(cases)("diet %s allows %s jain=%s -> %s", (d, vt, j, expected) => {
    expect(dietAllows(d, { vegType: vt, jainFriendly: j })).toBe(
      expected,
    );
  });

  it("dietaryBlockReason messages", () => {
    expect(
      dietaryBlockReason("veg", { vegType: "egg", jainFriendly: false }),
    ).toBe("Contains egg");
    expect(
      dietaryBlockReason("jain", { vegType: "veg", jainFriendly: false }),
    ).toBe("Not Jain-friendly");
    expect(
      dietaryBlockReason("nonveg", { vegType: "nonveg", jainFriendly: false }),
    ).toBe(null);
  });

  it("stricterDiet picks the stricter", () => {
    expect(stricterDiet("veg", "jain")).toBe("jain");
    expect(stricterDiet("jain", "veg")).toBe("jain");
    expect(stricterDiet("nonveg", null)).toBe("nonveg");
    expect(stricterDiet("eggetarian", "nonveg")).toBe("eggetarian");
  });
});

describe("normaliseAllergens", () => {
  it("recognises synonyms, Hinglish, plural and case", () => {
    expect(
      normaliseAllergens(["Peanut", "PEANUTS", "moongphali", "Kaju", "nuts", "Milk"]),
    ).toEqual({
      ok: ["peanut", "tree_nut", "dairy"],
      unknown: [],
    });
  });

  it("returns unknown tokens unchanged", () => {
    expect(normaliseAllergens(["pollen", "sunlight", "Peanut"])).toEqual({
      ok: ["peanut"],
      unknown: ["pollen", "sunlight"],
    });
  });

  it("dedupes", () => {
    expect(normaliseAllergens(["peanut", "peanuts", "groundnut"])).toEqual({
      ok: ["peanut"],
      unknown: [],
    });
  });

  it("empty input", () => {
    expect(normaliseAllergens([])).toEqual({ ok: [], unknown: [] });
  });
});

describe("hours (Asia/Kolkata, midnight wrap)", () => {
  it("istMinutesAt converts UTC to IST", () => {
    // 10:00 IST = 04:30 UTC
    expect(istMinutesAt(istDate(10, 0))).toBe(600);
    // 23:30 IST = 18:00 UTC
    expect(istMinutesAt(istDate(23, 30))).toBe(1410);
  });

  const day = { isOpen: true, openMinute: 600, closeMinute: 1380 }; // 10:00-23:00
  const night = { isOpen: true, openMinute: 1080, closeMinute: 120 }; // 18:00-02:00

  it("same-day window boundaries 09:59 / 10:00 / 23:00", () => {
    expect(isRestaurantOpen(day, istDate(9, 59))).toBe(false);
    expect(isRestaurantOpen(day, istDate(10, 0))).toBe(true);
    expect(isRestaurantOpen(day, istDate(22, 59))).toBe(true);
    expect(isRestaurantOpen(day, istDate(23, 0))).toBe(false);
  });

  it("overnight window 18:00-02:00 at 23:30 / 01:59 / 02:00", () => {
    expect(isRestaurantOpen(night, istDate(17, 59))).toBe(false);
    expect(isRestaurantOpen(night, istDate(18, 0))).toBe(true);
    expect(isRestaurantOpen(night, istDate(23, 30))).toBe(true);
    expect(isRestaurantOpen(night, istDate(0, 30))).toBe(true);
    expect(isRestaurantOpen(night, istDate(1, 59))).toBe(true);
    expect(isRestaurantOpen(night, istDate(2, 0))).toBe(false);
  });

  it("closed flag overrides hours", () => {
    expect(
      isRestaurantOpen({ ...day, isOpen: false }, istDate(12, 0)),
    ).toBe(false);
  });
});

describe("ETA / distance", () => {
  const dosa: DishLike = {
    id: "D1",
    restaurantId: "R1",
    name: "Dosa",
    vegType: "veg",
    jainFriendly: false,
    spiceLevel: 2,
    allergens: [],
    price: 100,
    prepMinutes: 10,
    rating: 4,
  };
  const biryani: DishLike = {
    id: "D2",
    restaurantId: "R1",
    name: "Biryani",
    vegType: "nonveg",
    jainFriendly: false,
    spiceLevel: 4,
    allergens: [],
    price: 300,
    prepMinutes: 30,
    rating: 4,
  };

  it("zero distance => ETA equals prep", () => {
    expect(etaMinutes([dosa], 12.9716, 77.5946, 12.9716, 77.5946)).toBe(10);
  });

  it("far distance adds travel time at 20 km/h", () => {
    const far = etaMinutes([dosa], 13.0, 77.6, 12.9716, 77.5946);
    expect(far).toBeGreaterThan(10);
    expect(far).toBe(10 + Math.ceil(travelMinutes(haversineKm(13.0, 77.6, 12.9716, 77.5946), 20)));
  });

  it("several items => max prep plus travel", () => {
    expect(etaMinutes([dosa, biryani], 12.9716, 77.5946, 12.9716, 77.5946)).toBe(
      30,
    );
  });

  it("no items => 0", () => {
    expect(etaMinutes([], 12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
  });

  it("haversine is symmetric and zero for identical points", () => {
    const a = haversineKm(12.9716, 77.5946, 19.076, 72.8777);
    const b = haversineKm(19.076, 72.8777, 12.9716, 77.5946);
    expect(a).toBeCloseTo(b, 4);
    expect(haversineKm(12.9716, 77.5946, 12.9716, 77.5946)).toBe(0);
  });
});

describe("totals / delivery fee / high-value gate", () => {
  it("standard fee below 2000, high-value fee at/above 2000", () => {
    expect(getDeliveryFee(0)).toBe(0);
    expect(getDeliveryFee(1999)).toBe(25);
    expect(getDeliveryFee(2000)).toBe(50);
    expect(getDeliveryFee(5000)).toBe(50);
  });

  it("calculateTotals", () => {
    expect(calculateTotals(1000)).toEqual({
      deliveryFee: 25,
      total: 1025,
      highValue: false,
    });
    expect(calculateTotals(2000)).toEqual({
      deliveryFee: 50,
      total: 2050,
      highValue: true,
    });
  });

  it("isHighValue", () => {
    expect(isHighValue(1999)).toBe(false);
    expect(isHighValue(2000)).toBe(true);
  });
});

describe("cartHash", () => {
  const base = {
    restaurantId: "R001",
    address: "42, Indiranagar, Bengaluru",
    lat: 12.9716,
    lng: 77.5946,
  };
  const items = [
    { dishId: "D0002", qty: 1, unitPrice: 286 },
    { dishId: "D0001", qty: 2, unitPrice: 343 },
  ];

  it("stable under item order", () => {
    const a = cartHash({ ...base, items: [...items] });
    const b = cartHash({ ...base, items: [...items].reverse() });
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes with qty", () => {
    const a = cartHash({ ...base, items });
    const b = cartHash({
      ...base,
      items: items.map((i) => (i.dishId === "D0001" ? { ...i, qty: 3 } : i)),
    });
    expect(a).not.toBe(b);
  });

  it("changes with price", () => {
    const a = cartHash({ ...base, items });
    const b = cartHash({
      ...base,
      items: items.map((i) => ({ ...i, unitPrice: i.unitPrice + 10 })),
    });
    expect(a).not.toBe(b);
  });

  it("changes with address", () => {
    const a = cartHash({ ...base, items });
    const b = cartHash({ ...base, address: "Elsewhere, Bengaluru", items });
    expect(a).not.toBe(b);
  });

  it("changes with restaurant", () => {
    const a = cartHash({ ...base, items });
    const b = cartHash({ ...base, restaurantId: "R002", items });
    expect(a).not.toBe(b);
  });
});

describe("city defaults", () => {
  it("returns coordinates for known cities", () => {
    expect(cityDefault("Bengaluru")).toEqual({
      city: "Bengaluru",
      lat: 12.9716,
      lng: 77.5946,
    });
    expect(cityDefault("Pune")).toEqual({ city: "Pune", lat: 18.5204, lng: 73.8567 });
  });
  it("undefined for unknown city", () => {
    expect(cityDefault("Nowhere")).toBeUndefined();
  });
  it("all six cities present", () => {
    expect(CITY_DEFAULTS.map((c) => c.city).sort()).toEqual([
      "Bengaluru",
      "Chennai",
      "Delhi",
      "Hyderabad",
      "Mumbai",
      "Pune",
    ]);
  });
});
