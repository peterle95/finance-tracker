import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { defaultDocument, monthOffset } from "../../shared/finance";
import type { FinanceDocument } from "../../shared/types";
import { BudgetScreen } from "./BudgetScreen";

function renderWithOptimisticSave(initial: FinanceDocument) {
  let settle: (success: boolean) => void = () => {};
  const save = vi.fn((_next: FinanceDocument) => new Promise<boolean>((resolve) => { settle = resolve; }));

  function Budget() {
    const [document, setDocument] = useState(initial);
    return <BudgetScreen document={document} onSave={async (next) => {
      setDocument(next);
      const succeeded = await save(next);
      if (!succeeded) setDocument(document);
      return succeeded;
    }} />;
  }

  render(<Budget />);
  return { save, finish: (success: boolean) => act(async () => { settle(success); }) };
}

describe("BudgetScreen lending", () => {
  it("navigates between budget months", async () => {
    const user = userEvent.setup();
    render(<BudgetScreen document={defaultDocument()} onSave={vi.fn()} />);

    const month = screen.getByLabelText("Budget month") as HTMLInputElement;
    const now = new Date();
    const startMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    expect(month.value).toBe(startMonth);
    const carryoverMonths = screen.getByLabelText("Carryover months") as HTMLInputElement;
    expect(carryoverMonths.value).toBe("3");
    fireEvent.change(carryoverMonths, { target: { value: "5" } });
    expect(carryoverMonths.value).toBe("5");
    await user.click(screen.getByRole("button", { name: "Previous month" }));
    expect(month.value).toBe(monthOffset(startMonth, -1));
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(month.value).toBe(startMonth);
  });

  it("opens a loan modifier and confirms amount changes", async () => {
    const user = userEvent.setup();
    const save = vi.fn();
    const document = defaultDocument();
    document.budget_settings.loans = [{
      id: "loan-1",
      borrower: "Alex",
      amount: 125,
      description: "Concert tickets",
      date: "2026-06-10"
    }];
    document.budget_settings.money_lent_balance = 125;
    render(<BudgetScreen document={document} onSave={save} />);

    await user.click(screen.getByRole("button", { name: "Modify loan for Alex" }));

    const dialog = screen.getByRole("dialog");
    expect((within(dialog).getByLabelText("Borrower") as HTMLInputElement).value).toBe("Alex");
    expect((within(dialog).getByLabelText("Amount") as HTMLInputElement).value).toBe("125");
    expect((within(dialog).getByLabelText("Description") as HTMLInputElement).value).toBe("Concert tickets");

    const amount = within(dialog).getByLabelText("Amount");
    await user.clear(amount);
    await user.type(amount, "175");
    await user.type(within(dialog).getByLabelText("Notes"), "Repay after payday");
    await user.click(within(dialog).getByRole("button", { name: "Done" }));

    expect(screen.getByText(/Difference: \+50,00/)).toBeTruthy();
    expect(save).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Confirm and save" }));

    expect(save).toHaveBeenCalledWith(expect.objectContaining({
      budget_settings: expect.objectContaining({
        money_lent_balance: 175,
        loans: [expect.objectContaining({ id: "loan-1", amount: 175, notes: "Repay after payday" })]
      })
    }));
  });

  it("opens and closes fixed income and fixed cost views from balances", async () => {
    const user = userEvent.setup();
    render(<BudgetScreen document={defaultDocument()} onSave={vi.fn()} />);

    expect(screen.queryByRole("heading", { name: "Income sources" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Fixed income" }));
    expect(screen.getByRole("heading", { name: "Income sources" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close fixed income" }));
    expect(screen.queryByRole("heading", { name: "Income sources" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Fixed costs" }));
    expect(screen.getByRole("heading", { name: "Recurring costs" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Close fixed costs" }));
    expect(screen.queryByRole("heading", { name: "Recurring costs" })).toBeNull();
  });
});

describe("BudgetScreen saves", () => {
  it.each([false, true])("keeps a fixed-cost draft on the correct row when deletion succeeds: %s", async (succeeded) => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.budget_settings.fixed_costs = ["Rent", "Phone", "Insurance"].map((description, index) => ({
      description, amount: 10 * (index + 1), start_date: "2020-01-01", end_date: null
    }));
    const { save, finish } = renderWithOptimisticSave(document);

    await user.click(screen.getByRole("button", { name: "Edit fixed cost Insurance" }));
    const amount = screen.getByLabelText<HTMLInputElement>("Amount");
    await user.clear(amount);
    await user.type(amount, "35");
    const rent = screen.getAllByRole("listitem").find((item) => item.textContent?.includes("Rent"))!;
    await user.click(within(rent).getByRole("button", { name: "Remove fixed cost" }));
    expect(screen.queryByText("Rent")).toBeNull();
    expect((screen.getByRole("button", { name: "Save changes" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(amount.form!);
    expect(save).toHaveBeenCalledTimes(1);
    await finish(succeeded);

    expect(amount.value).toBe("35");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const persisted = save.mock.calls[1][0].budget_settings.fixed_costs;
    expect(persisted?.map(({ description, amount }) => [description, amount])).toEqual([
      ...(succeeded ? [] : [["Rent", 10]]), ["Phone", 20], ["Insurance", 35]
    ]);
    await finish(true);
  });

  it("keeps the balance draft after a failed save and guards duplicate submissions", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.budget_settings.bank_account_balance = 100;
    const { save, finish } = renderWithOptimisticSave(document);
    await user.click(screen.getByRole("button", { name: "Edit balances" }));
    const dialog = within(screen.getByRole("dialog"));
    const bank = dialog.getByLabelText<HTMLInputElement>("Bank");
    const goal = dialog.getByLabelText<HTMLInputElement>("Daily savings goal");
    await user.clear(bank);
    await user.type(bank, "175.5");
    await user.clear(goal);
    await user.type(goal, "42");
    await user.click(dialog.getByRole("button", { name: "Save balances" }));
    await finish(false);

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(dialog.getByRole("alert")).toBeTruthy();
    expect(bank.value).toBe("175.5");
    expect(goal.value).toBe("42");
    await user.click(dialog.getByRole("button", { name: "Save balances" }));
    expect((dialog.getByRole("button", { name: "Save balances" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(bank.form!);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].budget_settings).toMatchObject({ bank_account_balance: 175.5, daily_savings_goal: 42 });
    await finish(true);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens on the local calendar month and uses the same local date in the chart", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 5, 30, 23, 30));
    try {
      render(<BudgetScreen document={defaultDocument()} onSave={vi.fn()} />);
      expect(screen.getByLabelText<HTMLInputElement>("Budget month").value).toBe("2026-06");
      expect(screen.getByText("Tuesday, June 30, 2026")).toBeTruthy();
      expect(screen.getByText("Today · Jun 30")).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("BudgetScreen activity and carryover", () => {
  it("shows scoped activity by booking month without changing the plan", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    const save = vi.fn();
    document.budget_settings.travel_mode = { default_reporting_scope: "travel", recording_mode: "home" };
    document.expenses = [
      { description: "Hotel", date: "2026-06-26", amount: 40, category: "Stay", scope: "travel" },
      { description: "Groceries", date: "2026-06-25", amount: 30, category: "Food" },
      { description: "Train", date: "2026-06-08", amount: 15, category: "Transit", scope: "travel" },
      { description: "Booked next month", date: "2026-07-01", behavior_date: "2026-06-28", amount: 50, category: "Stay", scope: "travel" }
    ];
    document.incomes = [{ description: "Reimbursement", date: "2026-06-27", amount: 25, category: "Refund", scope: "travel" }];
    render(<BudgetScreen document={document} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Budget month"), { target: { value: "2026-06" } });
    const card = within(screen.getByRole("region", { name: "Budget activity" }));
    const scope = card.getByLabelText<HTMLSelectElement>("Budget activity scope");
    const plan = screen.getByRole("region", { name: "Monthly plan" });
    const initialPlan = plan.textContent;

    expect(scope.value).toBe("travel");
    expect(card.getAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent)).toEqual(["Reimbursement", "Hotel", "Train"]);
    expect(card.queryByText("Booked next month")).toBeNull();
    await user.selectOptions(scope, "all");
    expect(card.getByText("Groceries")).toBeTruthy();
    expect(card.queryByText("Train")).toBeNull();
    expect(plan.textContent).toBe(initialPlan);
    await user.click(card.getByRole("button", { name: "View all" }));
    const dialog = within(screen.getByRole("dialog", { name: "Budget activity" }));
    expect(dialog.getByText("June 2026 · All activity")).toBeTruthy();
    expect(dialog.getByText("Train")).toBeTruthy();
    expect(dialog.queryByText("Booked next month")).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await user.selectOptions(scope, "travel");
    await user.click(screen.getByRole("button", { name: "Next month" }));
    expect(card.getByText("Booked next month")).toBeTruthy();
    expect(card.queryByText("Hotel")).toBeNull();
    expect(save).not.toHaveBeenCalled();
  });

  it("labels positive and negative carryover according to the existing net balance", () => {
    const document = defaultDocument();
    document.budget_settings.monthly_income = 100;
    document.expenses = [{ description: "May expense", date: "2026-05-10", amount: 20, category: "Food" }];
    const save = vi.fn();
    const { rerender } = render(<BudgetScreen document={document} onSave={save} />);
    fireEvent.change(screen.getByLabelText("Budget month"), { target: { value: "2026-06" } });
    fireEvent.change(screen.getByLabelText("Carryover months"), { target: { value: "1" } });
    const carryover = screen.getByRole("checkbox", { name: "Include previous deficits and surpluses" });
    expect(screen.getByLabelText("Include previous deficits")).toBe(carryover);
    expect(screen.getByText("Surplus carryover (1 month)").nextElementSibling?.textContent).toMatch(/^80,00/);
    rerender(<BudgetScreen document={{ ...document, expenses: [{ ...document.expenses[0], amount: 150 }] }} onSave={save} />);
    expect(screen.getByText("Deficit carryover (1 month)").nextElementSibling?.textContent).toMatch(/^-50,00/);
  });
});
