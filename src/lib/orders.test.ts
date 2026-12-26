import { describe, expect, it } from "vitest";
import {
  ORDER_STEPS,
  STATUS_THRESHOLDS_SECONDS,
  deriveOrderStatus,
  formatDate,
  formatDateTime,
  formatTime,
  isCancellable,
  isTerminal,
  minutesUntil,
  shortOrderId,
  statusCopy,
  statusIndex,
  stepTimestamp,
} from "./orders";
import type { Order, OrderStatus } from "./types";

const IST_2026_12_24_2010 = new Date("2026-12-24T20:10:00+05:30").getTime();

function makeOrder(overrides: Partial<Order> = {}): Order {
  const placedAt = overrides.placedAt ?? IST_2026_12_24_2010;
  return {
    id: "TG-4822",
    restaurantId: "filter-room",
    restaurantName: "The Filter Room",
    area: "Indiranagar",
    city: "Bengaluru",
    items: [
      {
        dishId: "demo-dosa",
        name: "Gunpowder Masala Dosa",
        qty: 1,
        unitPrice: 185,
        vegType: "veg",
        allergens: [],
        jainFriendly: false,
      },
      {
        dishId: "demo-coffee",
        name: "Madras Filter Coffee",
        qty: 1,
        unitPrice: 65,
        vegType: "veg",
        allergens: ["dairy"],
        jainFriendly: true,
      },
    ],
    subtotal: 250,
    deliveryFee: 25,
    total: 275,
    address: "42, 12th Main Road, HAL 2nd Stage, Indiranagar",
    etaMinutes: 22,
    placedAt,
    expectedAt: placedAt + 22 * 60_000,
    ...overrides,
  };
}

describe("order step definitions", () => {
  it("lists the five lifecycle steps in order", () => {
    expect(ORDER_STEPS.map((step) => [step.status, step.label])).toEqual([
      ["PLACED", "Placed"],
      ["ACCEPTED", "Accepted"],
      ["PREPARING", "Preparing"],
      ["OUT_FOR_DELIVERY", "Out for delivery"],
      ["DELIVERED", "Delivered"],
    ]);
    expect(STATUS_THRESHOLDS_SECONDS).toEqual([0, 30, 90, 240, 420]);
  });
});

describe("deriveOrderStatus", () => {
  const order = makeOrder();
  const at = (seconds: number) => order.placedAt + seconds * 1000;

  it("advances through the simulator thresholds", () => {
    expect(deriveOrderStatus(order, at(0))).toBe("PLACED");
    expect(deriveOrderStatus(order, at(29.999))).toBe("PLACED");
    expect(deriveOrderStatus(order, at(30))).toBe("ACCEPTED");
    expect(deriveOrderStatus(order, at(89.999))).toBe("ACCEPTED");
    expect(deriveOrderStatus(order, at(90))).toBe("PREPARING");
    expect(deriveOrderStatus(order, at(239.999))).toBe("PREPARING");
    expect(deriveOrderStatus(order, at(240))).toBe("OUT_FOR_DELIVERY");
    expect(deriveOrderStatus(order, at(419.999))).toBe("OUT_FOR_DELIVERY");
    expect(deriveOrderStatus(order, at(420))).toBe("DELIVERED");
    expect(deriveOrderStatus(order, at(86_400))).toBe("DELIVERED");
  });

  it("treats clock skew before placement as just placed", () => {
    expect(deriveOrderStatus(order, order.placedAt - 10_000)).toBe("PLACED");
  });

  it("reports CANCELLED whenever cancelledAt is set", () => {
    const cancelled = makeOrder({ cancelledAt: at(45) });
    expect(deriveOrderStatus(cancelled, at(5))).toBe("CANCELLED");
    expect(deriveOrderStatus(cancelled, at(45))).toBe("CANCELLED");
    expect(deriveOrderStatus(cancelled, at(10_000))).toBe("CANCELLED");
  });
});

describe("statusIndex", () => {
  it("maps each active status to its step index and CANCELLED to -1", () => {
    expect(statusIndex("PLACED")).toBe(0);
    expect(statusIndex("ACCEPTED")).toBe(1);
    expect(statusIndex("PREPARING")).toBe(2);
    expect(statusIndex("OUT_FOR_DELIVERY")).toBe(3);
    expect(statusIndex("DELIVERED")).toBe(4);
    expect(statusIndex("CANCELLED")).toBe(-1);
  });
});

describe("stepTimestamp", () => {
  it("offsets the first four steps from placedAt and uses expectedAt for delivery", () => {
    const order = makeOrder();
    expect(stepTimestamp(order, 0)).toBe(order.placedAt);
    expect(stepTimestamp(order, 1)).toBe(order.placedAt + 30_000);
    expect(stepTimestamp(order, 2)).toBe(order.placedAt + 90_000);
    expect(stepTimestamp(order, 3)).toBe(order.placedAt + 240_000);
    expect(stepTimestamp(order, 4)).toBe(order.expectedAt);
  });
});

describe("isTerminal and isCancellable", () => {
  it("treats delivered and cancelled as terminal", () => {
    expect(isTerminal("DELIVERED")).toBe(true);
    expect(isTerminal("CANCELLED")).toBe(true);
    expect(isTerminal("PLACED")).toBe(false);
    expect(isTerminal("OUT_FOR_DELIVERY")).toBe(false);
  });

  it("allows cancellation until the tiffin leaves the kitchen", () => {
    const cancellable: OrderStatus[] = ["PLACED", "ACCEPTED", "PREPARING"];
    const locked: OrderStatus[] = ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
    for (const status of cancellable) expect(isCancellable(status)).toBe(true);
    for (const status of locked) expect(isCancellable(status)).toBe(false);
  });
});

describe("IST formatters", () => {
  it("formats times in Asia/Kolkata regardless of the runtime timezone", () => {
    expect(formatTime(IST_2026_12_24_2010)).toBe("8:10 PM");
    expect(formatTime(IST_2026_12_24_2010 + 22 * 60_000)).toBe("8:32 PM");
  });

  it("formats dates and date-times in Asia/Kolkata", () => {
    expect(formatDate(IST_2026_12_24_2010)).toBe("24 Dec 2026");
    expect(formatDateTime(IST_2026_12_24_2010)).toBe("24 Dec 2026, 8:10 PM");
    // 2026-12-24 19:00 UTC is already 25 Dec in IST.
    expect(formatDate(Date.UTC(2026, 11, 24, 19, 0))).toBe("25 Dec 2026");
  });
});

describe("minutesUntil", () => {
  it("never goes negative and rounds partial minutes up", () => {
    expect(minutesUntil(1000, 2000)).toBe(0);
    expect(minutesUntil(2000, 1000)).toBe(1);
    expect(minutesUntil(1000, 1000)).toBe(0);
    expect(minutesUntil(1000 + 60_000, 1000)).toBe(1);
    expect(minutesUntil(1000 + 60_001, 1000)).toBe(2);
    expect(minutesUntil(1000 + 22 * 60_000, 1000)).toBe(22);
  });
});

describe("statusCopy", () => {
  const order = makeOrder();
  const status: OrderStatus = "PREPARING";

  it("describes reached steps with their timestamps and no estimate prefix", () => {
    expect(statusCopy(order, 0, status)).toEqual({
      title: "Placed",
      detail: "You confirmed your tiffin of 2 items for ₹275.",
      time: "8:10 PM",
      estimate: false,
    });
    expect(statusCopy(order, 1, status)).toEqual({
      title: "Accepted",
      detail: "The Filter Room confirmed your order and its preparation notes.",
      time: "8:10 PM",
      estimate: false,
    });
    expect(statusCopy(order, 2, status)).toEqual({
      title: "Preparing",
      detail: "The Filter Room is cooking your tiffin fresh.",
      time: "8:11 PM",
      estimate: false,
    });
  });

  it("describes future steps with an Est. prefix", () => {
    expect(statusCopy(order, 3, status)).toEqual({
      title: "Out for delivery",
      detail: "Your tiffin is packed and on its way.",
      time: "Est. 8:14 PM",
      estimate: true,
    });
    expect(statusCopy(order, 4, status)).toEqual({
      title: "Delivered",
      detail: "Your tiffin has arrived. Enjoy your meal.",
      time: "Est. 8:32 PM",
      estimate: true,
    });
  });

  it("uses singular copy for a one-item tiffin", () => {
    const single = makeOrder({
      items: [order.items[0]],
      subtotal: 185,
      total: 210,
    });
    expect(statusCopy(single, 0, "DELIVERED").detail).toBe(
      "You confirmed your tiffin of 1 item for ₹210.",
    );
    expect(statusCopy(single, 4, "DELIVERED").time).toBe("8:32 PM");
    expect(statusCopy(single, 4, "DELIVERED").estimate).toBe(false);
  });

  it("never claims UPI payment or exposes restaurant descriptions", () => {
    const delivered = statusCopy(order, 0, "DELIVERED");
    expect(delivered.detail).not.toMatch(/upi|paid/i);
    expect(delivered.detail).not.toMatch(/baker street/i);
  });
});

describe("shortOrderId", () => {
  it("keeps TG ids and prefixes others", () => {
    expect(shortOrderId("TG-4821")).toBe("TG-4821");
    expect(shortOrderId("abcd-1234")).toBe("TG-ABCD");
  });
});
