import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { currentMonth, defaultDocument, formatCurrency } from "../../shared/finance";
import { ProjectionScreen } from "./ProjectionScreen";
import { ReportsScreen } from "./ReportsScreen";

describe("ReportsScreen history", () => {
  it("offers legacy history breakdown controls", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.categories.Expense.push("__proto__");
    document.expenses.push({ date: "2026-07-01", amount: 10, category: "__proto__", description: "Prototype-safe category" });
    render(<ReportsScreen document={document} onExport={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "History" }));
    const breakdown = screen.getByLabelText("History breakdown") as HTMLSelectElement;
    expect(breakdown.value).toBe("total");
    expect(screen.getByText("Include fixed costs")).toBeTruthy();

    await user.selectOptions(breakdown, "categories");
    expect((screen.getByLabelText("History display") as HTMLSelectElement).value).toBe("value");

    await user.selectOptions(breakdown, "flexible");
    await user.selectOptions(screen.getByLabelText("History display"), "percentage");
    expect(screen.getByRole("heading", { name: "Flexible income vs costs" })).toBeTruthy();
  });
});

describe("ReportsScreen breakdown", () => {
  it("excludes recurring costs by default and supports a month range", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.budget_settings.fixed_costs = [{ amount: 50, description: "Rent", start_date: "2026-01-01", end_date: null }];
    document.expenses.push({ date: currentMonth() + "-15", amount: 25, category: "Food", description: "Groceries" });
    render(<ReportsScreen document={document} onExport={vi.fn()} />);

    const includeFixedCosts = screen.getByText("Include fixed costs").closest("label")?.querySelector("input");
    expect(includeFixedCosts).toBeTruthy();
    expect((includeFixedCosts as HTMLInputElement).checked).toBe(false);
    expect(screen.getAllByText("Food").length).toBeGreaterThan(0);
    expect(screen.queryByText("Fixed Costs")).toBeNull();

    await user.click(includeFixedCosts as HTMLInputElement);
    expect(screen.getAllByText("Fixed Costs").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Range" }));
    fireEvent.change(screen.getByLabelText("Report from month"), { target: { value: "2026-01" } });
    fireEvent.change(screen.getByLabelText("Report to month"), { target: { value: "2026-02" } });
    expect(screen.getByText("2026-01 to 2026-02")).toBeTruthy();
  });

  it("drives the BudgetDonut from the ranking and back", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.expenses.push({ date: currentMonth() + "-15", amount: 25, category: "Food", description: "Groceries" });
    document.expenses.push({ date: currentMonth() + "-16", amount: 10, category: "Utilities", description: "Power" });
    render(<ReportsScreen document={document} onExport={vi.fn()} />);

    const foodKey = screen.getByRole("radio", { name: /Food/ });
    await user.click(foodKey);
    expect(foodKey.getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("button", { name: /Food/ }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("img", { name: `Food ${formatCurrency(25)}` })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: /Utilities/ }));
    expect(screen.getByRole("radio", { name: /Utilities/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("img", { name: `Utilities ${formatCurrency(10)}` })).toBeTruthy();
  });

  it("separates same-name categories in All and excludes recurring records from Travel charts and exports", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    const month = currentMonth();
    document.travel_categories = { Expense: ["Food", "Fixed Costs"], Income: [] };
    document.budget_settings.monthly_income = 500;
    document.budget_settings.fixed_costs = [{ amount: 50, description: "Rent", start_date: month + "-01", end_date: null }];
    document.expenses = [
      { date: month + "-01", amount: 10, category: "Food", description: "" },
      { date: month + "-01", amount: 30, category: "Food", description: "", scope: "travel" },
      { date: month + "-01", amount: 5, category: "Fixed Costs", description: "", scope: "travel" }
    ];
    const exportReport = vi.fn();
    render(<ReportsScreen document={document} onExport={exportReport} />);
    await user.click(screen.getByText("Include fixed costs"));
    const ranking = () => within(screen.getByRole("group", { name: "Category totals" }));
    expect(ranking().getByText("Food (Home)")).toBeTruthy();
    expect(ranking().getByText("Food (Travel)")).toBeTruthy();
    expect(ranking().getByText("Fixed Costs")).toBeTruthy();
    expect(ranking().getByText("Fixed Costs (Travel)")).toBeTruthy();
    const exportButton = screen.getByRole("button", { name: "Export report" });
    await user.click(exportButton);
    expect(exportReport.mock.lastCall?.[1]).toMatch(/Scope: All[\s\S]*Fixed Costs: 50,00[\s\S]*Food \(Travel\): 30,00[\s\S]*Food \(Home\): 10,00[\s\S]*Fixed Costs \(Travel\): 5,00/);

    await user.selectOptions(screen.getByLabelText("Report scope"), "travel");
    expect(ranking().getByText("Fixed Costs").textContent).toContain("5,00");
    expect(screen.queryByText("Include fixed costs")).toBeNull();
    expect(ranking().getByText("Food")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "History" }));
    await user.selectOptions(screen.getByLabelText("History breakdown"), "over-under");
    await user.click(exportButton);
    expect(exportReport.mock.lastCall?.[1]).toMatch(/Scope: Travel[\s\S]*Total Income 0,00[\s\S]*Total Expenses 35,00/);

    await user.selectOptions(screen.getByLabelText("Report scope"), "home");
    await user.click(exportButton);
    expect(exportReport.mock.lastCall?.[1]).toMatch(/Scope: Home[\s\S]*Total Income 500,00[\s\S]*Total Expenses 60,00/);
  });
});

describe("ProjectionScreen", () => {
  it("renders and exports net worth trend mode", async () => {
    const user = userEvent.setup();
    const exportReport = vi.fn();
    const document = defaultDocument();
    document.budget_settings.asset_snapshots = [
      { date: "2026-05-01", net_worth: 1000, bank_balance: 1000, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-06-01", net_worth: 1100, bank_balance: 1100, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 }
    ];
    render(<ProjectionScreen document={document} onExport={exportReport} />);

    await user.click(screen.getByRole("button", { name: "Export projection" }));
    expect(exportReport).toHaveBeenLastCalledWith(expect.stringMatching(/^financial_projection_target_savings_\d{4}-\d{2}-\d{2}\.txt$/), expect.stringContaining("TARGET SAVINGS PROJECTION"));

    await user.click(screen.getByRole("button", { name: "Net worth trend" }));
    expect(screen.getByRole("heading", { name: "Continue your recorded trajectory" })).toBeTruthy();
    expect(screen.getByText("2026-05-01 → 2026-06-01")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Export projection" }));
    expect(exportReport).toHaveBeenLastCalledWith(expect.stringMatching(/^financial_projection_net_worth_trend_\d{4}-\d{2}-\d{2}\.txt$/), expect.stringContaining("NET WORTH TREND PROJECTION"));
  });
});
