/**
 * MCP server endpoint at /mcp. Exposes the 8 Twiggy Genie commerce tools:
 * search_restaurants, get_menu, add_to_cart, view_cart, preview_order,
 * place_order, track_order, cancel_order.
 *
 * Auth: Bearer token verified against api_tokens table via withMcpAuth.
 * Tool handlers read the authenticated userId from ctx.http?.authInfo.
 *
 * Returns follow MCP spec 2026-07-28:
 *   { content: [{ type: "text", text: "..." }], structuredContent: {...}, resultType: "complete" }
 *   Errors: { content: [{ type: "text", text: "..." }], isError: true }
 *
 * This adapter layer uses `any` for MCP SDK callback args because the
 * mcp-handler 2.x types are complex and version-specific.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */

import { createMcpHandler } from "mcp-handler";
import { withMcpAuth } from "mcp-handler";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { eq, desc } from "drizzle-orm";
import {
  searchRestaurants,
} from "@/services/catalog.service";
import { getMenu } from "@/services/catalog.service";
import {
  viewCart,
  modifyCart,
} from "@/services/cart.service";
import {
  previewOrder,
  placeOrder,
} from "@/services/checkout.service";
import type { Allergen } from "@/lib/rules";

/** Allowed CORS origins for the MCP endpoint. */
const ALLOWED_ORIGINS = [
  process.env.NEXT_PUBLIC_APP_URL,
  process.env.APP_URL,
].filter(Boolean) as string[];

/** Verify a bearer MCP token against api_tokens table. */
async function verifyMcpToken(
  _req: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  const db = getDb();
  const { hashToken } = await import("@/lib/auth");
  const tokenHash = hashToken(bearerToken);
  const [row] = await db
    .select({
      userId: schema.apiTokens.userId,
      expiresAt: schema.apiTokens.expiresAt,
    })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.tokenHash, tokenHash))
    .limit(1);
  if (!row) return undefined;
  if (!row.expiresAt) {
    // No expiry — token never expires
    return {
      token: bearerToken,
      clientId: "twiggy-mcp",
      scopes: ["read", "write"],
      expiresAt: undefined,
    };
  }
  if (row.expiresAt < new Date()) return undefined;
  // expiresAt in AuthInfo is seconds since epoch
  return {
    token: bearerToken,
    clientId: "twiggy-mcp",
    scopes: ["read", "write"],
    expiresAt: row.expiresAt.getTime() / 1000,
  };
}

/** Origin check middleware — reject requests from disallowed origins. */
function checkOrigin(req: Request): Response | null {
  const origin = req.headers.get("Origin");
  if (!origin) return null; // same-origin / no origin is fine
  if (ALLOWED_ORIGINS.includes(origin)) return null;
  return new Response("Origin not allowed", { status: 403 });
}

/** Build an MCP tool error result. */
function mcpError(message: string): { content: Array<{ type: string; text: string }>; isError: boolean } {
  return {
    content: [{ type: "text", text: message }],
    isError: true,
  };
}

/** Build an MCP tool success result with text + structured content. */
function mcpOk(
  text: string,
  structuredContent: unknown,
): { content: Array<{ type: string; text: string }>; structuredContent: unknown; resultType: string } {
  return {
    content: [{ type: "text", text }],
    structuredContent,
    resultType: "complete",
  };
}

/** Resolve userId from auth token. */
async function userIdFromToken(authInfo: AuthInfo | undefined): Promise<string | undefined> {
  if (!authInfo?.token) return undefined;
  const db = getDb();
  const { hashToken } = await import("@/lib/auth");
  const tokenHash = hashToken(authInfo.token);
  const [row] = await db
    .select({ userId: schema.apiTokens.userId })
    .from(schema.apiTokens)
    .where(eq(schema.apiTokens.tokenHash, tokenHash))
    .limit(1);
  return row?.userId ?? undefined;
}

/** Fetch profile for a user. */
async function getProfile(userId: string) {
  const db = getDb();
  const [p] = await db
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
    .where(eq(schema.profiles.userId, userId))
    .limit(1);
  return p;
}

/* ------------------------------------------------------------------ */
/* MCP server initialization                                          */
/* ------------------------------------------------------------------ */

const initializeServer = (server: any) => {
  // ------------------------------------------------------------------
  // Tool: search_restaurants
  // ------------------------------------------------------------------
  server.registerTool("search_restaurants", {
    title: "Search Restaurants",
    description: "Search restaurants in the user's city with filters for cuisine, dish, diet, allergens, price, rating, ETA, and spice level.",
    inputSchema: z.object({
      city: z.string().optional().describe("City to search in"),
      cuisine: z.string().optional().describe("Cuisine type (e.g. 'South Indian')"),
      dish: z.string().optional().describe("Dish name keyword"),
      diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional().describe("Dietary preference"),
      allergens: z.array(z.string()).optional().describe("Allergens to avoid (e.g. ['peanut'])"),
      maxPrice: z.number().optional().describe("Maximum price per dish"),
      minRating: z.number().optional().describe("Minimum rating"),
      maxEta: z.number().optional().describe("Maximum ETA in minutes"),
      minSpice: z.number().min(0).max(5).optional().describe("Minimum spice level 0-5"),
      maxSpice: z.number().min(0).max(5).optional().describe("Maximum spice level 0-5"),
      openOnly: z.boolean().optional().describe("Only open restaurants"),
      orderBy: z.enum(["rating", "eta", "price"]).optional().describe("Sort order"),
      limit: z.number().min(1).max(20).optional().describe("Max results (default 5, max 20)"),
    }),
    outputSchema: z.object({
      restaurants: z.array(z.object({
        id: z.string(),
        name: z.string(),
        city: z.string(),
        cuisine: z.string(),
        rating: z.number(),
        priceBand: z.number(),
        isOpen: z.boolean(),
        openMinute: z.number(),
        closeMinute: z.number(),
        lat: z.number(),
        lng: z.number(),
        etaMinutes: z.number(),
        openNow: z.boolean(),
      })),
      total: z.number(),
    }),
    annotations: { readOnlyHint: true },
  }, async ({ city, cuisine, dish, diet, allergens, maxPrice, minRating, maxEta, minSpice, maxSpice, openOnly, orderBy, limit }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    const profile = await getProfile(userId);
    if (!profile) return mcpError("Profile not found");
    try {
      const result = await searchRestaurants({
        userId,
        city: city ?? profile.city,
        lat: Number(profile.lat),
        lng: Number(profile.lng),
        cuisine,
        dish,
        diet: diet ?? null,
        allergens: (allergens ?? []) as Allergen[],
        maxPrice,
        minRating,
        maxEta,
        minSpice,
        maxSpice,
        openOnly,
        orderBy,
        limit,
      });
      return mcpOk(`Found ${result.total} restaurants`, {
        restaurants: result.restaurants,
        total: result.total,
      });
    } catch (e) {
      return mcpError(e instanceof Error ? e.message : String(e));
    }
  });

  // ------------------------------------------------------------------
  // Tool: get_menu
  // ------------------------------------------------------------------
  server.registerTool("get_menu", {
    title: "Get Menu",
    description: "Get a restaurant's menu with per-dish allowed/blocked_reason flags.",
    inputSchema: z.object({
      restaurantId: z.string().describe("Restaurant ID"),
      diet: z.enum(["veg", "jain", "eggetarian", "nonveg"]).optional().describe("Dietary preference override"),
      allergens: z.array(z.string()).optional().describe("Allergens to avoid"),
    }),
    outputSchema: z.object({
      restaurant: z.object({
        id: z.string(),
        name: z.string(),
        isOpen: z.boolean(),
        openNow: z.boolean(),
      }),
      dishes: z.array(z.object({
        id: z.string(),
        name: z.string(),
        vegType: z.string(),
        jainFriendly: z.boolean(),
        spiceLevel: z.number(),
        allergens: z.array(z.string()),
        price: z.number(),
        prepMinutes: z.number(),
        rating: z.number(),
        allowed: z.boolean(),
        blockedReason: z.string().nullable(),
      })),
    }),
    annotations: { readOnlyHint: true },
  }, async ({ restaurantId, diet, allergens }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    try {
      const result = await getMenu({
        userId,
        restaurantId,
        diet: diet ?? null,
        allergens: (allergens ?? []) as Allergen[],
      });
      return mcpOk(`Menu for ${result.restaurant.name}`, {
        restaurant: result.restaurant,
        dishes: result.dishes,
      });
    } catch (e) {
      return mcpError(e instanceof Error ? e.message : String(e));
    }
  });

  // ------------------------------------------------------------------
  // Tool: add_to_cart
  // ------------------------------------------------------------------
  server.registerTool("add_to_cart", {
    title: "Add to Cart",
    description: "Add or replace dishes in the user's cart. One restaurant per cart.",
    inputSchema: z.object({
      restaurantId: z.string().describe("Restaurant ID"),
      items: z.record(z.string(), z.number()).describe("Map of dishId to quantity (0 to remove)"),
      replace: z.boolean().optional().describe("Replace entire cart"),
    }),
    outputSchema: z.object({
      userId: z.string(),
      restaurantId: z.string().nullable(),
      restaurantName: z.string().nullable(),
      version: z.number(),
      items: z.array(z.object({
        dishId: z.string(),
        name: z.string(),
        qty: z.number(),
        unitPrice: z.number(),
        restaurantId: z.string(),
      })),
      subtotal: z.number(),
      itemCount: z.number(),
    }),
    annotations: { readOnlyHint: false },
  }, async ({ restaurantId, items, replace }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    try {
      const result = await modifyCart({
        userId,
        restaurantId,
        items,
        replace,
      });
      return mcpOk("Cart updated", {
        userId: result.userId,
        restaurantId: result.restaurantId,
        restaurantName: result.restaurantName,
        version: result.version,
        items: result.items,
        subtotal: result.subtotal,
        itemCount: result.itemCount,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return mcpError(message);
    }
  });

  // ------------------------------------------------------------------
  // Tool: view_cart
  // ------------------------------------------------------------------
  server.registerTool("view_cart", {
    title: "View Cart",
    description: "View the user's current cart.",
    inputSchema: z.object({}),
    outputSchema: z.object({
      userId: z.string(),
      restaurantId: z.string().nullable(),
      restaurantName: z.string().nullable(),
      version: z.number(),
      items: z.array(z.object({
        dishId: z.string(),
        name: z.string(),
        qty: z.number(),
        unitPrice: z.number(),
        restaurantId: z.string(),
      })),
      subtotal: z.number(),
      itemCount: z.number(),
    }),
    annotations: { readOnlyHint: true },
  }, async (_args: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    const result = await viewCart(userId);
    return mcpOk("Cart view", {
      userId: result.userId,
      restaurantId: result.restaurantId,
      restaurantName: result.restaurantName,
      version: result.version,
      items: result.items,
      subtotal: result.subtotal,
      itemCount: result.itemCount,
    });
  });

  // ------------------------------------------------------------------
  // Tool: preview_order
  // ------------------------------------------------------------------
  server.registerTool("preview_order", {
    title: "Preview Order",
    description: "Preview an order from the current cart with full policy re-check.",
    inputSchema: z.object({
      confirmationId: z.string().optional().describe("Re-preview existing confirmation"),
      highValueAck: z.boolean().optional().describe("Acknowledge high-value (>₹2000)"),
    }),
    outputSchema: z.object({
      confirmationId: z.string(),
      cartHash: z.string(),
      restaurantId: z.string(),
      restaurantName: z.string(),
      address: z.string(),
      etaMinutes: z.number(),
      subtotal: z.number(),
      deliveryFee: z.number(),
      total: z.number(),
      highValue: z.boolean(),
      highValueAckRequired: z.boolean(),
      expiresAt: z.number(),
      items: z.array(z.object({
        dishId: z.string(),
        name: z.string(),
        qty: z.number(),
        unitPrice: z.number(),
        lineTotal: z.number(),
        allowed: z.boolean(),
        blockedReason: z.string().nullable(),
      })),
      blocked: z.boolean(),
      blockReason: z.string().nullable(),
    }),
    annotations: { readOnlyHint: false },
  }, async ({ confirmationId, highValueAck }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    try {
      const result = await previewOrder({
        userId,
        confirmationId,
        highValueAck: highValueAck ?? false,
      });
      return mcpOk("Order preview", {
        confirmationId: result.confirmationId,
        cartHash: result.cartHash,
        restaurantId: result.restaurantId,
        restaurantName: result.restaurantName,
        address: result.address,
        etaMinutes: result.etaMinutes,
        subtotal: result.subtotal,
        deliveryFee: result.deliveryFee,
        total: result.total,
        highValue: result.highValue,
        highValueAckRequired: result.highValueAckRequired,
        expiresAt: result.expiresAt,
        items: result.items,
        blocked: result.blocked,
        blockReason: result.blockReason,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return mcpError(message);
    }
  });

  // ------------------------------------------------------------------
  // Tool: place_order
  // ------------------------------------------------------------------
  server.registerTool("place_order", {
    title: "Place Order",
    description: "Place a previewed order using its confirmation ID. Idempotent.",
    inputSchema: z.object({
      confirmationId: z.string().describe("Confirmation ID from preview_order"),
      highValueAck: z.boolean().optional().describe("Acknowledge high-value (>₹2000)"),
    }),
    outputSchema: z.object({
      orderId: z.string(),
      confirmationId: z.string(),
      status: z.string(),
      total: z.number(),
      etaMinutes: z.number(),
      idempotent: z.boolean(),
    }),
    annotations: { readOnlyHint: false },
  }, async ({ confirmationId, highValueAck }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    try {
      const result = await placeOrder({
        userId,
        confirmationId,
        highValueAck: highValueAck ?? false,
      });
      return mcpOk("Order placed", {
        orderId: result.orderId,
        confirmationId: result.confirmationId,
        status: result.status,
        total: result.total,
        etaMinutes: result.etaMinutes,
        idempotent: result.idempotent,
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return mcpError(message);
    }
  });

  // ------------------------------------------------------------------
  // Tool: track_order
  // ------------------------------------------------------------------
  server.registerTool("track_order", {
    title: "Track Order",
    description: "Track an order by ID with event history.",
    inputSchema: z.object({
      orderId: z.string().describe("Order ID"),
    }),
    outputSchema: z.object({
      order: z.object({
        id: z.string(),
        restaurantId: z.string(),
        restaurantName: z.string(),
        subtotal: z.number(),
        deliveryFee: z.number(),
        total: z.number(),
        address: z.string(),
        etaMinutes: z.number(),
        placedAt: z.string(),
        cancelledAt: z.string().nullable(),
        confirmationId: z.string(),
      }),
      events: z.array(z.object({
        status: z.string(),
        at: z.string(),
      })),
    }),
    annotations: { readOnlyHint: true },
  }, async ({ orderId }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    const db = getDb();
    const [order] = await db
      .select({
        id: schema.orders.id,
        restaurantId: schema.orders.restaurantId,
        restaurantName: schema.orders.restaurantName,
        subtotal: schema.orders.subtotal,
        deliveryFee: schema.orders.deliveryFee,
        total: schema.orders.total,
        address: schema.orders.address,
        etaMinutes: schema.orders.etaMinutes,
        placedAt: schema.orders.placedAt,
        cancelledAt: schema.orders.cancelledAt,
        confirmationId: schema.orders.confirmationId,
        userId: schema.orders.userId,
      })
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    if (!order) return mcpError("Order not found");
    if (order.userId !== userId) return mcpError("Order belongs to another user");
    const events = await db
      .select({
        status: schema.orderEvents.status,
        at: schema.orderEvents.at,
      })
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, orderId))
      .orderBy(schema.orderEvents.at);
    return mcpOk("Order tracking", {
      order: {
        id: order.id,
        restaurantId: order.restaurantId,
        restaurantName: order.restaurantName,
        subtotal: Number(order.subtotal),
        deliveryFee: Number(order.deliveryFee),
        total: Number(order.total),
        address: order.address,
        etaMinutes: order.etaMinutes,
        placedAt: order.placedAt.toISOString(),
        cancelledAt: order.cancelledAt?.toISOString() ?? null,
        confirmationId: order.confirmationId,
      },
      events: events.map((e: any) => ({
        status: e.status,
        at: new Date(String(e.at)).toISOString(),
      })),
    });
  });

  // ------------------------------------------------------------------
  // Tool: cancel_order
  // ------------------------------------------------------------------
  server.registerTool("cancel_order", {
    title: "Cancel Order",
    description: "Cancel an order. Allowed until OUT_FOR_DELIVERY.",
    inputSchema: z.object({
      orderId: z.string().describe("Order ID"),
    }),
    outputSchema: z.object({
      ok: z.boolean(),
      orderId: z.string(),
      status: z.string(),
    }),
    annotations: { readOnlyHint: false },
  }, async ({ orderId }: any, ctx: any) => {
    const userId = await userIdFromToken(ctx.http?.authInfo);
    if (!userId) return mcpError("Not authenticated");
    const originResp = checkOrigin(ctx.http?.req as Request);
    if (originResp) return mcpError("Origin not allowed");
    const db = getDb();
    const [order] = await db
      .select({
        id: schema.orders.id,
        userId: schema.orders.userId,
        cancelledAt: schema.orders.cancelledAt,
      })
      .from(schema.orders)
      .where(eq(schema.orders.id, orderId))
      .limit(1);
    if (!order) return mcpError("Order not found");
    if (order.userId !== userId) return mcpError("Order belongs to another user");
    if (order.cancelledAt) return mcpError("Order already cancelled");
    const [latest] = await db
      .select({ status: schema.orderEvents.status })
      .from(schema.orderEvents)
      .where(eq(schema.orderEvents.orderId, orderId))
      .orderBy(desc(schema.orderEvents.at))
      .limit(1);
    const nonCancellable = ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
    if (latest && nonCancellable.includes(latest.status)) {
      return mcpError("Order cannot be cancelled at this stage");
    }
    await db
      .update(schema.orders)
      .set({ cancelledAt: new Date() })
      .where(eq(schema.orders.id, orderId));
    await db.insert(schema.orderEvents).values({
      orderId,
      status: "CANCELLED",
      at: new Date(),
    });
    return mcpOk("Order cancelled", { ok: true, orderId, status: "CANCELLED" });
  });
};

/* ------------------------------------------------------------------ */
/* Route handler                                                      */
/* ------------------------------------------------------------------ */

const mcpHandler = createMcpHandler(initializeServer, {
  serverInfo: { name: "twiggy-genie", version: "1.0.0" },
});

const authenticatedHandler = withMcpAuth(mcpHandler, verifyMcpToken, {
  required: true,
});

export const runtime = "nodejs";
export const GET = authenticatedHandler;
export const POST = authenticatedHandler;
export const DELETE = authenticatedHandler;
export const PATCH = authenticatedHandler;
export const PUT = authenticatedHandler;
export const OPTIONS = authenticatedHandler;
