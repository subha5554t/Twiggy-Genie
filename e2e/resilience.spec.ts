import { expect, test, type Page } from "@playwright/test";

const ROUTES = [
  "/",
  "/genie",
  "/login",
  "/signup",
  "/profile",
  "/orders",
  "/orders/TG-4821",
  "/connect",
  "/states",
  "/order-confirmation",
] as const;

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  return errors;
}

async function overflowPx(page: Page): Promise<number> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const body = document.body;
    return Math.max(doc.scrollWidth, body.scrollWidth) - window.innerWidth;
  });
}

interface FocusInfo {
  tag: string;
  id: string;
  text: string;
  ariaLabel: string;
  href: string | null;
  name: string | null;
  dialogRole: string | null;
  inLastRollRow: boolean;
  inAside: boolean;
}

async function focused(page: Page): Promise<FocusInfo> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el) {
      return {
        tag: "",
        id: "",
        text: "",
        ariaLabel: "",
        href: null,
        name: null,
        dialogRole: null,
        inLastRollRow: false,
        inAside: false,
      };
    }
    const dialog = el.closest('[role="dialog"], [role="alertdialog"]');
    const rollRows = Array.from(document.querySelectorAll("article")).filter(
      (article) => article.querySelector("h2")?.textContent === "Fiery Paneer Tikka Kathi Roll",
    );
    return {
      tag: el.tagName.toLowerCase(),
      id: el.id,
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
      ariaLabel: el.getAttribute("aria-label") ?? "",
      href: el.getAttribute("href"),
      name: el.getAttribute("name"),
      dialogRole: dialog ? dialog.getAttribute("role") : null,
      inLastRollRow:
        rollRows.length > 0 && rollRows[rollRows.length - 1].contains(el),
      inAside: Boolean(el.closest("aside")),
    };
  });
}

/** Tabs forward (or backward) until the focused element matches; never uses a pointer. */
async function tabUntil(
  page: Page,
  label: string,
  predicate: (info: FocusInfo) => boolean,
  options: { shift?: boolean; max?: number } = {},
): Promise<FocusInfo> {
  const { shift = false, max = 140 } = options;
  for (let attempt = 0; attempt < max; attempt += 1) {
    await page.keyboard.press(shift ? "Shift+Tab" : "Tab");
    const info = await focused(page);
    if (predicate(info)) return info;
  }
  throw new Error(
    `Keyboard focus never reached ${label}. Last focus: ${JSON.stringify(await focused(page))}`,
  );
}

test.describe("Responsive layout and console health", () => {
  test("keeps every route within 360px with no horizontal overflow or console errors", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const errors = watchErrors(page);

    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("h1").first(), `h1 on ${route}`).toBeVisible();
      await expect
        .poll(() => overflowPx(page), { message: `horizontal overflow on ${route}` })
        .toBeLessThanOrEqual(0);
    }

    // Mobile overlays must not introduce overflow either.
    await page.goto("/genie");
    await page.waitForLoadState("networkidle");
    const cartToggle = page.locator('button[aria-controls="mobile-cart-body"]');
    await cartToggle.click();
    await expect(page.locator("#mobile-cart-body")).toBeVisible();
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await cartToggle.click();

    await page.getByRole("button", { name: "Open menu" }).click();
    const menu = page.getByRole("dialog", { name: "Site menu" });
    await expect(menu).toBeVisible();
    expect(await overflowPx(page)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();

    expect(errors).toEqual([]);
  });

  test("keeps every route within 1440px with no horizontal overflow or console errors", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = watchErrors(page);

    for (const route of ROUTES) {
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await expect(page.locator("h1").first(), `h1 on ${route}`).toBeVisible();
      await expect
        .poll(() => overflowPx(page), { message: `horizontal overflow on ${route}` })
        .toBeLessThanOrEqual(0);
    }

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("navigation", { name: "Primary" })).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe("Keyboard-only ordering", () => {
  test("signs up, saves a profile, orders, confirms, tracks and cancels using only the keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Signup with Tab, typing and Enter only.
    await page.goto("/signup");
    await page.waitForLoadState("networkidle");
    await tabUntil(page, "email input", (info) => info.tag === "input" && info.name === "email");
    await page.keyboard.type("keyboard@example.in");
    await tabUntil(
      page,
      "password input",
      (info) => info.tag === "input" && info.name === "password",
    );
    await page.keyboard.type("tiffin123");
    await tabUntil(
      page,
      "Create account button",
      (info) => info.tag === "button" && info.text === "Create account",
    );
    await page.keyboard.press("Enter");
    await page.waitForURL("**/profile");

    // 2. Profile: replace the address and save, then Shift+Tab back to the Genie nav link.
    await expect(
      page.getByRole("heading", { level: 1, name: "Diet, allergies, and address" }),
    ).toBeVisible();
    await tabUntil(
      page,
      "address input",
      (info) => info.tag === "input" && info.name === "address",
    );
    await page.keyboard.press("Control+a");
    await page.keyboard.type("18, 5th Cross, Domlur, Bengaluru");
    await tabUntil(
      page,
      "Save preferences button",
      (info) => info.tag === "button" && info.text === "Save preferences",
    );
    await page.keyboard.press("Enter");
    await expect(page.getByRole("status")).toContainText("Preferences saved.");

    await tabUntil(
      page,
      "Genie nav link",
      (info) => info.tag === "a" && info.href === "/genie" && info.text === "Genie",
      { shift: true },
    );
    await page.keyboard.press("Enter");
    await page.waitForURL("**/genie");

    // 3. Chat: search for a paneer roll and add the newest result.
    await expect(page.locator('button[aria-controls="mobile-cart-body"]')).toBeAttached();
    await tabUntil(
      page,
      "chat input",
      (info) => info.tag === "input" && info.id === "chat-input",
    );
    await page.keyboard.type("paneer roll under Rs 400");
    await page.keyboard.press("Enter");
    await expect(
      page.getByText(
        "One matching vegetarian dish near Indiranagar with zero peanuts, all under ₹400 and arriving within 30 minutes.",
      ),
    ).toBeVisible();

    await tabUntil(
      page,
      "Add to cart on the newest paneer roll row",
      (info) => info.tag === "button" && info.text === "Add to cart" && info.inLastRollRow,
    );
    await page.keyboard.press("Enter");

    const conflict = page.getByRole("alertdialog", { name: "Replace your tiffin?" });
    await expect(conflict).toBeVisible();
    await tabUntil(
      page,
      "Replace tiffin button",
      (info) => info.tag === "button" && info.text === "Replace tiffin" && info.dialogRole === "alertdialog",
    );
    await page.keyboard.press("Enter");
    await expect(conflict).toBeHidden();
    await expect(page.getByRole("complementary").getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();

    // 4. Review sheet: keyboard to Review order, tab inside the dialog, place the order.
    await tabUntil(
      page,
      "Review order button",
      (info) => info.tag === "button" && info.text === "Review order" && info.inAside,
    );
    await page.keyboard.press("Enter");
    const sheet = page.getByRole("dialog", { name: "Standard tiffin" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByText("Arrives in 25 min · Domlur, Bengaluru")).toBeVisible();
    await tabUntil(
      page,
      "Place order button",
      (info) => info.tag === "button" && info.text === "Place order" && info.dialogRole === "dialog",
    );
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/orders\/TG-\d{4}\?placed=1$/);
    const orderId = page.url().match(/\/orders\/(TG-\d{4})/)![1];

    // 5. Track: cancel through the dialog, then reorder with the keyboard.
    await expect(page.getByRole("heading", { level: 1, name: `Order #${orderId}` })).toBeVisible();
    await tabUntil(
      page,
      "Cancel order trigger",
      (info) => info.tag === "button" && info.text === "Cancel order" && info.dialogRole === null,
    );
    await page.keyboard.press("Enter");
    const cancelDialog = page.getByRole("alertdialog", { name: "Cancel this order?" });
    await expect(cancelDialog).toBeVisible();
    await tabUntil(
      page,
      "Cancel order confirm button",
      (info) => info.tag === "button" && info.text === "Cancel order" && info.dialogRole === "alertdialog",
    );
    await page.keyboard.press("Enter");
    await expect(cancelDialog).toBeHidden();
    await expect(page.getByText("You cancelled this order.")).toBeVisible();

    await tabUntil(
      page,
      "Reorder tiffin button",
      (info) => info.tag === "button" && info.text === "Reorder tiffin",
    );
    await page.keyboard.press("Enter");
    await page.waitForURL("**/genie");
    await expect(page.getByRole("complementary").getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(
      page.getByText(
        `I've restored your Nizam Street Kitchen tiffin from order #${orderId}. Check the items and confirm when you're ready.`,
      ),
    ).toBeVisible();
  });
});

test.describe("prefers-reduced-motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("shows the static tiffin poster instead of the WebGL scene and keeps ordering usable", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = watchErrors(page);

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    expect(
      await page.evaluate(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches),
    ).toBe(true);
    const heroStage = page.locator('main [role="img"][aria-label*="tiffin"]');
    await expect(heroStage).toBeVisible();
    await expect(heroStage).not.toHaveAttribute("aria-label", /Drag to turn it/);
    await expect(page.locator("canvas")).toHaveCount(0);
    const heroPoster = heroStage.locator("img");
    await expect(heroPoster).toBeVisible();
    await expect
      .poll(() => heroPoster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);

    await page.goto("/genie");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator('aside [role="img"][aria-label*="tiffin"] img')).toBeVisible();

    await page.getByRole("complementary").getByRole("button", { name: "Review order" }).click();
    const sheet = page.getByRole("dialog", { name: "Standard tiffin" });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Place order" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();

    expect(errors).toEqual([]);
  });
});

test.describe("WebGL disabled", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const proto = HTMLCanvasElement.prototype as unknown as {
        getContext: (this: HTMLCanvasElement, type: string, ...args: unknown[]) => unknown;
      };
      const original = proto.getContext;
      proto.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (typeof type === "string" && type.toLowerCase().includes("webgl")) return null;
        return original.call(this, type, ...args);
      };
    });
  });

  test("falls back to the static poster on Home and Genie with no page errors", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = watchErrors(page);

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("heading", { level: 1, name: "Say what you want to eat" })).toBeVisible();
    const heroStage = page.locator('main [role="img"][aria-label*="tiffin"]');
    await expect(heroStage).toBeVisible();
    await expect(heroStage).not.toHaveAttribute("aria-label", /Drag to turn it/);
    await expect(page.locator("canvas")).toHaveCount(0);
    const heroPoster = heroStage.locator("img");
    await expect(heroPoster).toBeVisible();
    await expect
      .poll(() => heroPoster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
      .toBe(true);

    // The Home ask form still hands off to Genie and runs the search.
    await page.locator("#home-query").fill("paneer roll under ₹400");
    await page.getByRole("button", { name: "Find food" }).click();
    await page.waitForURL("**/genie");
    await expect(
      page.getByText(
        "One matching vegetarian dish near Indiranagar with zero peanuts, all under ₹400 and arriving within 30 minutes.",
      ),
    ).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    const cartStage = page.locator('aside [role="img"][aria-label*="tiffin"]');
    await expect(cartStage).toBeVisible();
    await expect(cartStage.locator("img")).toBeVisible();

    expect(errors).toEqual([]);
  });
});

test.describe("Refresh mid-chat", () => {
  test("restores the tiffin and chat thread after a reload", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/genie");
    await page.waitForLoadState("networkidle");

    await page.locator("#chat-input").fill("paneer roll under ₹400");
    await page.locator("#chat-input").press("Enter");
    await expect(
      page.getByText(
        "One matching vegetarian dish near Indiranagar with zero peanuts, all under ₹400 and arriving within 30 minutes.",
      ),
    ).toBeVisible();

    const rollRow = page
      .locator("article")
      .filter({ has: page.getByRole("heading", { level: 2, name: "Fiery Paneer Tikka Kathi Roll" }) })
      .last();
    await rollRow.getByRole("button", { name: "Add to cart" }).click();
    await page
      .getByRole("alertdialog", { name: "Replace your tiffin?" })
      .getByRole("button", { name: "Replace tiffin" })
      .click();
    const aside = page.getByRole("complementary");
    await expect(aside.getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(aside.getByText("₹265", { exact: true })).toBeVisible();

    await page.reload();
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText(
        "One matching vegetarian dish near Indiranagar with zero peanuts, all under ₹400 and arriving within 30 minutes.",
      ),
    ).toBeVisible();
    const restoredAside = page.getByRole("complementary");
    await expect(restoredAside.getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(restoredAside.getByText("₹265", { exact: true })).toBeVisible();
    await expect(restoredAside.getByText("Gunpowder Masala Dosa")).toHaveCount(0);
  });
});
