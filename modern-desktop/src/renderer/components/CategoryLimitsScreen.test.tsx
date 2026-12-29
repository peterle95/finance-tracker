import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { defaultDocument } from "../../shared/finance";
import { CategoryLimitsScreen } from "./CategoryLimitsScreen";

describe("CategoryLimitsScreen", () => {
  it("inserts added categories alphabetically", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.categories.Expense = ["Sparkasse", "Travel"];
    const onSave = vi.fn();

    render(<CategoryLimitsScreen document={document} onModeChange={vi.fn()} onSave={onSave} />);
    await user.type(screen.getByPlaceholderText("New expense category"), "Sweets");
    await user.click(screen.getByRole("button", { name: "Add category" }));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
      categories: expect.objectContaining({ Expense: ["Sparkasse", "Sweets", "Travel"] })
    }));
  });

  it("adds Travel income without a Home limit or a recurring income source", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.budget_settings.travel_mode = { recording_mode: "travel" };
    const onSave = vi.fn();
    render(<CategoryLimitsScreen document={document} onModeChange={vi.fn()} onSave={onSave} />);
    expect(screen.queryByRole("button", { name: /Auto-assign/ })).toBeNull();
    await user.selectOptions(screen.getByLabelText("Category type"), "Income");
    await user.type(screen.getByLabelText("Category name"), "Salary");
    await user.click(screen.getByRole("button", { name: "Add category" }));

    expect(onSave).toHaveBeenCalledWith({
      ...document,
      travel_categories: { Expense: [], Income: ["Salary"] }
    });
  });

  it("disables limit and category mutations while a save is pending", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn();
    render(<CategoryLimitsScreen document={defaultDocument()} saving onModeChange={vi.fn()} onSave={onSave} />);

    for (const control of [
      screen.getByRole<HTMLInputElement>("slider", { name: "Food limit" }),
      screen.getByRole<HTMLInputElement>("spinbutton", { name: "Food percentage" }),
      screen.getByRole<HTMLButtonElement>("button", { name: "Auto-assign from spending" }),
      screen.getByRole<HTMLButtonElement>("button", { name: "Remove Food" }),
      screen.getByRole<HTMLButtonElement>("button", { name: "Add category" })
    ]) {
      expect(control.disabled).toBe(true);
    }
    await user.click(screen.getByRole("button", { name: "Auto-assign from spending" }));
    expect(onSave).not.toHaveBeenCalled();
  });
});
