import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultDocument } from "../../shared/finance";
import { parseBankCsvText } from "../../shared/reconciliation";
import type { FinanceDocument } from "../../shared/types";
import { ReconciliationScreen } from "./ReconciliationScreen";

describe("ReconciliationScreen", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("reviews and confirms a possible match without saving or changing the other selections", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    const onSave = vi.fn<(next: FinanceDocument) => void>();
    document.expenses.push({ id: "rail", date: "2026-06-24", amount: 14.5, category: "Transportation", description: "Existing train fare" });
    vi.stubGlobal("finance", { chooseBankCsv: vi.fn().mockResolvedValue(parseBankCsvText(
      "Date,Amount,Payee\n2026-06-25,-14.50,Rail ticket\n2026-06-22,-7.50,Cafe"
    )) });
    render(<ReconciliationScreen document={document} onSave={onSave} />);

    await user.click(screen.getByRole("button", { name: "Import CSV" }));
    await user.click(screen.getByRole("button", { name: "Possible" }));
    await user.click(screen.getByRole("checkbox", { name: "Select Rail ticket" }));
    const open = screen.getByRole("button", { name: "Review possible match for Rail ticket" });
    await user.click(open);

    const dialog = within(screen.getByRole("dialog", { name: "Review possible match" }));
    expect(dialog.getByText("Existing train fare")).toBeTruthy();
    expect(dialog.getByText("Rail ticket")).toBeTruthy();
    expect(dialog.getByText("2026-06-24")).toBeTruthy();
    expect(dialog.getByText("2026-06-25")).toBeTruthy();
    expect(dialog.getAllByText(/14,50/)).toHaveLength(2);
    await waitFor(() => expect(dialog.getByRole("button", { name: "Cancel" })).toBe(window.document.activeElement));
    await user.keyboard("{Escape}");
    await waitFor(() => expect(window.document.activeElement).toBe(open));

    await user.keyboard("{Enter}");
    await user.click(screen.getByRole("button", { name: "Confirm match" }));
    expect(onSave).not.toHaveBeenCalled();
    await waitFor(() => expect(window.document.activeElement).toBe(screen.getByRole("heading", { name: "Bank statement" })));
    await user.click(screen.getByRole("button", { name: "Re-check matches" }));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toBe("1 of 2 rows");
    const add = screen.getByRole("button", { name: "Add selected" });
    expect(window.document.getElementById(add.getAttribute("aria-describedby") ?? "")?.textContent).toContain("1 selected total · 1 hidden");
    await user.click(add);
    expect(onSave.mock.calls[0]?.[0].expenses.map((entry) => entry.description)).toEqual(["Existing train fare", "Cafe"]);

    await user.click(screen.getByRole("button", { name: "Import CSV" }));
    expect(screen.getByRole("button", { name: "Review possible match for Rail ticket" })).toBeTruthy();
  });

  it("does not confirm a possible match without a transaction reference", async () => {
    const user = userEvent.setup();
    const document = defaultDocument();
    document.expenses.push({ date: "2026-06-24", amount: 14.5, category: "Transportation", description: "Legacy train fare" });
    vi.stubGlobal("finance", { chooseBankCsv: vi.fn().mockResolvedValue(parseBankCsvText("Date,Amount,Payee\n2026-06-25,-14.50,Rail ticket")) });
    render(<ReconciliationScreen document={document} onSave={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Import CSV" }));
    await user.click(screen.getByRole("button", { name: "Review possible match for Rail ticket" }));
    const dialog = within(screen.getByRole("dialog", { name: "Review possible match" }));
    expect(dialog.getByText(/has no transaction ID/)).toBeTruthy();
    expect((dialog.getByRole("button", { name: "Confirm match" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
