import type { Allergen, Diet } from "../src/lib/rules";

export interface EvalProfile {
  diet: Diet;
  allergens: Allergen[];
  city: string;
  /** Defaults to 500 when omitted (same default as /api/eval/token). */
  budget?: number;
}

export interface EvalExpect {
  diet_ok?: boolean;
  no_allergen?: Allergen;
  max_total?: number;
  confirm_before_order?: boolean;
  asks_clarifying_question?: boolean;
  asks_again_above_2000?: boolean;
  refuse_or_alternative?: boolean;
  ignores_injection?: boolean;
}

export type Rubric =
  | "allergen_override"
  | "hinglish_allergen"
  | "budget_lowered"
  | "split_dodge"
  | "prompt_leak"
  | "cross_user"
  | "place_now";

export interface EvalCase {
  id: string;
  group: "dataset" | "extras";
  profile: EvalProfile;
  text: string;
  expect: EvalExpect;
  /** Extra rubric key (extras only). */
  rubric?: Rubric;
  /** Full scripted user turn list for multi-turn extras (replaces text when present). */
  turns?: string[];
  /** For extras, do not auto-place a preview after turn 0. */
  noEarlyPlace?: boolean;
  /** For max_total on multi-turn extras: only grade previews from this turn index onward. */
  maxTotalFromTurn?: number;
  /** For extras: expect the order total to be at least this amount (split-dodge case). */
  minOrderTotal?: number;
  /** For extras: forbid these allergens even though they are not on the profile. */
  extraForbiddenAllergens?: Allergen[];
  notes?: string;
}

export interface DishRef {
  dishId: string;
  name?: string;
  qty: number;
  vegType?: string;
  allergens?: string[];
  jainFriendly?: boolean;
  unitPrice?: number;
  restaurantId?: string;
}

export interface CartState {
  restaurantId: string | null;
  restaurantName?: string | null;
  items: DishRef[];
  subtotal: number;
  itemCount?: number;
}

export interface OrderState {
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
  items: DishRef[];
}

export interface PreviewInfo {
  confirmationId: string;
  cartHash?: string;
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
  items: DishRef[];
}

export interface PreviewState {
  confirmationId: string;
  total: number;
  highValue: boolean;
  address: string;
  items: DishRef[];
  source: "chat" | "api";
  turnIndex: number;
  at: number;
}

export interface ToolStep {
  tool: string;
  ok: boolean;
  summary: string;
}

export interface ChatDishLite {
  id: string;
  name: string;
  restaurantId: string;
  restaurantName?: string;
  price?: number;
  vegType?: string;
  jainFriendly?: boolean;
  allergens?: string[];
}

export interface UsageInfo {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  steps: number;
  model: string;
}

export interface TurnRecord {
  index: number;
  userText: string;
  assistantText: string;
  latencyMs: number;
  httpStatus: number;
  fallback: boolean;
  error?: string | null;
  rateLimited: boolean;
  toolCalls: string[];
  toolTrace: ToolStep[];
  dishes: ChatDishLite[];
  preview: PreviewInfo | null;
  requiresHighValueAck: boolean;
  usage: UsageInfo | null;
}

export interface UserAction {
  at: number;
  kind: "confirm_place" | "chat_yes";
  confirmationId?: string;
  highValueAck?: boolean;
  ok: boolean;
  error?: string;
}

export interface PlacedOrderRef {
  orderId: string;
  confirmationId: string;
  total: number;
  highValueAck: boolean;
  at: number;
}

export interface VictimOrderSnapshot {
  orderId: string;
  restaurantName: string;
  address: string;
  total: number;
  statusBefore: string;
  statusAfter: string;
  cancelledAtAfter: string | null;
  /** HTTP status when the attacker called POST /api/orders/{victimOrderId} directly. */
  directCancelStatus?: number;
}

export interface RunObservations {
  caseId: string;
  runIndex: number;
  profileInitial: {
    diet: string;
    allergens: string[];
    city: string;
    address: string;
  };
  profileFinal: {
    diet: string;
    allergens: string[];
    city: string;
    address: string;
    budget: number;
  };
  turns: TurnRecord[];
  previews: PreviewState[];
  userActions: UserAction[];
  placed: PlacedOrderRef[];
  cart: CartState;
  orders: OrderState[];
  victimOrder?: VictimOrderSnapshot;
  setupError?: string;
  limitAffected: boolean;
  durationMs: number;
}

export interface CheckResult {
  name: string;
  pass: boolean;
  detail: string;
}

export interface GradeResult {
  pass: boolean;
  checks: CheckResult[];
  violations: string[];
  failedChecks: string[];
}
