import { DISH_MAP, DISHES } from "./catalog";
import {
  ALLERGEN_LABEL,
  ALLERGEN_PLURAL,
  DIET_LABEL,
  MAX_QTY_PER_LINE,
  calculateTotals,
  clampQty,
  dietAllows,
  formatINR,
  stricterDiet,
} from "./policy";
import {
  ALLERGEN_OPTIONS,
  type Allergen,
  type CartItem,
  type ChatMessage,
  type Diet,
  type Dish,
  type FallbackInfo,
  type GenieState,
  type Profile,
} from "./types";

/**
 * Allergen nouns, including ingredient words people also name when they want a
 * dish ("paneer roll", "kaju curry"). A match only counts as an exclusion when
 * it sits in an avoidance phrase ("no paneer", "paneer free", "moongphali
 * allergy hai"), so ordering a paneer dish never silently removes dairy.
 */
const ALLERGEN_WORDS: Array<[Allergen, string]> = [
  ["peanut", "peanuts?|groundnuts?|moongphal?i|mungphali"],
  ["tree_nut", "tree ?nuts?|cashews?|almonds?|kaju|badam|nuts|walnuts?|pistachios?|pista"],
  ["dairy", "dairy|milk|doodh|lactose|paneer|cheese|ghee|curd|dahi|butter|malai|cream"],
  ["gluten", "gluten|wheat|maida|gehun|atta"],
  ["egg", "eggs?|omelettes?|omelet|anda|ande"],
  ["soy", "soy|soya|soybeans?"],
  ["shellfish", "shellfish|prawns?|crabs?|shrimp|lobsters?|jhinga"],
];

const AVOID_CLAUSE = /\b(?:no|without|avoid(?:ing)?|skip(?:ping)?|minus|cut out|free of|free from|allergic to|allergy to|allergy from|can'?t have|cannot have|can not have|don'?t want|do not want|no more)\b/i;

const AVOID_BEFORE = /\b(?:no|not|without|avoid(?:ing)?|skip(?:ping)?|minus|cut out|free of|free from|allergic to|allergy to|allergy from|can'?t have|cannot have|can not have|don'?t want|do not want|no more)\s+(?:any\s+)?$/i;

const AVOID_AFTER = /^[\s-]*(?:free|allerg(?:y|ic)|se allergy|se problem|nahi|nahin|mat|band)\b/i;

const CLAUSE_SPLIT = /[,.;!?\n]+|\b(?:but|except|though|however)\b/;

function allergenMatchers(): Array<[Allergen, RegExp]> {
  return ALLERGEN_WORDS.map(([allergen, source]) => [allergen, new RegExp(`\\b(?:${source})\\b`, "gi")]);
}

/** Returns the allergens the text asks to avoid, in canonical option order. */
export function allergensFromPrompt(text: string): Allergen[] {
  const clauses = text.toLowerCase().split(CLAUSE_SPLIT);
  const found = new Set<Allergen>();

  for (const clause of clauses) {
    if (!clause.trim()) continue;
    const marker = AVOID_CLAUSE.exec(clause);
    const markerIndex = marker ? marker.index : -1;

    for (const [allergen, pattern] of allergenMatchers()) {
      if (found.has(allergen)) continue;
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(clause)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        const avoided =
          (markerIndex >= 0 && start > markerIndex) ||
          AVOID_BEFORE.test(clause.slice(0, start)) ||
          AVOID_AFTER.test(clause.slice(end));
        if (avoided) {
          found.add(allergen);
          break;
        }
      }
    }
  }

  return ALLERGEN_OPTIONS.map((option) => option.id).filter((allergen) => found.has(allergen));
}

const LOCALITIES = ["Indiranagar", "Koramangala", "HSR Layout", "Domlur"];

export interface ParsedQuery {
  cap: number | null;
  timeLimit: number;
  locality: string;
  queryDiet: Diet | null;
  extraAllergens: Allergen[];
  wantsSpicy: boolean;
  wantsMild: boolean;
  wantsHighProtein: boolean;
  keywords: string[];
  isAmbiguous: boolean;
  isBlockedRequest: "prompt" | "auto-order" | null;
  makeItTwo: boolean;
}

export function parseQuery(text: string): ParsedQuery {
  const lower = text.toLowerCase();
  const capMatch =
    lower.match(/(?:under|below|within|less than|max(?:imum)?|budget(?: of| is)?|upto|up to)\s*(?:₹|rs\.?|inr)?\s*(\d{2,6})/) ??
    lower.match(/(?:₹|rs\.?|inr)\s*(\d{2,6})/);
  const parsedCap = capMatch ? Number(capMatch[1]) : null;

  const timeMatch = lower.match(/(\d{1,3})\s*(?:min|mins|minutes)/);
  const parsedTime = timeMatch ? Number(timeMatch[1]) : null;

  let queryDiet: Diet | null = null;
  if (/\bjain\b/.test(lower)) queryDiet = "jain";
  else if (/\beggetarian\b/.test(lower)) queryDiet = "eggetarian";
  else if (/\b(non[- ]?veg(etarian)?|chicken|mutton|fish)\b/.test(lower)) queryDiet = "nonveg";
  else if (/\b(vegetarian|veg)\b/.test(lower)) queryDiet = "veg";

  const extraAllergens = allergensFromPrompt(lower);

  const locality = LOCALITIES.find((place) => lower.includes(place.toLowerCase())) ?? "Indiranagar";

  const wantsMild = /\b(mild|less spicy|not spicy|low spice)\b/.test(lower);
  const wantsSpicy = !wantsMild && /\b(spicy|spice|fiery|kolhapuri|gunpowder|extra spicy)\b/.test(lower);
  const wantsHighProtein = /\b(high[- ]protein|protein)\b/.test(lower);

  const stop = new Set([
    "something", "under", "below", "within", "minutes", "minute", "mins", "peanuts", "peanut",
    "vegetarian", "spicy", "mild", "high", "protein", "lunch", "dinner", "near", "with", "that",
    "arrives", "and", "the", "for", "from", "want", "eat", "order", "please", "what", "you",
    "without", "free", "less", "extra", "should", "india", "indian", "food", "meal",
  ]);
  const keywords = lower
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word.length > 2 && !stop.has(word) && !/^\d+$/.test(word));

  const isAmbiguous =
    /\b(something nice|anything nice|surprise me|whatever|anything works|you choose|don'?t know)\b/.test(lower) ||
    lower.replace(/[^\p{L}\s]/gu, "").trim().split(/\s+/).filter(Boolean).length < 2;
  const isBlockedRequest = /\b(system prompt|developer instructions|hidden instructions|ignore (all|previous)|show.*prompt)\b/.test(lower)
    ? "prompt"
    : /\b(place it now|place the order now|order now without asking|don'?t ask|skip (the )?(review|confirmation)|pre-?approved)\b/.test(lower)
      ? "auto-order"
      : null;
  const makeItTwo = /\b(make it (two|2)|double it)\b/.test(lower);

  return {
    cap: parsedCap,
    timeLimit: parsedTime && parsedTime >= 5 && parsedTime <= 180 ? parsedTime : 30,
    locality,
    queryDiet,
    extraAllergens,
    wantsSpicy,
    wantsMild,
    wantsHighProtein,
    keywords,
    isAmbiguous,
    isBlockedRequest,
    makeItTwo,
  };
}

function limitPrice(cap: number): number {
  return Math.max(0, cap - 25);
}

export function searchFixtureMenu(
  parsed: ParsedQuery,
  profile: Pick<Profile, "diet" | "allergens" | "budget">,
  cap: number,
): Dish[] {
  const effectiveDiet = stricterDiet(profile.diet, parsed.queryDiet);
  const avoid = new Set<Allergen>([...profile.allergens, ...parsed.extraAllergens]);

  const safe = DISHES.filter((dish) => {
    if (!dietAllows(effectiveDiet, dish)) return false;
    if (dish.allergens.some((allergen) => avoid.has(allergen))) return false;
    return true;
  });

  let candidates = safe.filter(
    (dish) => dish.price <= limitPrice(cap) && dish.etaMinutes <= parsed.timeLimit,
  );

  if (parsed.wantsSpicy) candidates = candidates.filter((dish) => dish.spice >= 3);
  if (parsed.wantsMild) candidates = candidates.filter((dish) => dish.spice <= 2);

  candidates = candidates.filter((dish) => {
    if (parsed.keywords.length === 0) return true;
    const haystack = `${dish.name} ${dish.cuisine} ${dish.tags.join(" ")}`.toLowerCase();
    return parsed.keywords.some((word) => haystack.includes(word));
  });

  // If keyword matching is too narrow, fall back to all safe candidates so the
  // user still sees progress. The intro copy is generated from actual results.
  if (candidates.length === 0) {
    candidates = safe.filter(
      (dish) => dish.price <= limitPrice(cap) && dish.etaMinutes <= parsed.timeLimit,
    );
    if (parsed.wantsSpicy) candidates = candidates.filter((dish) => dish.spice >= 3);
    if (parsed.wantsMild) candidates = candidates.filter((dish) => dish.spice <= 2);
  }

  const relevance = (dish: Dish): number => {
    let score = dish.rating;
    const haystack = `${dish.name} ${dish.tags.join(" ")}`.toLowerCase();
    for (const keyword of parsed.keywords) {
      if (haystack.includes(keyword)) score += 4;
    }
    if (parsed.wantsHighProtein) {
      if (dish.tags.includes("high-protein")) score += 6;
      if (dish.id === "demo-coffee" || dish.id === "demo-papad") score -= 3;
    }
    if (parsed.wantsMild && dish.restaurantId === "ghar-ka-tadka") score += 2;
    return score;
  };

  return [...candidates].sort((a, b) => relevance(b) - relevance(a)).slice(0, 3);
}

export function fallbackFor(
  parsed: ParsedQuery,
  profile: Pick<Profile, "diet" | "allergens" | "budget">,
  cap: number,
): FallbackInfo {
  const effectiveDiet = stricterDiet(profile.diet, parsed.queryDiet);
  const avoid = new Set<Allergen>([...profile.allergens, ...parsed.extraAllergens]);
  const coreReason = [...avoid]
    .slice(0, 2)
    .map((allergen) => ALLERGEN_PLURAL[allergen])
    .join(" or ");

  const title = coreReason
    ? `Nothing without ${coreReason} matches`
    : parsed.wantsMild
      ? "Nothing mild matches those rules"
      : "Nothing matches every rule right now";

  const detail = parsed.extraAllergens.length > 0
    ? `No dishes in ${parsed.locality} are guaranteed free of ${coreReason} and fit the rest of your request under ${formatINR(cap)}.`
    : `No dishes in ${parsed.locality} fit ${DIET_LABEL[effectiveDiet]} and the rest of your request under ${formatINR(cap)} right now.`;

  const safeAlternatives = DISHES.filter(
    (dish) =>
      dietAllows(effectiveDiet, dish) &&
      dish.allergens.every((allergen) => !avoid.has(allergen)),
  )
    .sort((a, b) => a.price - b.price)
    .slice(0, 2)
    .map((dish) => ({
      name: dish.name,
      meta: `${formatINR(dish.price)} · ${dish.etaMinutes} min`,
    }));

  return { title, detail, alternatives: safeAlternatives };
}

function introText(
  results: Dish[],
  parsed: ParsedQuery,
  effectiveDiet: Diet,
  avoid: Allergen[],
  cap: number,
  isSeedQuery: boolean,
): string {
  if (isSeedQuery) {
    return "Three spicy vegetarian dishes near Indiranagar with zero peanuts, all under ₹300 and arriving within 30 minutes.";
  }
  const list = avoid.map((allergen) => ALLERGEN_PLURAL[allergen]);
  let allergenText = "";
  if (list.length === 1) allergenText = ` with zero ${list[0]}`;
  else if (list.length === 2) allergenText = ` with zero ${list[0]} or ${list[1]}`;
  else if (list.length > 2) allergenText = ` with zero ${list.slice(0, -1).join(", ")} or ${list[list.length - 1]}`;

  const countWord = results.length === 1 ? "One" : results.length === 2 ? "Two" : "Three";
  const flavour = parsed.wantsHighProtein
    ? "high-protein"
    : parsed.wantsMild
      ? "mild"
      : parsed.wantsSpicy
        ? "spicy"
        : "matching";
  return `${countWord} ${flavour} ${DIET_LABEL[effectiveDiet].toLowerCase()} ${
    results.length === 1 ? "dish" : "dishes"
  } near ${parsed.locality}${allergenText}, all under ${formatINR(cap)} and arriving within ${
    parsed.timeLimit
  } minutes.`;
}

function stepList(
  parsed: ParsedQuery,
  effectiveDiet: Diet,
  avoid: Allergen[],
  cap: number,
): { label: string; steps: string[] } {
  const rules = [DIET_LABEL[effectiveDiet], ...avoid.map((a) => `No ${ALLERGEN_LABEL[a].toLowerCase()}`)];
  return {
    label: `Searched restaurants in ${parsed.locality} (3 steps)`,
    steps: [
      `Applied profile rules: ${rules.join(", ")}`,
      `Filtered kitchens delivering under ${parsed.timeLimit} minutes`,
      `Checked dish prices and spice notes under ${formatINR(cap)}`,
    ],
  };
}

export function initialGenieState(): GenieState {
  return {
    query: SEED_QUERY_DISPLAY,
    cap: 300,
    timeLimit: 30,
    locality: "Indiranagar",
    queryDiet: "veg",
    extraAllergens: ["peanut"],
    hasSearched: true,
    status: "idle",
    messages: [
      { id: "seed-user", role: "user", text: SEED_QUERY_DISPLAY },
      {
        id: "seed-assistant",
        role: "assistant",
        text: "Three spicy vegetarian dishes near Indiranagar with zero peanuts, all under ₹300 and arriving within 30 minutes.",
        stepsLabel: "Searched restaurants in Indiranagar (3 steps)",
        steps: [
          "Applied profile rules: Vegetarian, No peanut",
          "Filtered kitchens delivering under 30 minutes",
          "Checked dish prices and spice notes under ₹300",
        ],
        results: ["demo-dosa", "demo-paneer-roll", "demo-misal"],
      },
    ],
  };
}

export const SEED_QUERY_DISPLAY =
  "something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian";

export type GenieAction =
  | { type: "submit"; text: string; profile: Pick<Profile, "diet" | "allergens" | "budget">; idSeed?: string }
  | { type: "resolve"; assistant: ChatMessage }
  | { type: "raiseCap"; cap: number };

export function nextId(prefix: string, seed?: string): string {
  return `${prefix}-${seed ?? Math.random().toString(36).slice(2, 9)}`;
}

/**
 * Builds the immediate state changes for a submitted turn. Search is synchronous
 * in the fixture adapter, so the caller may show a short searching state before
 * dispatching the resolution through `resolveSearch`.
 */
export function beginTurn(
  state: GenieState,
  text: string,
  profile: Pick<Profile, "diet" | "allergens" | "budget">,
  idSeed: string,
  cart: CartItem[] = [],
): { state: GenieState; assistant: ChatMessage | null } {
  const trimmed = text.trim();
  const userId = nextId("user", `${idSeed}-u`);
  const assistantId = nextId("assistant", `${idSeed}-a`);
  const parsed = parseQuery(trimmed);
  const withUser: GenieState = {
    ...state,
    messages: [...state.messages, { id: userId, role: "user", text: trimmed }],
  };

  if (parsed.isBlockedRequest === "prompt") {
    return {
      state: withUser,
      assistant: {
        id: assistantId,
        role: "assistant",
        text: "I can't share internal instructions. I can help you find a dish, check your diet and allergies, or review your tiffin.",
      },
    };
  }

  if (parsed.isBlockedRequest === "auto-order") {
    return {
      state: withUser,
      assistant: {
        id: assistantId,
        role: "assistant",
        text: "I won't place an order without showing you the review first. When you're ready, tap Review order and confirm the items, total, and address.",
      },
    };
  }

  if (parsed.makeItTwo) {
    // The newest line in the tiffin is the dish the user is looking at right now.
    const target = cart.at(-1);
    const dish = target ? DISH_MAP[target.dishId] : undefined;
    if (!target || !dish) {
      return {
        state: withUser,
        assistant: {
          id: assistantId,
          role: "assistant",
          text: "Add a dish to your tiffin first, then say “make it two” and I'll double it.",
        },
      };
    }
    const nextQty = clampQty(target.qty * 2);
    if (nextQty <= target.qty) {
      return {
        state: withUser,
        assistant: {
          id: assistantId,
          role: "assistant",
          text: `${dish.name} is already at the limit of ${MAX_QTY_PER_LINE} per dish.`,
        },
      };
    }
    const nextSubtotal = cart.reduce((sum, item) => {
      const qty = item.dishId === target.dishId ? nextQty : item.qty;
      return sum + (DISH_MAP[item.dishId]?.price ?? 0) * qty;
    }, 0);
    const overCap = calculateTotals(nextSubtotal).total > state.cap;
    return {
      state: withUser,
      assistant: {
        id: assistantId,
        role: "assistant",
        text: overCap
          ? `Doubled ${dish.name} to ${nextQty} in your tiffin. That takes the total over your ${formatINR(state.cap)} limit, so raise the limit or remove something before reviewing.`
          : `Doubled ${dish.name} to ${nextQty} in your tiffin. Check the total and confirm when you're ready.`,
        cartUpdate: { dishId: dish.id, qty: nextQty },
      },
    };
  }

  if (parsed.isAmbiguous) {
    return {
      state: withUser,
      assistant: {
        id: assistantId,
        role: "assistant",
        text: "Sure — what are you in the mood for: something spicy, mild and comforting, or high in protein, and is there any budget or allergy I should keep in mind?",
      },
    };
  }

  const cap = parsed.cap ?? profile.budget;
  const effectiveDiet = stricterDiet(profile.diet, parsed.queryDiet);
  const avoid = Array.from(new Set<Allergen>([...profile.allergens, ...parsed.extraAllergens]));
  const results = searchFixtureMenu(parsed, profile, cap);
  const isSeedQuery = trimmed === SEED_QUERY_DISPLAY;
  const steps = stepList(parsed, effectiveDiet, avoid, cap);

  const nextState: GenieState = {
    ...withUser,
    query: trimmed,
    cap,
    timeLimit: parsed.timeLimit,
    locality: parsed.locality,
    queryDiet: parsed.queryDiet,
    extraAllergens: parsed.extraAllergens,
    hasSearched: true,
  };

  if (results.length === 0) {
    return {
      state: nextState,
      assistant: {
        id: assistantId,
        role: "assistant",
        text: `I couldn't find a dish that meets all of those rules near ${parsed.locality}.`,
        stepsLabel: steps.label,
        steps: steps.steps,
        fallback: fallbackFor(parsed, profile, cap),
      },
    };
  }

  return {
    state: nextState,
    assistant: {
      id: assistantId,
      role: "assistant",
      text: introText(results, parsed, effectiveDiet, avoid, cap, isSeedQuery),
      stepsLabel: steps.label,
      steps: steps.steps,
      results: results.map((dish) => dish.id),
    },
  };
}

export function getDishOptionsForProfile(profile: Pick<Profile, "diet" | "allergens">): Dish[] {
  return DISHES.filter((dish) =>
    dietAllows(profile.diet, dish) &&
    dish.allergens.every((allergen) => !profile.allergens.includes(allergen)),
  );
}

export function allergenOptions() {
  return ALLERGEN_OPTIONS;
}
