import { expect, test } from "@playwright/test";

test.describe("Signup, profile, chat order, confirm, track and cancel", () => {
  test("completes the full desktop order journey", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Signup validation and account creation.
    await page.goto("/signup");
    await expect(
      page.getByRole("heading", { level: 1, name: "Create your tiffin account" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByText("Enter your email address.")).toBeVisible();
    await expect(page.getByText("Enter your password.")).toBeVisible();

    await page.getByLabel("Email address").fill("not-an-email");
    await page.getByLabel("Password").fill("short");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(
      page.getByText("Enter a complete email address (e.g. rohan@example.in)."),
    ).toBeVisible();
    await expect(page.getByText("Password must be at least 8 characters long.")).toBeVisible();

    await page.getByLabel("Email address").fill("rohan@example.in");
    await page.getByLabel("Password").fill("tiffin123");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL("**/profile");

    // 2. Profile: save delivery address and confirm header reflects login.
    await expect(
      page.getByRole("heading", { level: 1, name: "Diet, allergies, and address" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
    await page.getByLabel("Delivery address").fill("18, 5th Cross, Domlur, Bengaluru");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status")).toContainText("Preferences saved.");

    // 3. Go to Genie from the primary nav and inspect the seed thread.
    await page.getByRole("navigation", { name: "Primary" }).getByRole("link", { name: "Genie" }).click();
    await page.waitForURL("**/genie");

    const stepsToggle = page.getByRole("button", { name: "Searched restaurants in Indiranagar (3 steps)" });
    await expect(stepsToggle).toHaveAttribute("aria-expanded", "false");
    await stepsToggle.click();
    await expect(page.getByText("Applied profile rules: Vegetarian, No peanut")).toBeVisible();
    await expect(stepsToggle).toHaveAttribute("aria-expanded", "true");

    const aside = page.getByRole("complementary");
    await expect(aside.getByRole("heading", { name: "Your tiffin" })).toBeVisible();
    await expect(aside.getByText("2 tiers · Arrives in 22 min")).toBeVisible();
    await expect(aside.getByText("₹275", { exact: true }).first()).toBeVisible();

    // 4. Chat: search for a dish, handle the cross-kitchen conflict, and replace the tiffin.
    await page.locator("#chat-input").fill("paneer roll under ₹400");
    await page.locator("#chat-input").press("Enter");

    const rollHeading = page.getByRole("heading", { level: 2, name: "Fiery Paneer Tikka Kathi Roll" });
    await expect(rollHeading).toBeVisible();
    // The seed thread already shows this dish, so target the newest result row.
    const rollRow = page.locator("article").filter({ has: rollHeading }).last();
    await expect(rollRow).toContainText("Nizam Street Kitchen · High spice · 25 min");
    await expect(rollRow).toContainText("₹240");
    await rollRow.getByRole("button", { name: "Add to cart" }).click();

    const conflictDialog = page.getByRole("alertdialog", { name: "Replace your tiffin?" });
    await expect(conflictDialog).toBeVisible();
    await conflictDialog.getByRole("button", { name: "Keep current tiffin" }).click();
    await expect(conflictDialog).toBeHidden();
    await expect(aside.getByText("Gunpowder Masala Dosa")).toBeVisible();

    await rollRow.getByRole("button", { name: "Add to cart" }).click();
    await expect(conflictDialog).toBeVisible();
    await conflictDialog.getByRole("button", { name: "Replace tiffin" }).click();
    await expect(conflictDialog).toBeHidden();

    await expect(aside.getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(aside.getByText("1 tier · Arrives in 25 min")).toBeVisible();
    await expect(aside.getByText("₹265", { exact: true })).toBeVisible();
    await expect(aside.getByText("Gunpowder Masala Dosa")).toHaveCount(0);

    // 5. Review order: confirmation sheet opens with a live countdown and no auto-order.
    await aside.getByRole("button", { name: "Review order" }).click();
    const confirmSheet = page.getByRole("dialog", { name: "Standard tiffin" });
    await expect(confirmSheet).toBeVisible();
    await expect(confirmSheet.getByText("Arrives in 25 min · Domlur, Bengaluru")).toBeVisible();
    await expect(confirmSheet.getByText(/Valid for \d+:\d\d/)).toBeVisible();
    await expect(confirmSheet.getByText("1 × Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(confirmSheet.getByText("₹265", { exact: true }).first()).toBeVisible();
    await expect(confirmSheet.getByRole("checkbox")).toHaveCount(0);

    await confirmSheet.getByRole("button", { name: "Place order" }).click();

    // 6. Track: lands on the placed order with a banner and live timeline.
    await page.waitForURL(/\/orders\/TG-\d{4}\?placed=1$/);
    const orderId = page.url().match(/\/orders\/(TG-\d{4})/)![1];
    await expect(page.getByRole("heading", { level: 1, name: `Order #${orderId}` })).toBeVisible();
    const placedBanner = page.getByRole("status").filter({ hasText: "Order placed" });
    await expect(placedBanner).toBeVisible();
    await expect(page.getByText("Nizam Street Kitchen, Koramangala · Expected by")).toBeVisible();
    await expect(page.locator('[aria-current="step"]')).toContainText("Placed");
    await expect(page.getByRole("region", { name: "Live status" })).toBeVisible();

    const summary = page.locator("aside");
    await expect(summary.getByText("₹265", { exact: true })).toBeVisible();
    await expect(summary.getByText("Delivering to 18, 5th Cross, Domlur, Bengaluru")).toBeVisible();

    // 7. Cancel: confirm dialog, cancelled state, and reorder from the cancelled order.
    await summary.getByRole("button", { name: "Cancel order" }).click();
    const cancelDialog = page.getByRole("alertdialog", { name: "Cancel this order?" });
    await expect(cancelDialog).toBeVisible();
    await cancelDialog.getByRole("button", { name: "Cancel order" }).click();
    await expect(cancelDialog).toBeHidden();

    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("You cancelled this order.")).toBeVisible();
    await expect(summary.getByRole("button", { name: "Cancel order" })).toHaveCount(0);
    await expect(page.locator('[aria-current="step"]')).toHaveCount(0);

    await summary.getByRole("button", { name: "Reorder tiffin" }).click();
    await page.waitForURL("**/genie");
    await expect(
      page.getByText(
        `I've restored your Nizam Street Kitchen tiffin from order #${orderId}. Check the items and confirm when you're ready.`,
      ),
    ).toBeVisible();
    const restoredAside = page.getByRole("complementary");
    await expect(restoredAside.getByText("Fiery Paneer Tikka Kathi Roll")).toBeVisible();
    await expect(restoredAside.getByText("₹265", { exact: true })).toBeVisible();

    // 8. History lists the cancelled order and shows the reorder guard copy.
    await page.goto("/orders");
    await expect(page.getByRole("heading", { level: 1, name: "Past tiffins" })).toBeVisible();
    await expect(
      page.getByText("Every order is checked against your current allergy profile before you reorder."),
    ).toBeVisible();
    const historyRow = page
      .locator("li")
      .filter({ hasText: "Nizam Street Kitchen, Koramangala" })
      .filter({ hasText: "Cancelled" });
    await expect(historyRow).toHaveCount(1);
    await expect(historyRow).toContainText("1 × Fiery Paneer Tikka Kathi Roll");
    await expect(historyRow).toContainText("₹265");
    await expect(historyRow.getByRole("button", { name: "Reorder" })).toBeVisible();
    // Older seed history reproduces the Stitch delivered rows.
    const deliveredSeed = page.locator("li").filter({ hasText: "Deccan Spice Co., Domlur" });
    await expect(deliveredSeed).toContainText("Delivered");
    await expect(deliveredSeed).toContainText("₹390");
  });

  test("supports the mobile cart sheet and confirmation sheet at 390px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/genie");

    await expect(page.getByRole("complementary")).toBeHidden();
    const sheetToggle = page.locator('button[aria-controls="mobile-cart-body"]');
    await expect(sheetToggle).toHaveAttribute("aria-expanded", "false");
    await expect(sheetToggle).toContainText("2 items in tiffin");
    await expect(sheetToggle).toContainText("Vegetarian · No peanut · Within ₹300 · 22 min");

    await sheetToggle.click();
    await expect(sheetToggle).toHaveAttribute("aria-expanded", "true");
    const sheetBody = page.locator("#mobile-cart-body");
    await expect(sheetBody.getByText("Gunpowder Masala Dosa")).toBeVisible();
    await expect(sheetBody.getByText("Madras Filter Coffee")).toBeVisible();
    await expect(sheetBody.getByText("₹275", { exact: true })).toBeVisible();

    await sheetBody.getByRole("button", { name: "Review order" }).click();
    const dialog = page.getByRole("dialog", { name: "Standard tiffin" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Place order" })).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(sheetBody.getByRole("button", { name: "Review order" })).toBeFocused();
    await expect(sheetToggle).toHaveAttribute("aria-expanded", "true");
  });
});
