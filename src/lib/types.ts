export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type City = (typeof CITIES)[number];

export type Diet = "veg" | "jain" | "eggetarian" | "nonveg";

export const DIET_OPTIONS: ReadonlyArray<{
  id: Diet;
  label: string;
  description: string;
}> = [
  { id: "veg", label: "Vegetarian", description: "No meat, fish, or egg" },
  { id: "jain", label: "Jain", description: "No root vegetables, onion, or garlic" },
  { id: "eggetarian", label: "Eggetarian", description: "Vegetarian dishes plus egg" },
  { id: "nonveg", label: "Non-vegetarian", description: "All dishes allowed" },
];

export type Allergen =
  | "peanut"
  | "tree_nut"
  | "dairy"
  | "gluten"
  | "egg"
  | "soy"
  | "shellfish";

export const ALLERGEN_OPTIONS: ReadonlyArray<{ id: Allergen; label: string }> = [
  { id: "peanut", label: "Peanut" },
  { id: "tree_nut", label: "Tree nut" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "egg", label: "Egg" },
  { id: "soy", label: "Soy" },
  { id: "shellfish", label: "Shellfish" },
];

export type VegType = "veg" | "egg" | "nonveg";
export type SpiceLevel = 0 | 1 | 2 | 3 | 4 | 5;

export interface Dish {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  area: string;
  city: City;
  cuisine: string;
  price: number;
  etaMinutes: number;
  spice: SpiceLevel;
  spiceLabel: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: Allergen[];
  image?: string;
  rating: number;
  tags: string[];
}

export interface CartItem {
  dishId: string;
  qty: number;
}

export interface Profile {
  address: string;
  city: City;
  diet: Diet;
  allergens: Allergen[];
  budget: number;
}

export interface OrderItem {
  dishId: string;
  name: string;
  qty: number;
  unitPrice: number;
  vegType: VegType;
  allergens: Allergen[];
  jainFriendly: boolean;
  image?: string;
}

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export interface Order {
  id: string;
  restaurantId: string;
  restaurantName: string;
  area: string;
  city: City;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  address: string;
  etaMinutes: number;
  placedAt: number;
  expectedAt: number;
  cancelledAt?: number;
}

export interface FallbackInfo {
  title: string;
  detail: string;
  alternatives: Array<{ name: string; meta: string }>;
}

/** A dish returned by the live Genie chat endpoint (`/api/chat`). */
export interface ChatDish {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName: string;
  area: string;
  city: string;
  cuisine: string;
  price: number;
  etaMinutes: number;
  spice: number;
  spiceLabel: string;
  vegType: VegType;
  jainFriendly: boolean;
  allergens: string[];
  rating: number;
  tags: string[];
}

export interface ChatTraceStep {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  stepsLabel?: string;
  steps?: string[];
  /** Legacy fixture dish ids (Home marketing preview only). */
  results?: string[];
  /** Live chat dish suggestions from the agent's get_menu calls. */
  dishes?: ChatDish[];
  /** Readable tool trace returned by `/api/chat`. */
  trace?: ChatTraceStep[];
  /** Small honesty label, e.g. when an automated fallback reply answered. */
  note?: string;
  fallback?: FallbackInfo;
  /** Set when a chat turn edits the tiffin, e.g. "make it two". */
  cartUpdate?: { dishId: string; qty: number };
}

export interface GenieState {
  query: string;
  cap: number;
  timeLimit: number;
  locality: string;
  queryDiet: Diet | null;
  extraAllergens: Allergen[];
  messages: ChatMessage[];
  status: "idle" | "searching";
  hasSearched: boolean;
  /** Latest server preview produced by the agent, awaiting the user's yes. */
  preview?: Preview | null;
  /** True when the last turn hit the >₹2,000 high-value gate. */
  requiresHighValueAck?: boolean;
}

export interface Preview {
  id: string;
  expiresAt: number;
  restaurantId: string;
  restaurantName: string;
  area: string;
  items: OrderItem[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  address: string;
  etaMinutes: number;
  highValue: boolean;
  warnings?: string[];
}

export interface SafetyCheck {
  key: string;
  label: string;
  ok: boolean;
  tone: "ok" | "error";
}
