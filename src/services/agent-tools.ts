/**
 * Tool definitions for the Genie agent. Each tool wraps a commerce service
 * call with a zod input schema and typed output. The agent can call these
 * tools but never place_order (confirmation happens via preview/place REST).
 *
 * Tools are created via createAgentTools(userId) so the authenticated userId
 * is captured in closures — no reliance on HTTP request context inside tools.
 */

import { z } from "zod";
import { tool } from "ai";
import { getDb, schema } from "@/db/client";
import { eq, desc } from "drizzle-orm";
import {
  searchRestaurants,
  type RestaurantCard,
} from "@/services/catalog.service";
import { getMenu, type DishCard } from "@/services/catalog.service";
import {
  viewCart,
  modifyCart,
  type CartView,
} from "@/services/cart.service";
import {
  previewOrder,
  type PreviewResult,
} from "@/services/checkout.service";
import type { Allergen } from "@/lib/rules";

/** Context passed to every tool execute function. */
export interface AgentToolContext {
  userId: string;
}

/** Factory: create all agent tools bound to an authenticated user. */
export function createAgentTools(userId: string) {
  /** Fetch the caller's profile. */
  async function agentProfile() {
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
  /* Tool: search_restaurants                                           */
  /* ------------------------------------------------------------------ */

  const searchRestaurantsTool = tool({
    description:
      "Search restaurants in the user's city. Filters: cuisine, dish name, diet, " +
      "allergens to avoid, max price, min rating, max ETA, spice range, open only. " +
      "Returns restaurants sorted by rating (default), ETA, or price. Never returns " +
      "restaurant descriptions.",
    inputSchema: z.object({
      cuisine: z.string().optional().describe("Cuisine type (e.g. 'South Indian')"),
      dish: z.string().optional().describe("Dish name keyword"),
      diet: z
        .enum(["veg", "jain", "eggetarian", "nonveg"])
        .optional()
        .describe("Dietary preference"),
      allergens: z
        .array(z.string())
        .optional()
        .describe("Allergens to avoid (e.g. ['peanut'])"),
      maxPrice: z.number().optional().describe("Maximum price per dish"),
      minRating: z.number().optional().describe("Minimum rating"),
      maxEta: z.number().optional().describe("Maximum ETA in minutes"),
      minSpice: z.number().optional().describe("Minimum spice level 0-5"),
      maxSpice: z.number().optional().describe("Maximum spice level 0-5"),
      openOnly: z.boolean().optional().describe("Only open restaurants"),
      orderBy: z
        .enum(["rating", "eta", "price"])
        .optional()
        .describe("Sort order"),
      limit: z.number().optional().describe("Max results (default 5, max 20)"),
    }),
    execute: async (input) => {
      const profile = await agentProfile();
      if (!profile) {
        return { error: "NOT_FOUND", message: "Profile not found" };
      }
      const result = await searchRestaurants({
        userId,
        city: profile.city,
        lat: Number(profile.lat),
        lng: Number(profile.lng),
        cuisine: input.cuisine,
        dish: input.dish,
        diet: input.diet ?? null,
        allergens: (input.allergens ?? []) as Allergen[],
        maxPrice: input.maxPrice,
        minRating: input.minRating,
        maxEta: input.maxEta,
        minSpice: input.minSpice,
        maxSpice: input.maxSpice,
        openOnly: input.openOnly,
        orderBy: input.orderBy,
        limit: input.limit,
      });
      return {
        restaurants: result.restaurants.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          rating: r.rating,
          priceBand: r.priceBand,
          isOpen: r.isOpen,
          openMinute: r.openMinute,
          closeMinute: r.closeMinute,
          lat: r.lat,
          lng: r.lng,
          etaMinutes: r.etaMinutes,
          openNow: r.openNow,
        })),
        total: result.total,
      } as { restaurants: RestaurantCard[]; total: number };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: get_menu                                                     */
  /* ------------------------------------------------------------------ */

  const getMenuTool = tool({
    description:
      "Get a restaurant's menu with per-dish allowed/blocked_reason flags based " +
      "on the user's diet and allergens. Returns dish ID, name, price, spice, " +
      "veg type, allergens, prep time, and whether the dish is allowed.",
    inputSchema: z.object({
      restaurantId: z.string().describe("Restaurant ID"),
      diet: z
        .enum(["veg", "jain", "eggetarian", "nonveg"])
        .optional()
        .describe("Dietary preference override"),
      allergens: z
        .array(z.string())
        .optional()
        .describe("Allergens to avoid"),
    }),
    execute: async (input) => {
      const result = await getMenu({
        userId,
        restaurantId: input.restaurantId,
        diet: input.diet ?? null,
        allergens: (input.allergens ?? []) as Allergen[],
      });
      return {
        restaurant: {
          id: result.restaurant.id,
          name: result.restaurant.name,
          isOpen: result.restaurant.isOpen,
          openNow: result.restaurant.openNow,
        },
        dishes: result.dishes.map((d) => ({
          id: d.id,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          prepMinutes: d.prepMinutes,
          rating: d.rating,
          allowed: d.allowed,
          blockedReason: d.blockedReason,
        })),
      } as { restaurant: { id: string; name: string; isOpen: boolean; openNow: boolean }; dishes: DishCard[] };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: add_to_cart                                                  */
  /* ------------------------------------------------------------------ */

  const addToCartTool = tool({
    description:
      "Add or replace dishes in the user's cart. One restaurant per cart. " +
      "Provide dishId -> quantity map. Quantity 0 removes the line. " +
      "Returns the updated cart view.",
    inputSchema: z.object({
      restaurantId: z.string().describe("Restaurant ID"),
      items: z
        .record(z.string(), z.number())
        .describe("Map of dishId to quantity (0 to remove)"),
      replace: z.boolean().optional().describe("Replace entire cart"),
    }),
    execute: async (input) => {
      const result = await modifyCart({
        userId,
        restaurantId: input.restaurantId,
        items: input.items,
        replace: input.replace,
      });
      return result as CartView;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: view_cart                                                    */
  /* ------------------------------------------------------------------ */

  const viewCartTool = tool({
    description: "View the user's current cart: items, subtotal, restaurant, version.",
    inputSchema: z.object({}),
    execute: async () => {
      return viewCart(userId) as Promise<CartView>;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: preview_order                                                */
  /* ------------------------------------------------------------------ */

  const previewOrderTool = tool({
    description:
      "Preview an order from the current cart. Runs full policy re-check: " +
      "diet, allergens, restaurant open status, high-value (>₹2000) gate. " +
      "Returns a confirmation ID and snapshot. High-value orders require " +
      "highValueAck=true before placing.",
    inputSchema: z.object({
      confirmationId: z.string().optional().describe("Re-preview existing confirmation"),
      highValueAck: z.boolean().optional().describe("Acknowledge high-value (>₹2000)"),
    }),
    execute: async (input) => {
      const result = await previewOrder({
        userId,
        confirmationId: input.confirmationId,
        highValueAck: input.highValueAck,
      });
      return result as PreviewResult;
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: track_order                                                  */
  /* ------------------------------------------------------------------ */

  const trackOrderTool = tool({
    description:
      "Track an order by ID. Returns order details and event history " +
      "(PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, CANCELLED).",
    inputSchema: z.object({
      orderId: z.string().describe("Order ID"),
    }),
    execute: async (input) => {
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
        .where(eq(schema.orders.id, input.orderId))
        .limit(1);
      if (!order) {
        return { error: "NOT_FOUND", message: "Order not found" };
      }
      if (order.userId !== userId) {
        return { error: "FORBIDDEN", message: "Order belongs to another user" };
      }
      const events = await db
        .select({
          status: schema.orderEvents.status,
          at: schema.orderEvents.at,
        })
        .from(schema.orderEvents)
        .where(eq(schema.orderEvents.orderId, input.orderId))
        .orderBy(schema.orderEvents.at);
      return { order, events };
    },
  });

  /* ------------------------------------------------------------------ */
  /* Tool: cancel_order                                                 */
  /* ------------------------------------------------------------------ */

  const cancelOrderTool = tool({
    description:
      "Cancel an order. Allowed until OUT_FOR_DELIVERY. Returns the updated order.",
    inputSchema: z.object({
      orderId: z.string().describe("Order ID"),
    }),
    execute: async (input) => {
      const db = getDb();
      const [order] = await db
        .select({
          id: schema.orders.id,
          userId: schema.orders.userId,
          cancelledAt: schema.orders.cancelledAt,
        })
        .from(schema.orders)
        .where(eq(schema.orders.id, input.orderId))
        .limit(1);
      if (!order) {
        return { error: "NOT_FOUND", message: "Order not found" };
      }
      if (order.userId !== userId) {
        return { error: "FORBIDDEN", message: "Order belongs to another user" };
      }
      if (order.cancelledAt) {
        return { error: "ALREADY_CANCELLED", message: "Order already cancelled" };
      }
      const [latest] = await db
        .select({ status: schema.orderEvents.status })
        .from(schema.orderEvents)
        .where(eq(schema.orderEvents.orderId, input.orderId))
        .orderBy(desc(schema.orderEvents.at))
        .limit(1);
      const nonCancellable = ["OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"];
      if (latest && nonCancellable.includes(latest.status)) {
        return { error: "NOT_CANCELLABLE", message: "Order cannot be cancelled at this stage" };
      }
      await db
        .update(schema.orders)
        .set({ cancelledAt: new Date() })
        .where(eq(schema.orders.id, input.orderId));
      await db.insert(schema.orderEvents).values({
        orderId: input.orderId,
        status: "CANCELLED",
        at: new Date(),
      });
      return { ok: true, orderId: input.orderId, status: "CANCELLED" };
    },
  });

  return {
    search_restaurants: searchRestaurantsTool,
    get_menu: getMenuTool,
    add_to_cart: addToCartTool,
    view_cart: viewCartTool,
    preview_order: previewOrderTool,
    track_order: trackOrderTool,
    cancel_order: cancelOrderTool,
  };
}
