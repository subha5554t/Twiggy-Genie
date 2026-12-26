import type { Order, OrderStatus } from "./types";

export const ORDER_STEPS: ReadonlyArray<{
  status: Exclude<OrderStatus, "CANCELLED">;
  label: string;
}> = [
  { status: "PLACED", label: "Placed" },
  { status: "ACCEPTED", label: "Accepted" },
  { status: "PREPARING", label: "Preparing" },
  { status: "OUT_FOR_DELIVERY", label: "Out for delivery" },
  { status: "DELIVERED", label: "Delivered" },
];

/** Demo simulator thresholds in seconds, matching the roadmap defaults. */
export const STATUS_THRESHOLDS_SECONDS = [0, 30, 90, 240, 420] as const;

export function deriveOrderStatus(order: Pick<Order, "placedAt" | "cancelledAt">, now: number): OrderStatus {
  if (order.cancelledAt) return "CANCELLED";
  const elapsed = Math.max(0, (now - order.placedAt) / 1000);
  if (elapsed < STATUS_THRESHOLDS_SECONDS[1]) return "PLACED";
  if (elapsed < STATUS_THRESHOLDS_SECONDS[2]) return "ACCEPTED";
  if (elapsed < STATUS_THRESHOLDS_SECONDS[3]) return "PREPARING";
  if (elapsed < STATUS_THRESHOLDS_SECONDS[4]) return "OUT_FOR_DELIVERY";
  return "DELIVERED";
}

export function statusIndex(status: OrderStatus): number {
  if (status === "CANCELLED") return -1;
  return ORDER_STEPS.findIndex((step) => step.status === status);
}

export function stepTimestamp(order: Order, index: number): number {
  if (index === 4) return order.expectedAt;
  return order.placedAt + STATUS_THRESHOLDS_SECONDS[index] * 1000;
}

export function isTerminal(status: OrderStatus): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}

export function isCancellable(status: OrderStatus): boolean {
  return status !== "OUT_FOR_DELIVERY" && status !== "DELIVERED" && status !== "CANCELLED";
}

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/** en-IN renders lowercase meridiem; Stitch screens use "8:10 PM". */
function normaliseMeridiem(value: string): string {
  return value.replace(/\u202f/g, " ").replace(/\b(am|pm)\b/g, (match) => match.toUpperCase());
}

export function formatTime(timestamp: number): string {
  return normaliseMeridiem(timeFormatter.format(new Date(timestamp)));
}

export function formatDate(timestamp: number): string {
  return dateFormatter.format(new Date(timestamp));
}

export function formatDateTime(timestamp: number): string {
  return normaliseMeridiem(dateTimeFormatter.format(new Date(timestamp)));
}

export function minutesUntil(timestamp: number, now: number): number {
  return Math.max(0, Math.ceil((timestamp - now) / 60_000));
}

export function statusCopy(
  order: Order,
  index: number,
  status: OrderStatus,
): { title: string; detail: string; time: string; estimate: boolean } {
  const step = ORDER_STEPS[index];
  const isFuture = index > statusIndex(status) && status !== "CANCELLED";
  const time = isFuture ? `Est. ${formatTime(stepTimestamp(order, index))}` : formatTime(stepTimestamp(order, index));
  const count = order.items.reduce((sum, item) => sum + item.qty, 0);

  switch (step.status) {
    case "PLACED":
      return {
        title: "Placed",
        detail: `You confirmed your tiffin of ${count} ${count === 1 ? "item" : "items"} for ₹${order.total.toLocaleString("en-IN")}.`,
        time,
        estimate: false,
      };
    case "ACCEPTED":
      return {
        title: "Accepted",
        detail: `${order.restaurantName} confirmed your order and its preparation notes.`,
        time,
        estimate: isFuture,
      };
    case "PREPARING":
      return {
        title: "Preparing",
        detail: `${order.restaurantName} is cooking your tiffin fresh.`,
        time,
        estimate: isFuture,
      };
    case "OUT_FOR_DELIVERY":
      return {
        title: "Out for delivery",
        detail: "Your tiffin is packed and on its way.",
        time,
        estimate: isFuture,
      };
    case "DELIVERED":
      return {
        title: "Delivered",
        detail: "Your tiffin has arrived. Enjoy your meal.",
        time,
        estimate: isFuture,
      };
  }
}

export function shortOrderId(orderId: string): string {
  return orderId.startsWith("TG-") ? orderId : `TG-${orderId.slice(0, 4).toUpperCase()}`;
}
