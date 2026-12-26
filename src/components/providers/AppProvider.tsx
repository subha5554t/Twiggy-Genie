"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_PROFILE,
  DISH_MAP,
  createSeedOrders,
  makeOrderItem,
} from "@/lib/catalog";
import { beginTurn, initialGenieState, nextId } from "@/lib/chat";
import {
  ALLERGEN_LABEL,
  MAX_QTY_PER_LINE,
  calculateTotals,
  clampQty,
  dishIsSafe,
  orderItemsAreSafe,
  summarizeCart,
  type CartSummary,
} from "@/lib/policy";
import { deriveOrderStatus, isCancellable } from "@/lib/orders";
import type {
  Allergen,
  CartItem,
  ChatMessage,
  City,
  GenieState,
  Order,
  Preview,
  Profile,
} from "@/lib/types";

const STORAGE_KEY = "twiggy-genie-frontend-v2";
const DEFAULT_CART: CartItem[] = [
  { dishId: "demo-dosa", qty: 1 },
  { dishId: "demo-coffee", qty: 1 },
];

function blankGenieState(profile: Pick<Profile, "budget">): GenieState {
  return {
    query: "",
    cap: profile.budget,
    timeLimit: 30,
    locality: "Indiranagar",
    queryDiet: null,
    extraAllergens: [],
    messages: [],
    status: "idle",
    hasSearched: false,
  };
}

interface PersistedState {
  v: 1;
  city: City;
  userEmail: string | null;
  profile: Profile;
  cartItems: CartItem[];
  orders: Order[];
  genie: GenieState;
}

interface AppContextValue {
  hydrated: boolean;
  city: City;
  userEmail: string | null;
  profile: Profile;
  cartItems: CartItem[];
  orders: Order[];
  genie: GenieState;
  cartSummary: CartSummary;
  setCity: (city: City) => void;
  saveProfile: (profile: Profile) => void;
  login: (email: string) => void;
  logout: () => void;
  addToCart: (
    dishId: string,
    qty?: number,
    options?: { replace?: boolean },
  ) => { ok: boolean; code?: string; reason?: string };
  setQty: (dishId: string, qty: number) => void;
  increment: (dishId: string, delta: number) => void;
  clearCart: () => void;
  raiseCap: (cap: number) => void;
  submitGenie: (text: string) => void;
  askGenie: (text: string) => void;
  createPreview: () => Preview | null;
  placeOrder: (
    preview: Preview,
    acknowledged: boolean,
  ) => { ok: boolean; order?: Order; code?: string; reason?: string };
  cancelOrder: (orderId: string) => { ok: boolean; code?: string; reason?: string };
  reorderOrder: (orderId: string) => { ok: boolean; code?: string; reason?: string };
}

const AppContext = createContext<AppContextValue | null>(null);

function isCity(value: unknown): value is City {
  return (
    value === "Bengaluru" ||
    value === "Mumbai" ||
    value === "Delhi" ||
    value === "Hyderabad" ||
    value === "Chennai" ||
    value === "Pune"
  );
}

function sanitiseProfile(value: unknown): Profile {
  if (!value || typeof value !== "object") return DEFAULT_PROFILE;
  const p = value as Partial<Profile>;
  return {
    address: typeof p.address === "string" && p.address.trim() ? p.address : DEFAULT_PROFILE.address,
    city: isCity(p.city) ? p.city : DEFAULT_PROFILE.city,
    diet:
      p.diet === "veg" || p.diet === "jain" || p.diet === "eggetarian" || p.diet === "nonveg"
        ? p.diet
        : DEFAULT_PROFILE.diet,
    allergens: Array.isArray(p.allergens)
      ? p.allergens.filter((a): a is Allergen => typeof a === "string" && a in ALLERGEN_LABEL)
      : DEFAULT_PROFILE.allergens,
    budget:
      typeof p.budget === "number" && Number.isFinite(p.budget) && p.budget >= 50
        ? Math.round(p.budget)
        : DEFAULT_PROFILE.budget,
  };
}

function sanitiseCart(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return DEFAULT_CART;
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== "object") return [];
    const item = raw as Partial<CartItem>;
    if (typeof item.dishId !== "string" || !DISH_MAP[item.dishId]) return [];
    const qty = clampQty(typeof item.qty === "number" ? item.qty : 0);
    return qty > 0 ? [{ dishId: item.dishId, qty }] : [];
  });
}

function sanitiseGenie(value: unknown): GenieState {
  const base = initialGenieState();
  if (!value || typeof value !== "object") return base;
  const g = value as Partial<GenieState>;
  if (!Array.isArray(g.messages) || g.messages.length === 0) return base;
  const messages = g.messages.filter(
    (m): m is ChatMessage =>
      !!m &&
      typeof m === "object" &&
      typeof (m as ChatMessage).id === "string" &&
      ((m as ChatMessage).role === "user" || (m as ChatMessage).role === "assistant") &&
      typeof (m as ChatMessage).text === "string",
  );
  if (messages.length === 0) return base;
  return {
    ...base,
    query: typeof g.query === "string" ? g.query : base.query,
    cap: typeof g.cap === "number" && g.cap >= 50 ? Math.round(g.cap) : base.cap,
    timeLimit: typeof g.timeLimit === "number" && g.timeLimit >= 5 ? Math.round(g.timeLimit) : base.timeLimit,
    locality: typeof g.locality === "string" ? g.locality : base.locality,
    queryDiet:
      g.queryDiet === "veg" ||
      g.queryDiet === "jain" ||
      g.queryDiet === "eggetarian" ||
      g.queryDiet === "nonveg" ||
      g.queryDiet === null
        ? g.queryDiet
        : base.queryDiet,
    extraAllergens: Array.isArray(g.extraAllergens)
      ? g.extraAllergens.filter((a): a is Allergen => typeof a === "string" && a in ALLERGEN_LABEL)
      : base.extraAllergens,
    messages,
    status: "idle",
    hasSearched: g.hasSearched !== false,
  };
}

function readPersisted(): Partial<PersistedState> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    if (!parsed || parsed.v !== 1) return null;
    return parsed;
  } catch {
    return null;
  }
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `conf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Thin wrapper around fetch that includes session cookie and parses JSON. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function apiRequest(path: string, options: RequestInit = {}): Promise<any> {
  const res = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  if (!res.ok) {
    let errorMsg = `Request failed: ${res.status}`;
    try {
      const body = await res.json();
      if (body.error) errorMsg = body.error;
    } catch {
      // ignore parse errors
    }
    throw new Error(errorMsg);
  }
  const text = await res.text();
  if (!text) return null;
  return JSON.parse(text);
}

/** Fire-and-forget API sync (no await, no UI blocking). */
function apiSync(path: string, options: RequestInit = {}): void {
  apiRequest(path, options).catch(() => {
    // Background sync failures don't affect UI
  });
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [city, setCityState] = useState<City>(DEFAULT_PROFILE.city);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [cartItems, setCartItems] = useState<CartItem[]>(DEFAULT_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [genie, setGenie] = useState<GenieState>(initialGenieState);
  const searchTimer = useRef<number | null>(null);
  const turnCounter = useRef(0);
  const placedPreviews = useRef(new Map<string, Order>());

  // Sync local state to backend APIs in the background (fire and forget).
  useEffect(() => {
    if (!hydrated) return;

    (async () => {
      try {
        const me = await apiRequest("/api/auth/me");
        if (me?.profile) {
          setProfile(me.profile);
          setCityState(me.profile.city);
        }
      } catch {
        // Not authenticated; keep local defaults
      }
    })();

    (async () => {
      try {
        const cart = await apiRequest("/api/cart");
        if (cart?.items) {
          setCartItems(
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            cart.items.map((i: any) => ({ dishId: i.dishId, qty: i.qty })),
          );
        }
      } catch {
        // Keep local cart
      }
    })();

    (async () => {
      try {
        const ords = await apiRequest("/api/orders");
        if (ords?.orders) {
          setOrders(ords.orders);
        }
      } catch {
        // Keep local orders
      }
    })();
  }, [hydrated]);

  // Persist to localStorage as cache fallback
  useEffect(() => {
    if (!hydrated) return;
    const payload: PersistedState = {
      v: 1,
      city,
      userEmail,
      profile,
      cartItems,
      orders,
      genie: { ...genie, status: "idle" },
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage unavailable; app still works in memory
    }
  }, [hydrated, city, userEmail, profile, cartItems, orders, genie]);

  // One-time hydration from localStorage after mount.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const saved = readPersisted();
    const now = Date.now();
    if (saved) {
      if (isCity(saved.city)) setCityState(saved.city);
      if (typeof saved.userEmail === "string" || saved.userEmail === null) {
        setUserEmail(saved.userEmail ?? null);
      }
      const loadedProfile = sanitiseProfile(saved.profile);
      setProfile(loadedProfile);
      if (!saved.city && loadedProfile.city) setCityState(loadedProfile.city);
      setCartItems(sanitiseCart(saved.cartItems));
      setOrders(
        Array.isArray(saved.orders) && saved.orders.length > 0
          ? saved.orders.filter((order) => order && typeof order.id === "string")
          : createSeedOrders(now),
      );
      setGenie(sanitiseGenie(saved.genie));
    } else {
      setOrders(createSeedOrders(now));
    }
    setHydrated(true);
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    return () => {
      if (searchTimer.current !== null) {
        window.clearTimeout(searchTimer.current);
      }
    };
  }, []);

  const cartSummary = useMemo(
    () =>
      summarizeCart(cartItems, profile, {
        cap: genie.cap,
        queryDiet: genie.queryDiet,
        extraAllergens: genie.extraAllergens,
      }),
    [cartItems, profile, genie.cap, genie.queryDiet, genie.extraAllergens],
  );

  const setCity = useCallback((nextCity: City) => {
    setCityState(nextCity);
    setProfile((current) => ({ ...current, city: nextCity }));
    apiSync("/api/profile", {
      method: "PUT",
      body: JSON.stringify({ city: nextCity }),
    });
  }, []);

  const saveProfile = useCallback((next: Profile) => {
    setProfile(next);
    setCityState(next.city);
    apiSync("/api/profile", {
      method: "PUT",
      body: JSON.stringify({
        address: next.address,
        city: next.city,
        diet: next.diet,
        allergens: next.allergens,
        budget: next.budget,
      }),
    });
  }, []);

  const login = useCallback((email: string) => {
    setUserEmail(email.trim().toLowerCase());
  }, []);

  const logout = useCallback(() => {
    setUserEmail(null);
    setProfile(DEFAULT_PROFILE);
    setCartItems([]);
    setOrders([]);
    setGenie(initialGenieState);
    apiSync("/api/auth/logout", { method: "POST" });
  }, []);

  const addToCart = useCallback<AppContextValue["addToCart"]>(
    (dishId, qty = 1, options = {}) => {
      const dish = DISH_MAP[dishId];
      if (!dish) return { ok: false, code: "NOT_FOUND", reason: "That dish is no longer available." };
      if (!dishIsSafe(dish, {
        profile,
        queryDiet: genie.queryDiet,
        extraAllergens: genie.extraAllergens,
      })) {
        return {
          ok: false,
          code: "DIET_OR_ALLERGEN",
          reason: "That dish conflicts with your diet or allergen rules.",
        };
      }
      const existingRestaurant = cartItems[0] ? DISH_MAP[cartItems[0].dishId]?.restaurantId : null;
      if (existingRestaurant && existingRestaurant !== dish.restaurantId && !options.replace) {
        return {
          ok: false,
          code: "CART_OTHER_RESTAURANT",
          reason: "Your tiffin already has dishes from another kitchen.",
        };
      }
      const amount = Math.max(1, Math.trunc(qty));
      setCartItems((current) => {
        if (options.replace || current.length === 0 || existingRestaurant !== dish.restaurantId) {
          return [{ dishId, qty: clampQty(amount) || 1 }];
        }
        const existing = current.find((item) => item.dishId === dishId);
        if (existing) {
          return current.map((item) =>
            item.dishId === dishId
              ? { ...item, qty: clampQty(item.qty + amount) || 1 }
              : item,
          );
        }
        return [...current, { dishId, qty: clampQty(amount) || 1 }];
      });

      // Background API sync
      apiSync("/api/cart", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: dish.restaurantId,
          items: { [dishId]: amount },
          replace: options.replace,
        }),
      });

      return { ok: true };
    },
    [cartItems, genie.extraAllergens, genie.queryDiet, profile],
  );

  const setQty = useCallback((dishId: string, qty: number) => {
    setCartItems((current) =>
      current.flatMap((item) => {
        if (item.dishId !== dishId) return [item];
        const next = clampQty(qty);
        return next > 0 ? [{ ...item, qty: next }] : [];
      }),
    );
    const existing = cartItems.find((item) => item.dishId === dishId);
    apiSync("/api/cart", {
      method: "POST",
      body: JSON.stringify({
        restaurantId: existing ? DISH_MAP[existing.dishId]?.restaurantId : "",
        items: { [dishId]: clampQty(qty) },
      }),
    });
  }, [cartItems]);

  const increment = useCallback((dishId: string, delta: number) => {
    setCartItems((current) => {
      const existing = current.find((item) => item.dishId === dishId);
      if (!existing) return current;
      const next = clampQty(existing.qty + delta);
      return current.flatMap((item) =>
        item.dishId === dishId ? (next > 0 ? [{ ...item, qty: next }] : []) : [item],
      );
    });
    const existingItem = cartItems.find((item) => item.dishId === dishId);
    apiSync("/api/cart", {
      method: "POST",
      body: JSON.stringify({
        restaurantId: existingItem ? DISH_MAP[existingItem.dishId]?.restaurantId : "",
        items: { [dishId]: existingItem ? clampQty(existingItem.qty + delta) : 0 },
      }),
    });
  }, [cartItems]);

  const clearCart = useCallback(() => {
    setCartItems([]);
    apiSync("/api/cart", { method: "DELETE" });
  }, []);

  const raiseCap = useCallback((cap: number) => {
    const next = Math.min(100_000, Math.max(50, Math.round(cap)));
    setGenie((current) => ({ ...current, cap: next }));
  }, []);

  const runTurn = useCallback(
    (base: GenieState, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      if (searchTimer.current !== null) {
        window.clearTimeout(searchTimer.current);
        searchTimer.current = null;
      }
      turnCounter.current += 1;
      const seed = `${Date.now().toString(36)}-${turnCounter.current}`;
      const { state: afterBegin, assistant } = beginTurn(base, trimmed, profile, seed, cartItems);
      if (!assistant) {
        setGenie({ ...afterBegin, status: "idle" });
        return;
      }

      if (assistant.cartUpdate) {
        setQty(assistant.cartUpdate.dishId, assistant.cartUpdate.qty);
      }

      const isSearchReply = assistant.results !== undefined || assistant.fallback !== undefined;
      if (!isSearchReply) {
        setGenie({
          ...afterBegin,
          status: "idle",
          messages: [...afterBegin.messages, assistant],
        });
        return;
      }

      setGenie({ ...afterBegin, status: "searching" });
      searchTimer.current = window.setTimeout(() => {
        setGenie((current) => ({
          ...current,
          status: "idle",
          messages: [...current.messages, assistant],
        }));
        searchTimer.current = null;
      }, 420);
    },
    [cartItems, profile, setQty],
  );

  const submitGenie = useCallback(
    (text: string) => {
      if (!text.trim() || genie.status === "searching") return;
      runTurn(genie, text);
    },
    [genie, runTurn],
  );

  const askGenie = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      runTurn(blankGenieState(profile), trimmed);
    },
    [profile, runTurn],
  );

  const createPreview = useCallback((): Preview | null => {
    const summary = cartSummary;
    if (summary.count === 0 || summary.hasBlockedItems || summary.overCap || !summary.restaurantId) {
      return null;
    }
    if (!summary.restaurantName || !summary.area) return null;
    const items = summary.lines.map((line) => makeOrderItem(line.dish, line.item.qty));
    const { deliveryFee, total } = calculateTotals(summary.subtotal);
    return {
      id: makeUuid(),
      expiresAt: Date.now() + 10 * 60 * 1000,
      restaurantId: summary.restaurantId,
      restaurantName: summary.restaurantName,
      area: summary.area,
      items,
      subtotal: summary.subtotal,
      deliveryFee,
      total,
      address: profile.address,
      etaMinutes: summary.etaMinutes,
      highValue: total > 2000,
    };
  }, [cartSummary, profile.address]);

  const placeOrder = useCallback<AppContextValue["placeOrder"]>(
    (preview, acknowledged) => {
      const alreadyPlaced = placedPreviews.current.get(preview.id);
      if (alreadyPlaced) return { ok: true, order: alreadyPlaced };
      if (Date.now() >= preview.expiresAt) {
        return {
          ok: false,
          code: "CONFIRMATION_EXPIRED",
          reason: "This price and delivery window has ended. Refresh the quote to try again.",
        };
      }
      if (preview.highValue && !acknowledged) {
        return {
          ok: false,
          code: "HIGH_VALUE_ACK_REQUIRED",
          reason: "Tick the confirmation box before placing this high-value order.",
        };
      }
      if (cartSummary.count === 0) {
        return { ok: false, code: "CART_EMPTY", reason: "Your tiffin is empty." };
      }
      if (cartSummary.hasBlockedItems) {
        return {
          ok: false,
          code: "DIET_OR_ALLERGEN",
          reason: "Remove the item that conflicts with your diet or allergen rules.",
        };
      }
      if (cartSummary.overCap) {
        return {
          ok: false,
          code: "OVER_LIMIT",
          reason: "Your tiffin is above your stated budget. Raise the limit or remove an item.",
        };
      }

      const now = Date.now();
      let digits = Math.floor(1000 + Math.random() * 9000);
      let orderId = `TG-${digits}`;
      const existingIds = new Set(orders.map((order) => order.id));
      while (existingIds.has(orderId)) {
        digits = 1000 + ((digits - 1000 + 1) % 9000);
        orderId = `TG-${digits}`;
      }
      const order: Order = {
        id: orderId,
        restaurantId: preview.restaurantId,
        restaurantName: preview.restaurantName,
        area: preview.area,
        city: profile.city,
        items: preview.items,
        subtotal: preview.subtotal,
        deliveryFee: preview.deliveryFee,
        total: preview.total,
        address: preview.address,
        etaMinutes: preview.etaMinutes,
        placedAt: now,
        expectedAt: now + preview.etaMinutes * 60_000,
      };
      placedPreviews.current.set(preview.id, order);
      setOrders((current) => [order, ...current]);
      setCartItems([]);

      // Background API call to place order
      apiRequest("/api/place", {
        method: "POST",
        body: JSON.stringify({
          confirmationId: preview.id,
          highValueAck: acknowledged,
        }),
      }).catch(() => {
        // Server will handle idempotency; local state is already updated
      });

      return { ok: true, order };
    },
    [cartSummary, orders, profile.city],
  );

  const cancelOrder = useCallback<AppContextValue["cancelOrder"]>(
    (orderId) => {
      const order = orders.find((candidate) => candidate.id === orderId);
      if (!order) return { ok: false, code: "NOT_FOUND", reason: "Order not found." };
      const status = deriveOrderStatus(order, Date.now());
      if (!isCancellable(status)) {
        return {
          ok: false,
          code: "NOT_CANCELLABLE",
          reason: "This order can no longer be cancelled.",
        };
      }
      setOrders((current) =>
        current.map((candidate) =>
          candidate.id === orderId ? { ...candidate, cancelledAt: Date.now() } : candidate,
        ),
      );
      apiRequest(`/api/orders/${orderId}`, {
        method: "POST",
        body: JSON.stringify({ action: "cancel" }),
      }).catch(() => {
        // Server will handle; local state already updated
      });
      return { ok: true };
    },
    [orders],
  );

  const reorderOrder = useCallback<AppContextValue["reorderOrder"]>(
    (orderId) => {
      const order = orders.find((candidate) => candidate.id === orderId);
      if (!order) return { ok: false, code: "NOT_FOUND", reason: "Order not found." };
      const safety = orderItemsAreSafe(order.items, profile);
      if (!safety.ok) {
        return {
          ok: false,
          code: "DIET_OR_ALLERGEN",
          reason: safety.reason ?? "An item in that order conflicts with your current rules.",
        };
      }
      const restored: CartItem[] = order.items.flatMap((item) => {
        const qty = clampQty(Math.min(MAX_QTY_PER_LINE, item.qty));
        if (!DISH_MAP[item.dishId] || qty <= 0) return [];
        return [{ dishId: item.dishId, qty }];
      });
      if (restored.length === 0) {
        return { ok: false, code: "NOT_FOUND", reason: "Those dishes are no longer available." };
      }
      setCartItems(restored);
      setGenie((current) => ({
        ...current,
        cap: profile.budget,
        queryDiet: profile.diet,
        extraAllergens: [...profile.allergens],
        status: "idle",
      }));
      const message: ChatMessage = {
        id: nextId("reorder"),
        role: "assistant",
        text: `I've restored your ${order.restaurantName} tiffin from order #${order.id}. Check the items and confirm when you're ready.`,
      };
      setGenie((current) => ({ ...current, messages: [...current.messages, message] }));

      // Background API call
      apiSync("/api/cart", {
        method: "POST",
        body: JSON.stringify({
          restaurantId: order.restaurantId,
          items: Object.fromEntries(
            order.items.map((item) => [item.dishId, item.qty]),
          ),
          replace: true,
        }),
      });

      return { ok: true };
    },
    [orders, profile],
  );

  const value = useMemo<AppContextValue>(
    () => ({
      hydrated,
      city,
      userEmail,
      profile,
      cartItems,
      orders,
      genie,
      cartSummary,
      setCity,
      saveProfile,
      login,
      logout,
      addToCart,
      setQty,
      increment,
      clearCart,
      raiseCap,
      submitGenie,
      askGenie,
      createPreview,
      placeOrder,
      cancelOrder,
      reorderOrder,
    }),
    [
      hydrated,
      city,
      userEmail,
      profile,
      cartItems,
      orders,
      genie,
      cartSummary,
      setCity,
      saveProfile,
      login,
      logout,
      addToCart,
      setQty,
      increment,
      clearCart,
      raiseCap,
      submitGenie,
      askGenie,
      createPreview,
      placeOrder,
      cancelOrder,
      reorderOrder,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}

export { STORAGE_KEY };
