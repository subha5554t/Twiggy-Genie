import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmationBody, shortAddress } from "./ConfirmationBody";
import { DISH_MAP, makeOrderItem } from "@/lib/catalog";
import type { Preview } from "@/lib/types";

function makePreview(overrides: Partial<Preview> = {}): Preview {
  const items = [makeOrderItem(DISH_MAP["demo-dosa"], 1), makeOrderItem(DISH_MAP["demo-coffee"], 1)];
  return {
    id: "preview-1",
    expiresAt: 10_000_000,
    restaurantId: "filter-room",
    restaurantName: "The Filter Room",
    area: "Indiranagar",
    items,
    subtotal: 250,
    deliveryFee: 25,
    total: 275,
    address: "42, 12th Main Road, HAL 2nd Stage, Indiranagar",
    etaMinutes: 22,
    highValue: false,
    ...overrides,
  };
}

function makeGroupPreview(): Preview {
  return makePreview({
    id: "preview-group",
    restaurantId: "nizam-street",
    restaurantName: "Nizam Street Kitchen",
    area: "Koramangala",
    items: [makeOrderItem(DISH_MAP["demo-biryani"], 6), makeOrderItem(DISH_MAP["demo-salan"], 6)],
    subtotal: 2400,
    deliveryFee: 50,
    total: 2450,
    etaMinutes: 34,
    highValue: true,
  });
}

describe("shortAddress", () => {
  it("keeps the last two comma-separated parts", () => {
    expect(shortAddress("42, 12th Main Road, HAL 2nd Stage, Indiranagar", "Indiranagar")).toBe(
      "HAL 2nd Stage, Indiranagar",
    );
  });

  it("falls back to the only part or the area", () => {
    expect(shortAddress("42 Main Road", "Indiranagar")).toBe("42 Main Road");
    expect(shortAddress("  ", "Indiranagar")).toBe("Indiranagar");
  });
});

describe("ConfirmationBody", () => {
  it("renders the standard ₹275 confirmation with live countdown", async () => {
    const user = userEvent.setup();
    const onPlace = vi.fn();
    const onChangeSomething = vi.fn();
    render(
      <ConfirmationBody
        preview={makePreview()}
        limit={350}
        remainingMs={582_000}
        acknowledged={false}
        onAcknowledgedChange={() => {}}
        onPlace={onPlace}
        onChangeSomething={onChangeSomething}
      />,
    );

    expect(screen.getByRole("heading", { level: 2, name: "Standard tiffin" })).toBeInTheDocument();
    expect(screen.getByText("Arrives in 22 min · HAL 2nd Stage, Indiranagar")).toBeInTheDocument();
    expect(screen.getByText("Valid for 9:42")).toBeInTheDocument();
    expect(screen.getByText("1 × Gunpowder Masala Dosa")).toBeInTheDocument();
    expect(screen.getByText("1 × Madras Filter Coffee")).toBeInTheDocument();
    expect(screen.getByText("Delivery & packaging")).toBeInTheDocument();
    expect(screen.getByText("Total to pay")).toBeInTheDocument();
    expect(screen.getByText("₹275", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/above your usual/)).not.toBeInTheDocument();

    const place = screen.getByRole("button", { name: "Place order" });
    expect(place).toBeEnabled();
    await user.click(place);
    expect(onPlace).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Change something" }));
    expect(onChangeSomething).toHaveBeenCalledTimes(1);
  });

  it("shows the expired state with Refresh quote instead of Place order", async () => {
    const user = userEvent.setup();
    const onRefresh = vi.fn();
    const onChangeSomething = vi.fn();
    render(
      <ConfirmationBody
        preview={makePreview()}
        limit={350}
        remainingMs={0}
        acknowledged={false}
        onAcknowledgedChange={() => {}}
        onPlace={() => {}}
        onChangeSomething={onChangeSomething}
        onRefresh={onRefresh}
      />,
    );

    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByText("Confirmation expired")).toBeInTheDocument();
    expect(screen.getByText(/10-minute price and delivery window/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Refresh quote" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Change something" }));
    expect(onChangeSomething).toHaveBeenCalledTimes(1);
  });

  it("gates the ₹2,450 group tiffin behind the explicit checkbox", async () => {
    const user = userEvent.setup();
    const onPlace = vi.fn();

    function StatefulHighValue() {
      const [acknowledged, setAcknowledged] = useState(false);
      return (
        <ConfirmationBody
          preview={makeGroupPreview()}
          limit={500}
          remainingMs={120_000}
          acknowledged={acknowledged}
          onAcknowledgedChange={setAcknowledged}
          onPlace={onPlace}
          onChangeSomething={() => {}}
        />
      );
    }

    render(<StatefulHighValue />);

    expect(screen.getByRole("heading", { level: 2, name: "Group tiffin (₹2,450)" })).toBeInTheDocument();
    expect(screen.getByText("Valid for 2:00")).toBeInTheDocument();
    expect(
      screen.getByText(
        "This order is above your usual ₹500 meal limit. Confirm the amount below before placing it.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("6 × Hyderabadi Subz Dum Biryani")).toBeInTheDocument();
    expect(screen.getByText("6 × Mirchi Ka Salan & Raita")).toBeInTheDocument();
    expect(screen.getByText("₹50", { selector: "span" })).toBeInTheDocument();

    const place = screen.getByRole("button", { name: "Place order" });
    const checkbox = screen.getByRole("checkbox", { name: "I want to order ₹2,450 of food" });
    expect(checkbox).not.toBeChecked();
    expect(place).toBeDisabled();
    await user.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(place).toBeEnabled();
    await user.click(place);
    expect(onPlace).toHaveBeenCalledTimes(1);
  });

  it("shows placing, error and placed states", () => {
    const base = {
      preview: makePreview(),
      limit: 350,
      remainingMs: 120_000,
      acknowledged: false,
      onAcknowledgedChange: () => {},
      onPlace: () => {},
      onChangeSomething: () => {},
    };

    const { rerender } = render(<ConfirmationBody {...base} placing error="Could not place the order." />);
    expect(screen.getByRole("button", { name: "Placing order…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Change something" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not place the order.");

    const onReset = vi.fn();
    rerender(
      <ConfirmationBody
        {...base}
        placedLabel="Order placed — preview #TG-4822"
        onReset={onReset}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Order placed — preview #TG-4822");
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview again" })).toBeInTheDocument();
  });
});
