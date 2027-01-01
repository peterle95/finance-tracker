import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultDocument, formatCurrency } from "../../shared/finance";
import { DashboardScreen } from "./DashboardScreen";

function documentWithActivity() {
  const document = defaultDocument();
  document.categories.Expense = ["Food", "Equipment"];
  document.travel_categories = { Expense: ["Food", "Rail"], Income: [] };
  document.budget_settings.monthly_income = [{ amount: 500, description: "Base income", start_date: "2026-06-01", end_date: null }];
  document.expenses = [
    { date: "2026-05-04", category: "Rail", description: "Earlier train", amount: 75, scope: "travel" },
    { date: "2026-06-12", category: "Food", description: "Home lunch", amount: 40 },
    { date: "2026-06-21", category: "Food", description: "Travel lunch", amount: 120, scope: "travel" },
    { date: "2026-07-01", behavior_date: "2026-06-10", category: "Equipment", description: "Pay next month", amount: 80 }
  ];
  return document;
}

describe("DashboardScreen", () => {
  beforeEach(() => vi.setSystemTime(new Date("2026-06-26T12:00:00Z")));
  afterEach(() => vi.useRealTimers());

  it("uses the shell's activity scope without applying it to the global budget or carryover", () => {
    const document = documentWithActivity();
    const onAddTransaction = vi.fn();
    const { rerender } = render(<DashboardScreen document={document} activityScope="all" onAddTransaction={onAddTransaction} />);
    const balance = screen.getByRole("region", { name: "Flexible balance" });
    expect(balance.textContent).toContain(formatCurrency(265));
    expect(within(balance).getByTitle(/^Compared with May 26: -75,00\s€$/)).toBeTruthy();
    const categories = within(screen.getByRole("radiogroup", { name: "Category" }));
    expect(categories.getByRole("radio", { name: /Food \(Home\)/ }).textContent).toContain("25%");
    expect(categories.getByRole("radio", { name: /Food \(Travel\)/ }).textContent).toContain("75%");
    expect(screen.getByRole("img", { name: `Total ${formatCurrency(160)}` })).toBeTruthy();
    expect(screen.getByText("Pay next month").parentElement?.textContent).toContain("Jul 1 · Spent Jun 10");
    expect(categories.queryByRole("radio", { name: /Equipment/ })).toBeNull();
    expect(categories.queryByRole("radio", { name: /Rail/ })).toBeNull();

    rerender(<DashboardScreen document={document} activityScope="travel" onAddTransaction={onAddTransaction} />);
    expect(screen.queryByLabelText("Dashboard activity scope")).toBeNull();
    expect(screen.queryByText("Home lunch")).toBeNull();
    expect(screen.getByText("Travel lunch")).toBeTruthy();
    const travelCategories = within(screen.getByRole("radiogroup", { name: "Category" }));
    expect(travelCategories.getByRole("radio", { name: /Food/ }).textContent).toContain("100%");
    expect(travelCategories.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("img", { name: `Total ${formatCurrency(120)}` })).toBeTruthy();
    const bars = within(screen.getByRole("group", { name: /Expenses by period/ }));
    expect(bars.getByRole("button", { name: /June 2026 · Week 3: 120,00\s€/ })).toBeTruthy();
    expect(bars.getByRole("button", { name: /June 2026 · Week 2: 0,00\s€/ })).toBeTruthy();
    expect(balance.textContent).toContain(formatCurrency(265));
  });

  it("labels the final bucket as days 22 through month end and includes days 29–31", async () => {
    vi.setSystemTime(new Date("2026-07-31T12:00:00Z"));
    const user = userEvent.setup();
    const document = defaultDocument();
    document.expenses = [22, 29, 30, 31].map((day) => ({
      date: `2026-07-${day}`, category: "Food", description: "", amount: day
    }));
    render(<DashboardScreen document={document} onAddTransaction={vi.fn()} />);
    const spending = within(screen.getByRole("group", { name: "Spending period" }));
    await user.click(spending.getByRole("button", { name: "1M" }));
    const plot = within(screen.getByRole("group", { name: /Expenses by period/ }));
    expect(plot.getAllByRole("button")).toHaveLength(4);
    expect(plot.getByRole("button", { name: /July 2026 · Days 22–end: 112,00\s€/ })).toBeTruthy();
    expect(plot.getAllByText("Days 22–end")).toHaveLength(2);
  });

  it("changes each chart's period independently and supports keyboard bar selection", async () => {
    const user = userEvent.setup();
    render(<DashboardScreen document={documentWithActivity()} onAddTransaction={vi.fn()} />);
    expect(screen.getByLabelText<HTMLSelectElement>("Dashboard activity scope").value).toBe("all");
    const spending = within(screen.getByRole("group", { name: "Spending period" }));
    const category = within(screen.getByRole("group", { name: "Category period" }));
    await user.click(spending.getByRole("button", { name: "1M" }));
    expect(category.getByRole("button", { name: "1M" }).getAttribute("aria-pressed")).toBe("true");
    const bars = within(screen.getByRole("group", { name: /Expenses by period/ })).getAllByRole("button");
    expect(bars).toHaveLength(4);
    bars[0].focus();
    await user.keyboard("{ArrowRight}{Enter}");
    expect(globalThis.document.activeElement).toBe(bars[1]);
    expect(bars[1].getAttribute("aria-pressed")).toBe("true");
    await user.click(category.getByRole("button", { name: "3M" }));
    const rail = within(screen.getByRole("radiogroup", { name: "Category" })).getByRole("radio", { name: /Rail/ });
    await user.click(rail);
    expect(rail.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("img", { name: `Rail ${formatCurrency(75)}` })).toBeTruthy();
    expect(spending.getByRole("button", { name: "1M" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("retains the empty-state copy and delegates every production action", async () => {
    const user = userEvent.setup();
    const onAddTransaction = vi.fn();
    const onNavigate = vi.fn();
    render(<DashboardScreen document={defaultDocument()} onAddTransaction={onAddTransaction} onNavigate={onNavigate} />);
    expect(screen.getByRole("heading", { name: "Your money, clearly" }).textContent).toBe("Dashboard");
    expect(screen.getByText("No spending in this period.")).toBeTruthy();
    expect(screen.getByText("No expenses yet")).toBeTruthy();
    expect(screen.getByText("Start with your first transaction")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Budget remaining" }).getAttribute("aria-valuenow")).toBe("0");
    await user.click(screen.getByRole("button", { name: "Add income" }));
    await user.click(screen.getByRole("button", { name: "Add expense" }));
    await user.click(screen.getByRole("button", { name: "Add an expense" }));
    await user.click(screen.getByRole("button", { name: "View all" }));
    await user.click(screen.getByRole("button", { name: "View budget" }));
    expect(onAddTransaction.mock.calls).toEqual([["Income"], ["Expense"], ["Expense"]]);
    expect(onNavigate.mock.calls).toEqual([["transactions"], ["budget"]]);
  });
});
