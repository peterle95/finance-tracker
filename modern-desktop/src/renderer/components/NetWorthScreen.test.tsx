import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createSnapshot, defaultDocument } from "../../shared/finance";
import type { FinanceDocument } from "../../shared/types";
import { NetWorthScreen } from "./NetWorthScreen";

describe("NetWorthScreen snapshot changes", () => {
  it("defaults to month-by-month changes and supports changes from the beginning", async () => {
    const user = userEvent.setup();
    const financeDocument = defaultDocument();
    financeDocument.budget_settings.asset_snapshots = [
      { date: "2026-05-01", net_worth: 1000, bank_balance: 1000, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 },
      { date: "2026-06-01", net_worth: 1200, bank_balance: 1200, wallet_balance: 0, savings_balance: 0, investment_balance: 0, money_lent_balance: 0 }
    ];

    render(<NetWorthScreen document={financeDocument} onSave={vi.fn()} onExport={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Changes over time" })).toBeTruthy();
    expect(screen.getByText("Record and review snapshots")).toBeTruthy();
    expect(screen.queryByPlaceholderText("Month end or milestone")).toBeNull();
    expect(document.querySelector(".snapshot-history-list")).toBeTruthy();

    const monthByMonth = screen.getByRole("button", { name: "Month-by-month" });
    const fromBeginning = screen.getByRole("button", { name: "Since beginning" });
    expect(monthByMonth.getAttribute("aria-pressed")).toBe("true");
    expect(fromBeginning.getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByText(/Since previous: \+200,00/)).toBeTruthy();

    await user.click(fromBeginning);

    expect(monthByMonth.getAttribute("aria-pressed")).toBe("false");
    expect(fromBeginning.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/Since beginning: \+200,00/)).toBeTruthy();
  });

  it.each(["false result", "rejection"])("keeps the snapshot date after a %s and closes after a successful retry", async (failure) => {
    const user = userEvent.setup();
    let settle: (success: boolean) => void = () => {};
    let rejectSave: (error: Error) => void = () => {};
    const save = vi.fn((_next: FinanceDocument) => new Promise<boolean>((resolve, reject) => {
      settle = resolve;
      rejectSave = reject;
    }));
    render(<NetWorthScreen document={defaultDocument()} onSave={save} onExport={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "Record snapshot" }));
    const dialog = screen.getByRole("dialog", { name: "Record a snapshot" });
    const date = within(dialog).getByLabelText<HTMLInputElement>("Date");
    const submit = within(dialog).getByRole<HTMLButtonElement>("button", { name: "Record snapshot" });
    fireEvent.change(date, { target: { value: "2026-06-26" } });
    await user.click(submit);

    expect(screen.getByRole("dialog", { name: "Record a snapshot" })).toBe(dialog);
    expect(submit.disabled).toBe(true);
    fireEvent.submit(submit.form!);
    await user.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Record a snapshot" })).toBe(dialog);
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      if (failure === "rejection") rejectSave(new Error("Disk full"));
      else settle(false);
    });

    expect(within(dialog).getByRole("alert").textContent).toMatch(/could not save/i);
    expect(date.value).toBe("2026-06-26");
    expect(submit.disabled).toBe(false);
    await user.click(submit);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][0].budget_settings.asset_snapshots?.[0].date).toBe("2026-06-26");
    await act(async () => { settle(true); });

    expect(screen.queryByRole("dialog", { name: "Record a snapshot" })).toBeNull();
  });

  it.each([
    { dates: ["2025-01-03", "2026-01-05"], ticks: ["Jan 2025", "Jan 2026"] },
    { dates: ["2025-01-03", "2025-01-04", "2026-01-05"], ticks: ["Jan 3, 2025", "Jan 4, 2025", "Jan 5, 2026"] }
  ])("labels each year in charts with sparse snapshots on $dates", ({ dates, ticks }) => {
    const bounds = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      return this.tagName === "SPAN" ? new DOMRect(0, 0, (this.textContent?.length ?? 0) * 6, 11) : new DOMRect(0, 0, 720, 240);
    });
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
    try {
      const document = defaultDocument();
      document.budget_settings.asset_snapshots = dates.map((date) => createSnapshot(document, date));
      const { unmount } = render(<NetWorthScreen document={document} onSave={vi.fn()} onExport={vi.fn()} />);
      try {
        for (const chart of ["Assets over time", "Net worth changes by snapshot"]) {
          const axes = within(screen.getByRole("application", { name: chart }));
          for (const tick of ticks) expect(axes.getByText(tick)).toBeTruthy();
        }
      } finally {
        unmount();
      }
    } finally {
      bounds.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});
