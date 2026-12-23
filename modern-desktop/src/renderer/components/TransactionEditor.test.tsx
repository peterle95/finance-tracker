import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { defaultDocument } from "../../shared/finance";
import { TransactionEditor } from "./TransactionEditor";

describe("TransactionEditor", () => {
  it("submits a new expense through the typed form", async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(
      <TransactionEditor
        open
        document={defaultDocument()}
        type="Expense"
        onOpenChange={vi.fn()}
        onSubmit={submit}
      />
    );

    expect((screen.getByRole("checkbox", { name: /Pay next month/ }) as HTMLInputElement).checked).toBe(true);
    await user.type(screen.getByLabelText("Amount"), "27.5");
    await user.type(screen.getByLabelText("Description"), "Lunch with a friend");
    await user.selectOptions(screen.getByLabelText("Category"), "Food");
    await user.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(submit).toHaveBeenCalledWith("Expense", expect.objectContaining({
      amount: 27.5,
      category: "Food",
      description: "Lunch with a friend",
      behavior_date: expect.any(String)
    }));
  });

  it("requires a manual Travel category and does not fall back to Home", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.budget_settings.travel_mode = { default_recording_mode: "travel" };
    document.travel_categories = { Expense: [], Income: ["Refund"] };
    const submit = vi.fn();
    render(<TransactionEditor open document={document} type="Income" onOpenChange={vi.fn()} onSubmit={submit} />);

    expect(screen.queryByRole("option", { name: "Salary" })).toBeNull();
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("");
    await user.type(screen.getByLabelText("Amount"), "15");
    await user.click(screen.getByRole("button", { name: "Add transaction" }));
    expect(submit).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText("Category"), "Refund");
    await user.click(screen.getByRole("button", { name: "Add transaction" }));
    expect(submit).toHaveBeenCalledWith("Income", expect.objectContaining({ scope: "travel", category: "Refund" }));
  });

  it("requires an explicit destination for scope correction even when the names match", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.travel_categories = { Expense: ["Food"], Income: [] };
    const original = {
      id: "food", date: "2026-10-12", behavior_date: "2026-08-26",
      amount: 25.5, category: "Food", description: "Lunch", extra: true
    };
    const submit = vi.fn();
    render(<TransactionEditor open document={document} type="Expense" transaction={original} onOpenChange={vi.fn()} onSubmit={submit} />);

    await user.selectOptions(screen.getByLabelText("Transaction scope"), "travel");
    expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).not.toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText("Category"), "Food");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).toHaveBeenCalledWith("Expense", { ...original, scope: "travel" }, original);
  });
});
