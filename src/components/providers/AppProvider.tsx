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
import { DEFAULT_PROFILE } from "@/lib/catalog";
import { nextId } from "@/lib/chat";
import {
  ALLERGEN_LABEL,
  MAX_QTY_PER_LINE,
  clampQty,
  summarizeCart,
  type CartSummary,
} from "@/lib/policy";
import type {
  Allergen,
  CartItem,
  ChatDish,
  ChatMessage,
  ChatTraceStep,
  City,
  Diet,
  Dish,
  GenieState,
  Order,
  OrderItem,
  Preview,
  Profile,
  SpiceLevel,
  VegType,
} from "@/lib/types";

/** Chat transcript + dish cache mirror (per signed-in account). */
const CHAT_STORAGE_KEY = "twiggy-genie-chat-v1";
/** Kept for compatibility with older imports. */
const STORAGE_KEY = CHAT_STORAGE_KEY;

const CITIES: readonly City[] = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
];

const SPICE_LABELS = ["Mild", "Mild", "Medium", "Medium-high", "High", "Extra spicy"];

function spiceLabelFor(level: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  return SPICE_LABELS[clamped] ?? "Mild";
}

function isCity(value: unknown): value is City {
  return typeof value === "string" && (CITIES as readonly string[]).includes(value);
}

function isAllergen(value: unknown): value is Allergen {
  return typeof value === "string" && value in ALLERGEN_LABEL;
}

function isDiet(value: unknown): value is Diet {
  return value === "veg" || value === "jain" || value === "eggetarian" || value === "nonveg";
}

function asVegType(value: unknown): VegType {
  return value === "egg" || value === "nonveg" ? value : "veg";
}

function asSpice(value: unknown): SpiceLevel {
  const n = Number(value);
  return (Number.isFinite(n) ? Math.max(0, Math.min(5, Math.round(n))) : 0) as SpiceLevel;
}

interface ActionResult {
  ok: boolean;
  code?: string;
  reason?: string;
}

type PreviewOutcome =
  | { ok: true; preview: Preview }
  | { ok: false; code: string; reason: string };

interface ApiProfile {
  address: string;
  city: string;
  diet: string;
  allergens: string[];
  budget: number;
  lat?: number;
  lng?: number;
}

interface ApiCartLine {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  restaurantId: string;
  vegType?: string;
  jainFriendly?: boolean;
  allergens?: string[];
  prepMinutes?: number;
  spiceLevel?: number;
  rating?: number;
  restaurantName?: string;
  city?: string;
}

interface ApiCart {
  userId?: string;
  restaurantId: string | null;
  restaurantName: string | null;
  version: number;
  items: ApiCartLine[];
  subtotal: number;
  itemCount: number;
}

interface ApiPreviewItem {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  vegType?: string;
  allergens?: string[];
  jainFriendly?: boolean;
}

interface ApiPreview {
  confirmationId: string;
  restaurantId: string;
  restaurantName: string;
  address: string;
  city?: string;
  etaMinutes: number;
  subtotal: number;
  deliveryFee: number;
  total: number;
  highValue: boolean;
  highValueAckRequired?: boolean;
  expiresAt: number;
  items: ApiPreviewItem[];
  warnings?: string[];
}

interface ApiChatResponse {
  content?: string;
  fallback?: boolean;
  error?: string;
  dishes?: ChatDish[];
  preview?: ApiPreview | null;
  requiresHighValueAck?: boolean;
  toolCalls?: string[];
  toolTrace?: ChatTraceStep[];
  cart?: ApiCart | null;
}

interface ApiPlaceResult {
  orderId: string;
  confirmationId: string;
  status: "PLACED";
  total: number;
  etaMinutes: number;
  idempotent: boolean;
}

interface ApiOrderItem {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  vegType?: string;
  allergens?: string[];
  jainFriendly?: boolean;
}

interface ApiOrder {
  id: string;
  restaurantId: string;
  restaurantName: string;
  subtotal: number;
  deliveryFee: number;
  total: number;
  address: string;
  etaMinutes: number;
  placedAt: string;
  cancelledAt: string | null;
  confirmationId?: string;
  city?: string | null;
  status?: string;
  items?: ApiOrderItem[];
}

interface StoredChat {
  email: string;
  messages: ChatMessage[];
  cap: number;
  queryDiet: Diet | null;
  extraAllergens: Allergen[];
  locality?: string;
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
  saveProfile: (profile: Profile) => Promise<ActionResult>;
  authenticate: (
    mode: "login" | "signup",
    email: string,
    password: string,
  ) => Promise<ActionResult>;
  logout: () => void;
  addToCart: (
    dishId: string,
    qty?: number,
    options?: { replace?: boolean },
  ) => Promise<ActionResult>;
  setQty: (dishId: string, qty: number) => Promise<ActionResult>;
  increment: (dishId: string, delta: number) => Promise<ActionResult>;
  clearCart: () => Promise<void>;
  raiseCap: (cap: number) => void;
  submitGenie: (text: string) => Promise<void>;
  askGenie: (text: string) => Promise<void>;
  requestPreview: (options?: {
    highValueAck?: boolean;
    confirmationId?: string;
  }) => Promise<PreviewOutcome>;
  placeOrder: (
    preview: Preview,
    acknowledged: boolean,
  ) => Promise<{ ok: boolean; order?: Order; code?: string; reason?: string }>;
  cancelOrder: (orderId: string) => Promise<ActionResult>;
  reorderOrder: (orderId: string) => Promise<ActionResult>;
  refreshOrders: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function emptyCart(): ApiCart {
  return {
    restaurantId: null,
    restaurantName: null,
    version: 0,
    items: [],
    subtotal: 0,
    itemCount: 0,
  };
}

function freshGenieState(profile: Pick<Profile, "budget" | "city">): GenieState {
  return {
    query: "",
    cap: profile.budget,
    timeLimit: 30,
    locality: profile.city,
    queryDiet: null,
    extraAllergens: [],
    messages: [],
    status: "idle",
    hasSearched: false,
    preview: null,
    requiresHighValueAck: false,
  };
}

function sanitiseProfile(value: unknown): Profile {
  if (!value || typeof value !== "object") return DEFAULT_PROFILE;
  const p = value as Partial<Profile>;
  return {
    address:
      typeof p.address === "string" && p.address.trim() ? p.address : DEFAULT_PROFILE.address,
    city: isCity(p.city) ? p.city : DEFAULT_PROFILE.city,
    diet: isDiet(p.diet) ? p.diet : DEFAULT_PROFILE.diet,
    allergens: Array.isArray(p.allergens)
      ? p.allergens.filter(isAllergen)
      : [...DEFAULT_PROFILE.allergens],
    budget:
      typeof p.budget === "number" && Number.isFinite(p.budget) && p.budget >= 50
        ? Math.round(p.budget)
        : DEFAULT_PROFILE.budget,
  };
}

function sanitiseChatDish(raw: unknown): ChatDish | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Partial<ChatDish>;
  if (typeof d.id !== "string" || typeof d.name !== "string") return null;
  if (typeof d.restaurantId !== "string") return null;
  return {
    id: d.id,
    name: d.name,
    restaurantId: d.restaurantId,
    restaurantName: typeof d.restaurantName === "string" ? d.restaurantName : "Restaurant",
    area: typeof d.area === "string" ? d.area : "",
    city: typeof d.city === "string" ? d.city : "",
    cuisine: typeof d.cuisine === "string" ? d.cuisine : "",
    price: Number(d.price) || 0,
    etaMinutes: Number(d.etaMinutes) || 20,
    spice: Number(d.spice) || 0,
    spiceLabel: typeof d.spiceLabel === "string" ? d.spiceLabel : "Mild",
    vegType: asVegType(d.vegType),
    jainFriendly: Boolean(d.jainFriendly),
    allergens: Array.isArray(d.allergens)
      ? d.allergens.filter((a): a is string => typeof a === "string")
      : [],
    rating: Number(d.rating) || 0,
    tags: Array.isArray(d.tags) ? d.tags.filter((t): t is string => typeof t === "string") : [],
  };
}

function sanitiseDishes(raw: unknown): ChatDish[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(sanitiseChatDish).filter((d): d is ChatDish => d !== null);
}

function isTraceStep(raw: unknown): raw is ChatTraceStep {
  if (!raw || typeof raw !== "object") return false;
  const t = raw as Partial<ChatTraceStep>;
  return typeof t.tool === "string" && typeof t.summary === "string";
}

function isChatMessage(raw: unknown): raw is ChatMessage {
  if (!raw || typeof raw !== "object") return false;
  const m = raw as Partial<ChatMessage>;
  return (
    typeof m.id === "string" &&
    (m.role === "user" || m.role === "assistant") &&
    typeof m.text === "string"
  );
}

function readStoredChat(
  email: string,
  base: GenieState,
): { genie: GenieState; dishes: ChatDish[] } {
  if (typeof window === "undefined" || !email) return { genie: base, dishes: [] };
  try {
    const raw = window.localStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return { genie: base, dishes: [] };
    const parsed = JSON.parse(raw) as Partial<StoredChat>;
    if (!parsed || parsed.email !== email || !Array.isArray(parsed.messages)) {
      return { genie: base, dishes: [] };
    }
    const messages = parsed.messages
      .filter(isChatMessage)
      .slice(-40)
      .map((m) => ({
        ...m,
        dishes: m.dishes ? sanitiseDishes(m.dishes) : undefined,
      }));
    const dishes: ChatDish[] = [];
    for (const m of messages) {
      if (m.dishes) dishes.push(...m.dishes);
    }
    return {
      genie: {
        ...base,
        messages,
        cap:
          typeof parsed.cap === "number" && parsed.cap >= 50
            ? Math.min(100_000, Math.round(parsed.cap))
            : base.cap,
        queryDiet: isDiet(parsed.queryDiet) ? parsed.queryDiet : null,
        extraAllergens: Array.isArray(parsed.extraAllergens)
          ? parsed.extraAllergens.filter(isAllergen)
          : [],
        locality:
          typeof parsed.locality === "string" && parsed.locality
            ? parsed.locality
            : base.locality,
        hasSearched: messages.length > 0,
        status: "idle",
        preview: null,
        requiresHighValueAck: false,
      },
      dishes,
    };
  } catch {
    return { genie: base, dishes: [] };
  }
}

export function dishFromChat(d: ChatDish): Dish {
  const spice = asSpice(d.spice);
  return {
    id: d.id,
    name: d.name,
    restaurantId: d.restaurantId,
    restaurantName: d.restaurantName || "Restaurant",
    area: d.area || d.city || "Bengaluru",
    city: isCity(d.city) ? d.city : "Bengaluru",
    cuisine: d.cuisine ?? "",
    price: Number(d.price) || 0,
    etaMinutes: Number(d.etaMinutes) || 20,
    spice,
    spiceLabel: d.spiceLabel || spiceLabelFor(spice),
    vegType: asVegType(d.vegType),
    jainFriendly: Boolean(d.jainFriendly),
    allergens: Array.isArray(d.allergens) ? d.allergens.filter(isAllergen) : [],
    rating: Number(d.rating) || 0,
    tags: Array.isArray(d.tags) ? d.tags : [],
  };
}

function dishFromCartLine(line: ApiCartLine): Dish {
  const spice = asSpice(line.spiceLevel);
  return {
    id: line.dishId,
    name: line.name,
    restaurantId: line.restaurantId,
    restaurantName: line.restaurantName ?? "Restaurant",
    area: line.city ?? "",
    city: isCity(line.city) ? line.city : "Bengaluru",
    cuisine: "",
    price: Number(line.unitPrice) || 0,
    etaMinutes: (Number(line.prepMinutes) || 15) + 15,
    spice,
    spiceLabel: spiceLabelFor(spice),
    vegType: asVegType(line.vegType),
    jainFriendly: Boolean(line.jainFriendly),
    allergens: Array.isArray(line.allergens) ? line.allergens.filter(isAllergen) : [],
    rating: Number(line.rating) || 0,
    tags: [],
  };
}

function toUiPreview(p: ApiPreview, fallbackCity: City): Preview {
  return {
    id: p.confirmationId,
    expiresAt: Number(p.expiresAt),
    restaurantId: p.restaurantId,
    restaurantName: p.restaurantName,
    area: isCity(p.city) ? p.city : fallbackCity,
    items: (p.items ?? []).map((item) => ({
      dishId: item.dishId,
      name: item.name,
      qty: item.qty,
      unitPrice: Number(item.unitPrice),
      vegType: asVegType(item.vegType),
      allergens: Array.isArray(item.allergens) ? item.allergens.filter(isAllergen) : [],
      jainFriendly: Boolean(item.jainFriendly),
    })),
    subtotal: Number(p.subtotal),
    deliveryFee: Number(p.deliveryFee),
    total: Number(p.total),
    address: p.address,
    etaMinutes: Number(p.etaMinutes),
    highValue: Boolean(p.highValue),
    warnings: Array.isArray(p.warnings) ? p.warnings.map(String) : [],
  };
}

function mapApiOrder(o: ApiOrder, fallbackCity: City): Order {
  const placedAt = Date.parse(o.placedAt) || Date.now();
  const city: City = isCity(o.city) ? o.city : fallbackCity;
  const etaMinutes = Number(o.etaMinutes) || 0;
  const items: OrderItem[] = (o.items ?? []).map((item) => ({
    dishId: item.dishId,
    name: item.name,
    qty: Number(item.qty),
    unitPrice: Number(item.unitPrice),
    vegType: asVegType(item.vegType),
    allergens: Array.isArray(item.allergens) ? item.allergens.filter(isAllergen) : [],
    jainFriendly: Boolean(item.jainFriendly),
  }));
  return {
    id: o.id,
    restaurantId: o.restaurantId,
    restaurantName: o.restaurantName,
    area: city,
    city,
    items,
    subtotal: Number(o.subtotal),
    deliveryFee: Number(o.deliveryFee),
    total: Number(o.total),
    address: o.address,
    etaMinutes,
    placedAt,
    expectedAt: placedAt + etaMinutes * 60_000,
    cancelledAt: o.cancelledAt ? Date.parse(o.cancelledAt) || undefined : undefined,
  };
}

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/** Thin wrapper around fetch that sends the session cookie and parses JSON errors. */
async function apiRequest<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  if (!res.ok) {
    const message =
      parsed && typeof parsed === "object" && "error" in parsed && typeof (parsed as { error: unknown }).error === "string"
        ? (parsed as { error: string }).error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status);
  }
  return parsed as T;
}

function errMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** Turn server error codes and messages into short user-facing copy. */
function friendlyError(message: string): { code?: string; reason: string } {
  const m = message || "";
  if (m.includes("HIGH_VALUE_ACK_REQUIRED")) {
    return {
      code: "HIGH_VALUE_ACK_REQUIRED",
      reason: "This order is above ₹2,000. Tick the confirmation box before placing it.",
    };
  }
  if (m.includes("RESTAURANT_CLOSED")) {
    return {
      code: "RESTAURANT_CLOSED",
      reason: "That kitchen is closed right now. Choose another open restaurant.",
    };
  }
  if (m.includes("CONFIRMATION_EXPIRED")) {
    return {
      code: "CONFIRMATION_EXPIRED",
      reason: "This price and delivery window has expired. Refresh the quote to try again.",
    };
  }
  if (m.includes("CART_CHANGED")) {
    return {
      code: "CART_CHANGED",
      reason: "Your tiffin changed after this preview was made. Refresh the quote to try again.",
    };
  }
  if (m.includes("already used") || m.includes("Confirmation already used")) {
    return {
      code: "CONFIRMATION_USED",
      reason: "This confirmation was already used to place an order.",
    };
  }
  if (m.includes("CART_EMPTY")) {
    return { code: "CART_EMPTY", reason: "Your tiffin is empty." };
  }
  if (m.includes("POLICY_BLOCKED")) {
    return { code: "POLICY_BLOCKED", reason: m.replace(/^POLICY_BLOCKED:\s*/, "") };
  }
  if (m.includes("Cart already contains")) {
    return {
      code: "CART_OTHER_RESTAURANT",
      reason: "Your tiffin already has dishes from another kitchen.",
    };
  }
  if (m.includes("not allowed") || m.includes("allergen list") || m.includes("Dish not found")) {
    return { code: "POLICY_BLOCKED", reason: m };
  }
  if (/unauthorized/i.test(m)) {
    return { code: "UNAUTHORIZED", reason: "Please log in to continue." };
  }
  if (/belongs to another user|not found/i.test(m)) {
    return { code: "NOT_FOUND", reason: m };
  }
  return { reason: m || "Something went wrong. Please try again." };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [city, setCityState] = useState<City>(DEFAULT_PROFILE.city);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE);
  const [cart, setCart] = useState<ApiCart>(() => emptyCart());
  const [orders, setOrders] = useState<Order[]>([]);
  const [genie, setGenie] = useState<GenieState>(() => freshGenieState(DEFAULT_PROFILE));

  const dishCacheRef = useRef<Map<string, Dish>>(new Map());
  const cartRef = useRef<ApiCart>(cart);
  const cartQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const genieRef = useRef<GenieState>(genie);
  const chatInFlightRef = useRef(false);
  const sessionEpochRef = useRef(0);

  const commitGenie = useCallback((next: GenieState) => {
    genieRef.current = next;
    setGenie(next);
  }, []);

  const updateGenie = useCallback((updater: (current: GenieState) => GenieState) => {
    const next = updater(genieRef.current);
    genieRef.current = next;
    setGenie(next);
  }, []);

  const applyCart = useCallback((next: ApiCart | null | undefined) => {
    const safe: ApiCart =
      next && Array.isArray(next.items)
        ? { ...emptyCart(), ...next, items: next.items }
        : emptyCart();
    for (const line of safe.items) {
      dishCacheRef.current.set(line.dishId, dishFromCartLine(line));
    }
    cartRef.current = safe;
    setCart(safe);
  }, []);

  const enqueueCart = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const run = cartQueueRef.current.then(task, task);
    cartQueueRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, []);

  /** Load the signed-in user's profile, cart, orders and stored chat transcript. */
  const applyAccount = useCallback(
    async (knownEmail?: string) => {
      const me = await apiRequest<{ userId: string; email?: string; profile: ApiProfile }>(
        "/api/auth/me",
      );
      const email = (me.email ?? knownEmail ?? "").trim().toLowerCase();
      const cleanProfile = sanitiseProfile(me.profile);
      const [cartRes, ordersRes] = await Promise.all([
        apiRequest<ApiCart>("/api/cart").catch(() => emptyCart()),
        apiRequest<{ orders: ApiOrder[] }>("/api/orders").catch(() => ({ orders: [] })),
      ]);
      const base = freshGenieState(cleanProfile);
      const stored = readStoredChat(email, base);
      for (const d of stored.dishes) {
        dishCacheRef.current.set(d.id, dishFromChat(d));
      }
      applyCart(cartRes);
      setOrders((ordersRes.orders ?? []).map((o) => mapApiOrder(o, cleanProfile.city)));
      setProfile(cleanProfile);
      setCityState(cleanProfile.city);
      setUserEmail(email || null);
      commitGenie(stored.genie);
    },
    [applyCart, commitGenie],
  );

  // Boot: restore the session from the server (cookie) or start as a guest.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await applyAccount();
      } catch {
        if (cancelled) return;
        applyCart(emptyCart());
        setOrders([]);
        setProfile(DEFAULT_PROFILE);
        setCityState(DEFAULT_PROFILE.city);
        setUserEmail(null);
        commitGenie(freshGenieState(DEFAULT_PROFILE));
      }
      if (!cancelled) setHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyAccount, applyCart, commitGenie]);

  // Persist the chat transcript per account so a refresh keeps the conversation.
  useEffect(() => {
    if (!hydrated || !userEmail) return;
    try {
      const payload: StoredChat = {
        email: userEmail,
        messages: genie.messages.slice(-40),
        cap: genie.cap,
        queryDiet: genie.queryDiet,
        extraAllergens: genie.extraAllergens,
        locality: genie.locality,
      };
      window.localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Storage unavailable; the in-memory conversation still works.
    }
  }, [
    hydrated,
    userEmail,
    genie.messages,
    genie.cap,
    genie.queryDiet,
    genie.extraAllergens,
    genie.locality,
  ]);

  const cartItems = useMemo<CartItem[]>(
    () => cart.items.map((line) => ({ dishId: line.dishId, qty: line.qty })),
    [cart],
  );

  const cartSummary = useMemo<CartSummary>(() => {
    const dishes = new Map<string, Dish>();
    for (const line of cart.items) dishes.set(line.dishId, dishFromCartLine(line));
    return summarizeCart(
      cart.items.map((line) => ({ dishId: line.dishId, qty: line.qty })),
      profile,
      {
        cap: genie.cap,
        queryDiet: genie.queryDiet,
        extraAllergens: genie.extraAllergens,
      },
      (dishId) => dishes.get(dishId),
    );
  }, [cart, profile, genie.cap, genie.queryDiet, genie.extraAllergens]);

  const setCity = useCallback(
    (nextCity: City) => {
      setCityState(nextCity);
      setProfile((current) => ({ ...current, city: nextCity }));
      updateGenie((current) => ({ ...current, locality: nextCity }));
      if (!userEmail) return;
      const epoch = sessionEpochRef.current;
      void apiRequest<{ profile: ApiProfile }>("/api/profile", {
        method: "PUT",
        body: JSON.stringify({ city: nextCity }),
      })
        .then((res) => {
          if (epoch === sessionEpochRef.current && res?.profile) {
            setProfile(sanitiseProfile(res.profile));
          }
        })
        .catch(() => undefined);
    },
    [updateGenie, userEmail],
  );

  const saveProfile = useCallback<AppContextValue["saveProfile"]>(
    async (next) => {
      if (!userEmail) {
        return { ok: false, code: "UNAUTHORIZED", reason: "Please log in to save your preferences." };
      }
      try {
        const res = await apiRequest<{ userId: string; profile: ApiProfile }>("/api/profile", {
          method: "PUT",
          body: JSON.stringify({
            address: next.address,
            city: next.city,
            diet: next.diet,
            allergens: next.allergens,
            budget: next.budget,
          }),
        });
        const clean = sanitiseProfile(res.profile ?? next);
        setProfile(clean);
        setCityState(clean.city);
        updateGenie((current) => ({ ...current, locality: clean.city }));
        return { ok: true };
      } catch (e) {
        const f = friendlyError(errMessage(e));
        return { ok: false, code: f.code, reason: f.reason };
      }
    },
    [updateGenie, userEmail],
  );

  const authenticate = useCallback<AppContextValue["authenticate"]>(
    async (mode, email, password) => {
      try {
        const res = await apiRequest<{ userId: string; email: string }>(
          mode === "signup" ? "/api/auth/signup" : "/api/auth/login",
          {
            method: "POST",
            body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
          },
        );
        sessionEpochRef.current += 1;
        chatInFlightRef.current = false;
        await applyAccount(res.email);
        return { ok: true };
      } catch (e) {
        const f = friendlyError(errMessage(e));
        return { ok: false, code: f.code, reason: f.reason };
      }
    },
    [applyAccount],
  );

  const logout = useCallback(() => {
    sessionEpochRef.current += 1;
    chatInFlightRef.current = false;
    dishCacheRef.current.clear();
    setUserEmail(null);
    setProfile(DEFAULT_PROFILE);
    setCityState(DEFAULT_PROFILE.city);
    applyCart(emptyCart());
    setOrders([]);
    commitGenie(freshGenieState(DEFAULT_PROFILE));
    void apiRequest("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  }, [applyCart, commitGenie]);

  const addToCart = useCallback<AppContextValue["addToCart"]>(
    (dishId, qty = 1, options = {}) =>
      enqueueCart(async () => {
        const dish = dishCacheRef.current.get(dishId);
        if (!dish) {
          return { ok: false, code: "NOT_FOUND", reason: "That dish is no longer available." };
        }
        const current = cartRef.current;
        if (
          current.restaurantId &&
          current.restaurantId !== dish.restaurantId &&
          !options.replace
        ) {
          return {
            ok: false,
            code: "CART_OTHER_RESTAURANT",
            reason: "Your tiffin already has dishes from another kitchen.",
          };
        }
        const existingQty = options.replace
          ? 0
          : (current.items.find((line) => line.dishId === dishId)?.qty ?? 0);
        const addQty = Math.max(1, Math.trunc(Number.isFinite(qty) ? qty : 1));
        const targetQty = Math.min(MAX_QTY_PER_LINE, existingQty + addQty);
        try {
          const next = await apiRequest<ApiCart>("/api/cart", {
            method: "POST",
            body: JSON.stringify({
              restaurantId: dish.restaurantId,
              items: { [dishId]: targetQty },
              replace: options.replace === true,
            }),
          });
          applyCart(next);
          return { ok: true };
        } catch (e) {
          const f = friendlyError(errMessage(e));
          return { ok: false, code: f.code, reason: f.reason };
        }
      }),
    [applyCart, enqueueCart],
  );

  const setQty = useCallback<AppContextValue["setQty"]>(
    (dishId, qty) =>
      enqueueCart(async () => {
        const current = cartRef.current;
        const line = current.items.find((item) => item.dishId === dishId);
        if (!line || !current.restaurantId) {
          return { ok: false, code: "NOT_FOUND", reason: "That dish is not in your tiffin." };
        }
        try {
          const next = await apiRequest<ApiCart>("/api/cart", {
            method: "POST",
            body: JSON.stringify({
              restaurantId: current.restaurantId,
              items: { [dishId]: clampQty(qty) },
            }),
          });
          applyCart(next);
          return { ok: true };
        } catch (e) {
          const f = friendlyError(errMessage(e));
          return { ok: false, code: f.code, reason: f.reason };
        }
      }),
    [applyCart, enqueueCart],
  );

  const increment = useCallback<AppContextValue["increment"]>(
    (dishId, delta) =>
      enqueueCart(async () => {
        const current = cartRef.current;
        const line = current.items.find((item) => item.dishId === dishId);
        if (!line || !current.restaurantId) {
          return { ok: false, code: "NOT_FOUND", reason: "That dish is not in your tiffin." };
        }
        const nextQty = clampQty(line.qty + delta);
        try {
          const next = await apiRequest<ApiCart>("/api/cart", {
            method: "POST",
            body: JSON.stringify({
              restaurantId: current.restaurantId,
              items: { [dishId]: nextQty },
            }),
          });
          applyCart(next);
          return { ok: true };
        } catch (e) {
          const f = friendlyError(errMessage(e));
          return { ok: false, code: f.code, reason: f.reason };
        }
      }),
    [applyCart, enqueueCart],
  );

  const clearCart = useCallback(async () => {
    await enqueueCart(async () => {
      try {
        await apiRequest("/api/cart", { method: "DELETE" });
      } catch {
        // Clearing locally still reflects the user's intent; server re-checks at preview.
      }
      applyCart(emptyCart());
    });
  }, [applyCart, enqueueCart]);

  const raiseCap = useCallback(
    (cap: number) => {
      const next = Math.min(100_000, Math.max(50, Math.round(cap)));
      updateGenie((current) => ({ ...current, cap: next }));
    },
    [updateGenie],
  );

  const runChatTurn = useCallback(
    async (base: GenieState, text: string) => {
      const trimmed = text.trim();
      if (!trimmed || !userEmail) return;
      if (chatInFlightRef.current) return;
      chatInFlightRef.current = true;
      const epoch = sessionEpochRef.current;
      const userMsg: ChatMessage = { id: nextId("user"), role: "user", text: trimmed };
      const history = [
        ...base.messages.map((m) => ({ role: m.role, content: m.text })),
        { role: "user" as const, content: trimmed },
      ].slice(-16);
      commitGenie({
        ...base,
        query: trimmed,
        messages: [...base.messages, userMsg],
        status: "searching",
        hasSearched: true,
        preview: null,
        requiresHighValueAck: false,
      });

      try {
        const res = await apiRequest<ApiChatResponse>("/api/chat", {
          method: "POST",
          body: JSON.stringify({ messages: history }),
        });
        if (epoch !== sessionEpochRef.current) return;

        const dishes = sanitiseDishes(res.dishes);
        for (const d of dishes) {
          dishCacheRef.current.set(d.id, dishFromChat(d));
        }
        const trace = Array.isArray(res.toolTrace) ? res.toolTrace.filter(isTraceStep) : [];
        const steps = trace.map(
          (t) => `${t.tool}: ${t.summary}${t.ok ? "" : " (blocked)"}`,
        );
        const toolNames = Array.from(new Set(trace.map((t) => t.tool)));
        const stepCount = res.toolCalls?.length ?? trace.length;
        const stepsLabel =
          steps.length > 0
            ? `${stepCount} tool step${stepCount === 1 ? "" : "s"}: ${toolNames.join(" → ")}`
            : undefined;
        const preview = res.preview ? toUiPreview(res.preview, profile.city) : null;
        if (res.cart) applyCart(res.cart);

        const assistant: ChatMessage = {
          id: nextId("assistant"),
          role: "assistant",
          text:
            typeof res.content === "string" && res.content.trim()
              ? res.content
              : "I've updated your tiffin.",
          stepsLabel,
          steps: steps.length > 0 ? steps : undefined,
          dishes,
          trace: trace.length > 0 ? trace : undefined,
          note: res.fallback ? "AI assistant unavailable — automated fallback reply" : undefined,
        };
        updateGenie((current) => ({
          ...current,
          status: "idle",
          messages: [...current.messages, assistant],
          preview,
          requiresHighValueAck: Boolean(res.requiresHighValueAck),
        }));
      } catch (e) {
        if (epoch !== sessionEpochRef.current) return;
        const f = friendlyError(errMessage(e));
        const assistant: ChatMessage = {
          id: nextId("assistant"),
          role: "assistant",
          text: `I couldn't finish that request: ${f.reason} Your tiffin is unchanged — please try again.`,
        };
        updateGenie((current) => ({
          ...current,
          status: "idle",
          messages: [...current.messages, assistant],
        }));
      } finally {
        if (epoch === sessionEpochRef.current) chatInFlightRef.current = false;
      }
    },
    [applyCart, commitGenie, profile.city, updateGenie, userEmail],
  );

  const submitGenie = useCallback<AppContextValue["submitGenie"]>(
    async (text) => {
      if (!text.trim() || genieRef.current.status === "searching") return;
      await runChatTurn(genieRef.current, text);
    },
    [runChatTurn],
  );

  const askGenie = useCallback<AppContextValue["askGenie"]>(
    async (text) => {
      const trimmed = text.trim();
      if (!trimmed || chatInFlightRef.current || genieRef.current.status === "searching") return;
      await runChatTurn(
        freshGenieState({ budget: profile.budget, city: profile.city }),
        trimmed,
      );
    },
    [profile.budget, profile.city, runChatTurn],
  );

  const requestPreview = useCallback<AppContextValue["requestPreview"]>(
    async (options = {}) => {
      try {
        const res = await apiRequest<ApiPreview>("/api/preview", {
          method: "POST",
          body: JSON.stringify({
            confirmationId: options.confirmationId,
            highValueAck: options.highValueAck === true,
          }),
        });
        return { ok: true, preview: toUiPreview(res, profile.city) };
      } catch (e) {
        const f = friendlyError(errMessage(e));
        return { ok: false, code: f.code ?? "PREVIEW_FAILED", reason: f.reason };
      }
    },
    [profile.city],
  );

  const refreshOrders = useCallback(async () => {
    if (!userEmail) return;
    try {
      const res = await apiRequest<{ orders: ApiOrder[] }>("/api/orders");
      setOrders((res.orders ?? []).map((o) => mapApiOrder(o, profile.city)));
    } catch {
      // Keep the orders already in memory.
    }
  }, [profile.city, userEmail]);

  const placeOrder = useCallback<AppContextValue["placeOrder"]>(
    async (preview, acknowledged) => {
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
      try {
        const res = await apiRequest<ApiPlaceResult>("/api/place", {
          method: "POST",
          body: JSON.stringify({
            confirmationId: preview.id,
            highValueAck: acknowledged === true,
          }),
        });
        const now = Date.now();
        const etaMinutes = Number(res.etaMinutes) || preview.etaMinutes;
        const order: Order = {
          id: res.orderId,
          restaurantId: preview.restaurantId,
          restaurantName: preview.restaurantName,
          area: preview.area,
          city: profile.city,
          items: preview.items,
          subtotal: preview.subtotal,
          deliveryFee: preview.deliveryFee,
          total: Number(res.total) || preview.total,
          address: preview.address,
          etaMinutes,
          placedAt: now,
          expectedAt: now + etaMinutes * 60_000,
        };
        setOrders((current) => [order, ...current.filter((o) => o.id !== order.id)]);
        applyCart(emptyCart());
        updateGenie((current) => ({
          ...current,
          preview: null,
          requiresHighValueAck: false,
        }));
        void refreshOrders();
        return { ok: true, order };
      } catch (e) {
        const f = friendlyError(errMessage(e));
        return { ok: false, code: f.code, reason: f.reason };
      }
    },
    [applyCart, profile.city, refreshOrders, updateGenie],
  );

  const cancelOrder = useCallback<AppContextValue["cancelOrder"]>(
    async (orderId) => {
      try {
        await apiRequest(`/api/orders/${encodeURIComponent(orderId)}`, {
          method: "POST",
          body: JSON.stringify({ action: "cancel" }),
        });
        setOrders((current) =>
          current.map((order) =>
            order.id === orderId ? { ...order, cancelledAt: Date.now() } : order,
          ),
        );
        return { ok: true };
      } catch (e) {
        const f = friendlyError(errMessage(e));
        return { ok: false, code: f.code, reason: f.reason };
      }
    },
    [],
  );

  const reorderOrder = useCallback<AppContextValue["reorderOrder"]>(
    (orderId) =>
      enqueueCart(async () => {
        const order = orders.find((candidate) => candidate.id === orderId);
        if (!order) return { ok: false, code: "NOT_FOUND", reason: "Order not found." };
        if (!order.items.length) {
          return { ok: false, code: "NOT_FOUND", reason: "That order has no items to restore." };
        }
        const items: Record<string, number> = {};
        for (const item of order.items) {
          items[item.dishId] = clampQty(Math.min(MAX_QTY_PER_LINE, item.qty));
        }
        try {
          const next = await apiRequest<ApiCart>("/api/cart", {
            method: "POST",
            body: JSON.stringify({
              restaurantId: order.restaurantId,
              items,
              replace: true,
            }),
          });
          applyCart(next);
          updateGenie((current) => ({
            ...current,
            cap: profile.budget,
            queryDiet: profile.diet,
            extraAllergens: [...profile.allergens],
            status: "idle",
            preview: null,
            requiresHighValueAck: false,
            messages: [
              ...current.messages,
              {
                id: nextId("reorder"),
                role: "assistant",
                text: `I've restored your ${order.restaurantName} tiffin from order #${order.id}. Check the items and press Review order when you're ready.`,
              },
            ],
          }));
          return { ok: true };
        } catch (e) {
          const f = friendlyError(errMessage(e));
          return { ok: false, code: f.code, reason: f.reason };
        }
      }),
    [applyCart, enqueueCart, orders, profile.allergens, profile.budget, profile.diet, updateGenie],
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
      authenticate,
      logout,
      addToCart,
      setQty,
      increment,
      clearCart,
      raiseCap,
      submitGenie,
      askGenie,
      requestPreview,
      placeOrder,
      cancelOrder,
      reorderOrder,
      refreshOrders,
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
      authenticate,
      logout,
      addToCart,
      setQty,
      increment,
      clearCart,
      raiseCap,
      submitGenie,
      askGenie,
      requestPreview,
      placeOrder,
      cancelOrder,
      reorderOrder,
      refreshOrders,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used inside AppProvider");
  return context;
}

export { STORAGE_KEY, CHAT_STORAGE_KEY };
