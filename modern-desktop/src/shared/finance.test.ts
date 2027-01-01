import { describe, expect, it } from "vitest";
import {
  assetAllocation,
  autoAssignCategoryBudgets,
  autoDistributeGoals,
  createSnapshot,
  dailyBudgetDevelopment,
  defaultDocument,
  getActiveFixedCosts,
  getActiveMonthlyIncome,
  getGoals,
  historicalBreakdown,
  historicalTotals,
  makeTransaction,
  mergeDocuments,
  monthlyGoalAllocation,
  monthOffset,
  monthTransactions,
  netWorthTrendProjection,
  negativeCarryover,
  normalizeDocument,
  rawNetAvailableForSpending,
  setMonthlyGoalAllocation,
  snapshotChanges
} from "./finance";

describe("shared finance compatibility", () => {
  it("offsets calendar months without changing the result by time zone", () => {
    expect(monthOffset("2026-01", 0)).toBe("2026-01");
    expect(monthOffset("2026-01", -1)).toBe("2025-12");
    expect(monthOffset("2025-12", 1)).toBe("2026-01");
  });

  it("preserves unknown root and budget fields during a save merge", () => {
    const current = defaultDocument();
    current.desktop_only = { retain: true };
    current.budget_settings.legacy_widget = { enabled: true };
    const requested = structuredClone(current);
    requested.budget_settings.savings_balance = 4200;

    const merged = mergeDocuments(current, requested);

    expect(merged.desktop_only).toEqual({ retain: true });
    expect(merged.budget_settings.legacy_widget).toEqual({ enabled: true });
    expect(merged.budget_settings.savings_balance).toBe(4200);
  });

  it("books BNPL expenses next month while retaining their behavior date", () => {
    const transaction = makeTransaction("Expense", {
      date: "2026-06-16",
      amount: 25.5,
      category: "Shopping",
      description: "Klarna purchase"
    }, true);

    expect(transaction.date).toBe("2026-07-01");
    expect(transaction.behavior_date).toBe("2026-06-16");
  });

  it("filters reports by transaction date or spend-date metadata", () => {
    const document = defaultDocument();
    document.expenses.push({
      date: "2026-07-01",
      behavior_date: "2026-06-16",
      amount: 25.5,
      category: "Shopping",
      description: "Klarna purchase"
    });

    expect(monthTransactions(document, "Expense", "2026-06")).toHaveLength(0);
    expect(monthTransactions(document, "Expense", "2026-06", "behavior")).toHaveLength(1);
    expect(monthTransactions(document, "Expense", "2026-07", "behavior")).toHaveLength(0);
  });

  it("projects net worth from the average recent snapshot change", () => {
    const document = defaultDocument();
    document.budget_settings.asset_snapshots = [
      { date: "2026-01-01", net_worth: 1000, bank_balance: 1000, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-02-01", net_worth: 1200, bank_balance: 1200, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-03-01", net_worth: 900, bank_balance: 900, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 }
    ];

    const result = netWorthTrendProjection(document, 2, 6, "2026-07");

    expect(result?.averageMonthlyChange).toBe(-50);
    expect(result?.intervals).toHaveLength(2);
    expect(result?.rows).toEqual([
      { month: "2026-07", change: -50, balance: 850 },
      { month: "2026-08", change: -50, balance: 800 }
    ]);
  });

  it("builds complete historical category and over-under series", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 1000;
    document.budget_settings.fixed_costs = [{ amount: 100, description: "Rent", start_date: "2026-01-01", end_date: null }];
    document.incomes.push({ date: "2026-06-05", amount: 50, category: "Bonus", description: "Bonus" });
    document.expenses.push(
      { date: "2026-06-10", amount: 10, category: "Food", description: "Lunch" },
      { date: "2026-07-01", behavior_date: "2026-06-16", amount: 25, category: "Shopping", description: "BNPL" }
    );

    expect(historicalBreakdown(document, "Expense", ["2026-06", "2026-07"], "categories", true, "behavior")).toEqual([
      { name: "Food", values: [10, 0] },
      { name: "Shopping", values: [25, 0] },
      { name: "Fixed Costs", values: [100, 100] }
    ]);
    expect(historicalBreakdown(document, "Expense", ["2026-06"], "over-under", false, "behavior")).toEqual([
      { name: "Total Income", values: [1050] },
      { name: "Total Expenses", values: [135] }
    ]);
    expect(historicalBreakdown(document, "Expense", ["2026-06"], "flexible", false, "behavior")).toEqual([
      { name: "Flexible Income", values: [50] },
      { name: "Flexible Costs", values: [35] }
    ]);
    expect(historicalTotals(document, "Expense", 1, "2026-06", "behavior", false)[0].value).toBe(35);
    expect(historicalTotals(document, "Expense", 1, "2026-06", "behavior", true)[0].value).toBe(135);
  });

  it("ignores Travel expense actuals when auto-assigning Home limits", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 100;
    document.expenses = [
      { date: "2026-06-01", amount: 25, category: "Food", description: "" },
      { date: "2026-06-02", amount: 100, category: "Food", description: "", scope: "travel" }
    ];

    const limits = autoAssignCategoryBudgets(document, "2026-06");
    expect(limits.percentages.Food).toBe(25);
    expect(limits.isOverspent).toBe(false);
  });

  it("requires snapshot history and finite projection inputs", () => {
    const document = defaultDocument();

    expect(netWorthTrendProjection(document, 12, 6)).toBeNull();
    expect(netWorthTrendProjection(document, Number.NaN, 6)).toBeNull();
    expect(historicalTotals(document, "Expense", Number.NaN)).toEqual([]);
  });

  it("uses active date windows for income and fixed costs", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = [
      { amount: 2500, description: "Salary", start_date: "2026-01-01", end_date: null },
      { amount: 300, description: "Old role", start_date: "2025-01-01", end_date: "2025-12-31" }
    ];
    document.budget_settings.fixed_costs = [
      { amount: 900, description: "Rent", start_date: "2026-01-01", end_date: null },
      { amount: 60, description: "Old plan", start_date: "2025-01-01", end_date: "2025-12-31" }
    ];

    expect(getActiveMonthlyIncome(document, "2026-06")).toBe(2500);
    expect(getActiveFixedCosts(document, "2026-06")).toHaveLength(1);
  });

  it("builds the daily budget depletion series with income spikes", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 310;
    document.budget_settings.fixed_costs = [{ amount: 100, description: "Rent", start_date: "2026-07-01", end_date: null }];
    document.incomes.push({ date: "2026-07-02", amount: 40, category: "Bonus", description: "Bonus" });
    document.expenses.push({ date: "2026-07-02", amount: 20, category: "Food", description: "Lunch" });

    const points = dailyBudgetDevelopment(document, "2026-07", false, new Date("2026-07-02T12:00:00Z"));

    expect(points).toHaveLength(31);
    expect(points[0]).toMatchObject({ day: 1, remainingBudget: 210, dailyTarget: 6.77 });
    expect(points[1]).toMatchObject({ day: 2, remainingBudget: 230, dailyTarget: 8.33 });
    expect(points.at(-1)).toMatchObject({ day: 31, remainingBudget: 230, dailyTarget: 230 });
  });

  it("carries the previous month balance into the next budget", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 100;
    document.budget_settings.fixed_costs = [];
    document.expenses.push({
      id: "overspend",
      date: "2026-05-02",
      amount: 125,
      category: "Food",
      description: "Groceries"
    });

    expect(negativeCarryover(document, "2026-06")).toBe(-25);
  });

  it("reduces carryover with positive standalone monthly balances", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 500;
    document.expenses.push(
      { date: "2026-01-02", amount: 1000, category: "Food", description: "Groceries" },
      { date: "2026-02-02", amount: 400, category: "Food", description: "Groceries" },
      { date: "2026-03-02", amount: 200, category: "Food", description: "Groceries" },
      { date: "2026-04-02", amount: 550, category: "Food", description: "Groceries" }
    );

    expect(negativeCarryover(document, "2026-05", 4)).toBe(-150);
  });

  it("exposes negative raw spending capacity for safety previews", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 100;
    document.budget_settings.fixed_costs = [{ amount: 150, description: "Rent", start_date: "2026-01-01", end_date: null }];

    expect(rawNetAvailableForSpending(document, "2026-06")).toBe(-50);
  });

  it("records snapshots from the current balance fields", () => {
    const document = defaultDocument();
    document.budget_settings.bank_account_balance = 1000;
    document.budget_settings.wallet_balance = 50;
    document.budget_settings.savings_balance = 5000;

    const snapshot = createSnapshot(document, "2026-06-30", "Month end");

    expect(snapshot.net_worth).toBe(6050);
    expect(snapshot.note).toBe("Month end");
  });

  it("calculates snapshot changes by mode", () => {
    const history = [
      { date: "2026-01-01", net_worth: 1000, bank_balance: 1000, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-02-01", net_worth: 1200, bank_balance: 1200, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-03-01", net_worth: 1100, bank_balance: 1100, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 }
    ];

    expect(snapshotChanges(history).map((snapshot) => snapshot.change)).toEqual([0, 200, -100]);
    expect(snapshotChanges(history, "from-beginning").map((snapshot) => snapshot.change)).toEqual([0, 200, 100]);
  });

  it("rounds signed loan balances and excludes liabilities from asset allocation", () => {
    const document = defaultDocument();
    document.budget_settings.bank_account_balance = 2305.77;
    document.budget_settings.loans = [{
      id: "loan-1",
      borrower: "Friend",
      amount: -4347.039999999995,
      description: "Amount owed",
      date: "2026-07-10"
    }];
    document.budget_settings.money_lent_balance = -4347.039999999995;

    const normalized = normalizeDocument(document);
    const allocation = assetAllocation(normalized);

    expect(normalized.budget_settings.money_lent_balance).toBe(-4347.04);
    expect(allocation.assets).toEqual([{ name: "Bank", value: 2305.77 }]);
    expect(allocation.liabilities).toEqual([{ name: "Money owed", value: -4347.04 }]);
  });

  it("records and reverses the current month's goal allocation", () => {
    const goal = {
      name: "Emergency fund",
      target_amount: 1200,
      allocated_amount: 0,
      target_date: "2026-03-02"
    };
    const now = new Date(2026, 0, 1, 12);

    expect(monthlyGoalAllocation(goal, now)).toEqual({ month: "2026-01", amount: 600, isComplete: false });

    const completed = setMonthlyGoalAllocation(goal, monthlyGoalAllocation(goal, now), true);
    expect(completed).toMatchObject({
      allocated_amount: 600,
      monthly_allocation: { month: "2026-01", amount: 600, allocated_amount_before: 0 }
    });
    expect(monthlyGoalAllocation(completed, now)).toEqual({ month: "2026-01", amount: 600, isComplete: true });

    const undone = setMonthlyGoalAllocation(completed, monthlyGoalAllocation(completed, now), false);
    expect(undone.allocated_amount).toBe(0);
    expect(undone.monthly_allocation).toBeUndefined();

    const manuallyChanged = { ...completed, allocated_amount: 100 };
    expect(setMonthlyGoalAllocation(manuallyChanged, monthlyGoalAllocation(manuallyChanged, now), false).allocated_amount).toBe(100);
  });

  it("marks a past target date overdue instead of recommending its full balance", () => {
    const goal = {
      name: "Bike",
      target_amount: 300,
      allocated_amount: 0,
      target_date: "2026-04-15"
    };

    expect(monthlyGoalAllocation(goal, new Date(2026, 8, 10, 12))).toEqual({
      month: "2026-09",
      amount: null,
      isComplete: false,
      isOverdue: true
    });
  });

  it("uses legacy current_amount for goals", () => {
    const document = normalizeDocument({
      ...defaultDocument(),
      budget_settings: {
        ...defaultDocument().budget_settings,
        savings_goals: [{ name: "Emergency fund", target_amount: 1000, current_amount: 250 }]
      }
    });

    expect(getGoals(document)[0].allocated_amount).toBe(250);
  });

  it("clears a monthly marker when auto-distributing", () => {
    const document = defaultDocument();
    document.budget_settings.savings_balance = 100;
    document.budget_settings.savings_goals = [{
      name: "Emergency fund",
      target_amount: 100,
      allocated_amount: 20,
      monthly_allocation: { month: "2026-01", amount: 20, allocated_amount_before: 0 }
    }];

    const goal = autoDistributeGoals(document)[0];

    expect(goal.allocated_amount).toBe(100);
    expect(goal.monthly_allocation).toBeUndefined();
  });
});
