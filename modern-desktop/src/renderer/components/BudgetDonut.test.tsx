import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { formatCurrency } from "../../shared/finance";
import { BudgetDonut } from "./BudgetDonut";

const cats = [
  { name: "Housing", amount: 144 },
  { name: "Food", amount: 61 },
  { name: "Transport", amount: 29 }
];

describe("BudgetDonut", () => {
  it("draws the given slices, totals in the hole, and toggles 3D/Flat", async () => {
    const user = userEvent.setup();
    const { container } = render(<BudgetDonut categories={cats} />);
    expect(screen.getByRole("heading", { name: "Budget" })).toBeTruthy();
    expect(container.querySelector(".bdg")?.getAttribute("data-stroke")).toBe("on");
    expect(container.querySelectorAll("svg path").length).toBeGreaterThan(0);

    const keys = within(screen.getByRole("radiogroup", { name: "Category" }));
    expect(keys.getByRole("radio", { name: /Housing/ }).textContent).toContain("62%");
    expect(keys.getByRole("radio", { name: /Food/ }).textContent).toContain("26%");
    expect(screen.getByRole("img", { name: `Total ${formatCurrency(234)}` })).toBeTruthy();

    const view = within(screen.getByRole("radiogroup", { name: "View" }));
    expect(view.getByRole("radio", { name: "3D" }).getAttribute("aria-checked")).toBe("true");
    await user.click(view.getByRole("radio", { name: "Flat" }));
    expect(view.getByRole("radio", { name: "Flat" }).getAttribute("aria-checked")).toBe("true");
  });

  it("rolls the centre figure to the picked slice and back", async () => {
    const user = userEvent.setup();
    render(<BudgetDonut categories={cats} title="" />);
    expect(screen.queryByRole("heading", { name: "Budget" })).toBeNull();
    const food = screen.getByRole("radio", { name: /Food/ });
    await user.click(food);
    expect(food.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("img", { name: `Food ${formatCurrency(61)}` })).toBeTruthy();
    await user.click(food);
    expect(food.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByRole("img", { name: `Total ${formatCurrency(234)}` })).toBeTruthy();
  });

  it("reports selection through onSelect when controlled", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<BudgetDonut categories={cats} selectedIndex={1} onSelect={onSelect} />);
    await user.click(screen.getByRole("radio", { name: /Housing/ }));
    expect(onSelect).toHaveBeenLastCalledWith(0);
    await user.click(screen.getByRole("radio", { name: /Food/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });

  it("renders nothing without positive slices", () => {
    const { container } = render(<BudgetDonut categories={[{ name: "Refund", amount: -5 }]} />);
    expect(container.firstChild).toBeNull();
  });
});
