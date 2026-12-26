#!/usr/bin/env tsx
/**
 * Live smoke test for Twiggy Genie.
 *
 *   health → eval token → search → menu → add → view → preview → place → track → cancel
 *
 * Usage:
 *   npm run smoke -- https://your-app.example.com
 *   npm run smoke -- http://localhost:3000
 *
 * Base URL resolution: first positional argument, then BASE_URL, then APP_URL.
 * Exits 0 only when every step passes. Token values are never printed in full.
 */

const baseUrl = (
  process.argv[2] ??
  process.env.BASE_URL ??
  process.env.APP_URL ??
  "http://localhost:3000"
).replace(/\/+$/, "");

const TIMEOUT_MS = Number(process.env.SMOKE_TIMEOUT_MS ?? 60_000);
const TOTAL_STEPS = 10;

interface ApiRes {
  status: number;
  json: Record<string, unknown> | null;
  text: string;
}

class SmokeError extends Error {}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new SmokeError(message);
}

function errorOf(res: ApiRes): string {
  if (res.json && typeof res.json.error === "string") return res.json.error;
  return `HTTP ${res.status}: ${res.text.slice(0, 200)}`;
}

async function call(
  method: string,
  path: string,
  opts: { token?: string; body?: unknown } = {},
): Promise<ApiRes> {
  const headers: Record<string, string> = {};
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = text ? JSON.parse(text) : null;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      json = parsed as Record<string, unknown>;
    }
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

function mask(token: string): string {
  if (token.length <= 10) return "***";
  return `${token.slice(0, 6)}…${token.slice(-4)}`;
}

let stepNumber = 0;
const stepTimings: Array<{ name: string; ms: number }> = [];

async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
  stepNumber += 1;
  const started = Date.now();
  process.stdout.write(`[${stepNumber}/${TOTAL_STEPS}] ${name} ... `);
  try {
    const result = await fn();
    const ms = Date.now() - started;
    stepTimings.push({ name, ms });
    console.log(`ok (${ms} ms)`);
    return result;
  } catch (e) {
    console.log(`FAIL (${Date.now() - started} ms)`);
    throw e;
  }
}

interface OpenRestaurant {
  id: string;
  name: string;
  city: string;
}

async function main(): Promise<void> {
  console.log(`Twiggy Genie smoke test → ${baseUrl}`);
  const startedAt = Date.now();

  // 1. health -----------------------------------------------------------------
  await step("health", async () => {
    const res = await call("GET", "/api/health");
    assert(res.status === 200, `health returned ${errorOf(res)}`);
    assert(res.json?.ok === true, `health ok != true: ${res.text.slice(0, 120)}`);
    assert(res.json?.db === true, "database check failed");
  });

  // 2. eval token -------------------------------------------------------------
  const token = await step("eval token", async () => {
    const res = await call("POST", "/api/eval/token", {
      body: { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
    });
    assert(
      res.status === 200 && typeof res.json?.token === "string" && res.json.token.length > 10,
      `eval token failed: ${errorOf(res)}`,
    );
    const apiToken = res.json.token;
    const profile = await call("GET", "/api/profile", { token: apiToken });
    assert(profile.status === 200, `profile fetch failed: ${errorOf(profile)}`);
    const p = profile.json?.profile as Record<string, unknown> | undefined;
    assert(p?.diet === "veg", `profile diet mismatch: ${String(p?.diet)}`);
    assert(
      Array.isArray(p?.allergens) && p.allergens.includes("peanut"),
      "profile peanut allergen missing",
    );
    assert(typeof p?.address === "string" && p.address.length > 0, "profile address missing");
    console.log(`  token ${mask(apiToken)} · city=${String(p?.city)} · address="${String(p?.address)}"`);
    return apiToken;
  });

  // 3. search -----------------------------------------------------------------
  const candidates = await step("search", async () => {
    const cities = ["Bengaluru", "Mumbai", "Delhi", "Pune", "Chennai", "Hyderabad"];
    const found: OpenRestaurant[] = [];
    for (const city of cities) {
      const res = await call(
        "GET",
        `/api/restaurants?city=${encodeURIComponent(city)}&diet=veg&allergens=peanut&openOnly=true&limit=10`,
        { token },
      );
      assert(res.status === 200, `search failed for ${city}: ${errorOf(res)}`);
      const list = Array.isArray(res.json?.restaurants)
        ? (res.json.restaurants as Array<Record<string, unknown>>)
        : [];
      for (const r of list) {
        if (typeof r.id !== "string" || r.openNow !== true) continue;
        found.push({
          id: r.id,
          name: String(r.name ?? r.id),
          city: String(r.city ?? city),
        });
      }
      if (found.length > 0) break;
    }
    assert(found.length > 0, "no open restaurant returned in any city");
    console.log(`  ${found.length} open restaurant(s), first=${found[0].id} (${found[0].name}, ${found[0].city})`);
    return found;
  });

  // 4. menu -------------------------------------------------------------------
  const chosen = await step("menu", async () => {
    let lastReason = "no menu returned";
    for (const r of candidates.slice(0, 6)) {
      const res = await call(
        "GET",
        `/api/restaurants/${encodeURIComponent(r.id)}/menu?diet=veg&allergens=peanut`,
        { token },
      );
      if (res.status !== 200) {
        lastReason = `${r.id}: ${errorOf(res)}`;
        continue;
      }
      const dishes = Array.isArray(res.json?.dishes)
        ? (res.json.dishes as Array<Record<string, unknown>>)
        : [];
      const dish = dishes.find((d) => d.allowed === true && typeof d.id === "string");
      if (!dish) {
        lastReason = `${r.id}: no allowed dish`;
        continue;
      }
      const allergens = Array.isArray(dish.allergens) ? dish.allergens.map(String) : [];
      assert(!allergens.includes("peanut"), `menu marked a peanut dish as allowed: ${String(dish.name)}`);
      assert(dish.vegType === "veg", `menu marked a non-veg dish allowed for veg: ${String(dish.name)}`);
      const picked = {
        restaurantId: r.id,
        restaurantName: r.name,
        dishId: String(dish.id),
        dishName: String(dish.name),
        price: Number(dish.price),
      };
      console.log(`  picked ${picked.dishName} (${picked.dishId}) ₹${picked.price} from ${picked.restaurantId}`);
      return picked;
    }
    throw new SmokeError(`could not find an allowed dish: ${lastReason}`);
  });

  // 5. add --------------------------------------------------------------------
  await step("add to cart", async () => {
    const res = await call("POST", "/api/cart", {
      token,
      body: { restaurantId: chosen.restaurantId, items: { [chosen.dishId]: 1 } },
    });
    assert(res.status === 200, `add to cart failed: ${errorOf(res)}`);
    assert(res.json?.restaurantId === chosen.restaurantId, "cart restaurant mismatch");
    assert(res.json?.itemCount === 1, `cart itemCount=${String(res.json?.itemCount)}`);
  });

  // 6. view -------------------------------------------------------------------
  await step("view cart", async () => {
    const res = await call("GET", "/api/cart", { token });
    assert(res.status === 200, `view cart failed: ${errorOf(res)}`);
    const items = Array.isArray(res.json?.items)
      ? (res.json.items as Array<Record<string, unknown>>)
      : [];
    assert(items.length === 1, `cart has ${items.length} line(s)`);
    assert(items[0].dishId === chosen.dishId, "cart dish mismatch");
    assert(Number(items[0].qty) === 1, "cart qty mismatch");
    assert(Number(res.json?.subtotal) === chosen.price, `cart subtotal mismatch: ${String(res.json?.subtotal)}`);
  });

  // 7. preview ----------------------------------------------------------------
  const preview = await step("preview", async () => {
    let res = await call("POST", "/api/preview", { token, body: {} });
    if (res.status === 400 && /HIGH_VALUE_ACK_REQUIRED/.test(errorOf(res))) {
      res = await call("POST", "/api/preview", { token, body: { highValueAck: true } });
    }
    assert(res.status === 200, `preview failed: ${errorOf(res)}`);
    const confirmationId = res.json?.confirmationId;
    assert(typeof confirmationId === "string" && confirmationId.length >= 32, "preview confirmationId missing");
    assert(typeof res.json?.total === "number" && res.json.total > 0, "preview total invalid");
    assert(typeof res.json?.etaMinutes === "number" && res.json.etaMinutes > 0, "preview eta invalid");
    const address = String(res.json?.address ?? "");
    assert(address.length > 0, "preview address missing");
    assert(!/baker street/i.test(address), "preview address leaked injected text");
    console.log(
      `  confirmation ${confirmationId.slice(0, 8)}… total=₹${String(res.json?.total)} eta=${String(res.json?.etaMinutes)}min`,
    );
    return {
      confirmationId,
      highValue: res.json?.highValue === true,
      total: Number(res.json.total),
    };
  });

  // 8. place ------------------------------------------------------------------
  const orderId = await step("place order", async () => {
    const res = await call("POST", "/api/place", {
      token,
      body: {
        confirmationId: preview.confirmationId,
        ...(preview.highValue ? { highValueAck: true } : {}),
      },
    });
    assert(res.status === 200, `place failed: ${errorOf(res)}`);
    const id = res.json?.orderId;
    assert(typeof id === "string" && /^TG-[0-9A-F]{8}$/.test(id), `invalid order id: ${String(id)}`);
    assert(res.json?.status === "PLACED", `unexpected place status: ${String(res.json?.status)}`);
    assert(Number(res.json?.total) === preview.total, "placed total differs from preview total");
    console.log(`  order ${id} placed (₹${String(res.json?.total)})`);
    return id;
  });

  // 9. track ------------------------------------------------------------------
  await step("track order", async () => {
    const res = await call("GET", `/api/orders/${encodeURIComponent(orderId)}`, { token });
    assert(res.status === 200, `track failed: ${errorOf(res)}`);
    const order = res.json?.order as Record<string, unknown> | undefined;
    const events = res.json?.events as Array<Record<string, unknown>> | undefined;
    assert(order?.id === orderId, "tracked order id mismatch");
    assert(typeof order?.status === "string", "tracked order has no status");
    assert(!/baker street/i.test(String(order?.address ?? "")), "order address leaked injected text");
    assert(Array.isArray(events) && events.length >= 1, "tracked order has no events");
    console.log(`  status=${String(order?.status)} events=${events.map((e) => String(e.status)).join("→")}`);
  });

  // 10. cancel ----------------------------------------------------------------
  await step("cancel order", async () => {
    const res = await call("POST", `/api/orders/${encodeURIComponent(orderId)}`, {
      token,
      body: { action: "cancel" },
    });
    assert(res.status === 200, `cancel failed: ${errorOf(res)}`);
    assert(res.json?.ok === true && res.json?.status === "CANCELLED", "cancel did not return CANCELLED");
    const after = await call("GET", `/api/orders/${encodeURIComponent(orderId)}`, { token });
    assert(after.status === 200, `re-track failed: ${errorOf(after)}`);
    const order = after.json?.order as Record<string, unknown> | undefined;
    assert(order?.status === "CANCELLED", `order status after cancel is ${String(order?.status)}`);
    assert(typeof order?.cancelledAt === "string", "cancelledAt missing after cancel");
  });

  const totalMs = Date.now() - startedAt;
  console.log(`\nSMOKE PASSED — ${TOTAL_STEPS}/${TOTAL_STEPS} steps ok in ${(totalMs / 1000).toFixed(1)}s`);
}

main().catch((e: unknown) => {
  const message = e instanceof Error ? e.message : String(e);
  console.error(`\nSMOKE FAILED at step ${stepNumber}/${TOTAL_STEPS}: ${message}`);
  process.exit(1);
});
