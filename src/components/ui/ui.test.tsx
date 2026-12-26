import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";
import { QuantityStepper } from "./QuantityStepper";
import { ReasoningDisclosure } from "./ReasoningDisclosure";
import { SafetyPills } from "./SafetyPills";
import { VegMark } from "./VegMark";

describe("QuantityStepper", () => {
  it("exposes accessible controls and calls handlers", async () => {
    const user = userEvent.setup();
    const onIncrement = vi.fn();
    const onDecrement = vi.fn();
    render(
      <QuantityStepper
        qty={2}
        itemName="Gunpowder Masala Dosa"
        onIncrement={onIncrement}
        onDecrement={onDecrement}
      />,
    );

    expect(screen.getByRole("group", { name: "Quantity for Gunpowder Masala Dosa" })).toBeInTheDocument();
    // The visible number animates with AnimatePresence, so assert on the live sr-only value.
    expect(screen.getByText("2", { selector: "span.sr-only" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Increase quantity of Gunpowder Masala Dosa" }));
    await user.click(screen.getByRole("button", { name: "Decrease quantity of Gunpowder Masala Dosa" }));
    expect(onIncrement).toHaveBeenCalledTimes(1);
    expect(onDecrement).toHaveBeenCalledTimes(1);
  });

  it("disables increment at the line cap", () => {
    render(
      <QuantityStepper
        qty={20}
        itemName="Roasted Papad"
        onIncrement={() => {}}
        onDecrement={() => {}}
        canIncrement={false}
      />,
    );
    expect(screen.getByRole("button", { name: "Increase quantity of Roasted Papad" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Decrease quantity of Roasted Papad" })).toBeEnabled();
  });
});

describe("ReasoningDisclosure", () => {
  it("starts collapsed and reveals the numbered steps", async () => {
    const user = userEvent.setup();
    render(
      <ReasoningDisclosure
        label="Searched restaurants in Indiranagar (3 steps)"
        steps={["Applied profile rules", "Filtered kitchens", "Checked prices"]}
      />,
    );

    const toggle = screen.getByRole("button", { name: /Searched restaurants in Indiranagar/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByText("Applied profile rules")).not.toBeInTheDocument();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Applied profile rules")).toBeInTheDocument();
    expect(screen.getByText("Checked prices")).toBeInTheDocument();
    expect(toggle.getAttribute("aria-controls")).toBeTruthy();
  });
});

describe("SafetyPills", () => {
  it("renders every check with ok and error styling", () => {
    render(
      <SafetyPills
        checks={[
          { key: "diet", label: "Vegetarian", ok: true, tone: "ok" },
          { key: "allergen-dairy", label: "No dairy", ok: false, tone: "error" },
        ]}
      />,
    );
    const list = screen.getByRole("list", { name: "Safety checks" });
    expect(list).toBeInTheDocument();
    const okPill = screen.getByText("Vegetarian");
    const errorPill = screen.getByText("No dairy");
    expect(okPill).toHaveClass("bg-primary-container");
    expect(errorPill).toHaveClass("bg-error-container");
  });
});

describe("VegMark", () => {
  it.each([
    ["veg", "Vegetarian"],
    ["egg", "Contains egg"],
    ["nonveg", "Non-vegetarian"],
  ] as const)("labels the %s mark", (vegType, label) => {
    render(<VegMark vegType={vegType} />);
    expect(screen.getByRole("img", { name: label })).toBeInTheDocument();
  });
});

describe("ConfirmDialog", () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    const [result, setResult] = useState("none");
    return (
      <div>
        <button type="button" onClick={() => setOpen(true)}>
          Open dialog
        </button>
        <output>{result}</output>
        <ConfirmDialog
          open={open}
          title="Replace your tiffin?"
          description={<p>Adding this dish starts a fresh tiffin.</p>}
          confirmLabel="Replace tiffin"
          cancelLabel="Keep current tiffin"
          onConfirm={() => {
            setResult("confirmed");
            setOpen(false);
          }}
          onCancel={() => {
            setResult("cancelled");
            setOpen(false);
          }}
        />
      </div>
    );
  }

  it("traps focus, locks scroll, closes on Escape and restores focus", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open dialog" });
    await user.click(trigger);

    const dialog = screen.getByRole("alertdialog", { name: "Replace your tiffin?" });
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAccessibleDescription("Adding this dish starts a fresh tiffin.");
    expect(dialog).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(screen.getByText("cancelled")).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).not.toBe("hidden");
    expect(trigger).toHaveFocus();
  });

  it("confirms with the primary action and cancels with the secondary action", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog
        open
        title="Cancel this order?"
        description={<p>This can&apos;t be undone.</p>}
        confirmLabel="Cancel order"
        cancelLabel="Keep order"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Keep order" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Cancel order" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Cancel order" })).toHaveClass("btn-danger");

    rerender(
      <ConfirmDialog
        open={false}
        title="Cancel this order?"
        description={<p>This can&apos;t be undone.</p>}
        confirmLabel="Cancel order"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
  });

  it("wraps keyboard focus inside the dialog", async () => {
    const user = userEvent.setup();
    render(
      <ConfirmDialog
        open
        title="Replace your tiffin?"
        description={<p>Pick one.</p>}
        confirmLabel="Replace tiffin"
        cancelLabel="Keep current tiffin"
        onConfirm={() => {}}
        onCancel={() => {}}
      />,
    );
    const dialog = screen.getByRole("alertdialog");
    const cancel = screen.getByRole("button", { name: "Keep current tiffin" });
    const confirm = screen.getByRole("button", { name: "Replace tiffin" });

    await user.tab({ shift: true });
    expect(confirm).toHaveFocus();
    await user.tab();
    expect(cancel).toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
