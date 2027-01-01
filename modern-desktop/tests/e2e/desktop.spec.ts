import { _electron as electron, expect, test } from "@playwright/test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("saves an expense and corrects it across Home and Travel owners", async () => {
  const directory = await mkdtemp(join(tmpdir(), "finance-modern-e2e-"));
  const dataPath = join(directory, "finance_data.json");
  const userDataPath = join(directory, "user-data");
  await writeFile(dataPath, JSON.stringify({
    expenses: [],
    incomes: [],
    budget_settings: {
      bank_account_balance: 1000,
      money_lent_balance: -34.149999999,
      loans: [{
        id: "signed-loan",
        borrower: "Friend",
        amount: -34.149999999,
        description: "Amount owed",
        date: "2026-07-10"
      }]
    },
    categories: {
      Expense: ["Food", "Other"],
      Income: ["Salary", "Other"]
    }
  }), "utf8");

  const app = await electron.launch({
    args: [join(process.cwd(), "out", "main", "index.js")],
    env: {
      ...process.env,
      FINANCE_DATA_DIR: directory,
      FINANCE_TRACKER_USER_DATA: userDataPath
    }
  });

  try {
    const window = await app.firstWindow();
    await expect(window.getByRole("heading", { name: "Your money, clearly" })).toBeVisible();
    const editor = window.getByRole("dialog", { name: "Expense transaction", exact: true });
    await window.getByRole("button", { name: "Add expense" }).click();
    await editor.getByLabel("Amount").fill("12.50");
    await editor.getByLabel("Description").fill("E2E lunch");
    await editor.getByLabel("Category").selectOption("Food");
    await editor.getByRole("button", { name: "Add transaction" }).click();
    await expect.poll(async () => {
      const categories = JSON.parse(await readFile(join(directory, "categories.json"), "utf8")) as {
        Expense: Array<{ name: string; file_key: string }>;
      };
      const key = categories.Expense.find((category) => category.name === "Food")?.file_key;
      const saved = JSON.parse(await readFile(join(directory, `transactions_expense_${key}.json`), "utf8")) as unknown[];
      return saved.length;
    }).toBe(1);
    await window.getByRole("button", { name: "Net worth" }).click();
    await expect(window.getByText("Money owed").first()).toBeVisible();
    await expect(window.locator(".recharts-sector").first()).toBeVisible();
    await window.getByRole("button", { name: "Categories" }).click();
    await expect(window.getByRole("heading", { name: "Categories" })).toBeVisible();
    await window.getByRole("button", { name: "Recording mode: Home" }).click();
    await window.getByLabel("Category name").fill("Food");
    await window.getByRole("button", { name: "Add category" }).click();
    await window.getByRole("button", { name: "Recording mode: Travel" }).click();
    await expect(window.getByRole("button", { name: "Recording mode: Home" })).toBeEnabled();

    const homeFile = join(directory, "transactions_expense_food.json");
    const before = JSON.parse(await readFile(homeFile, "utf8"));
    const registry = JSON.parse(await readFile(join(directory, "categories.json"), "utf8")) as {
      Expense: Array<{ name: string; scope?: string; file_key: string }>;
    };
    const travelKey = registry.Expense.find((category) => category.name === "Food" && category.scope === "travel")?.file_key;
    expect(travelKey).toMatch(/^travel-food-/);
    await window.getByRole("button", { name: "Transactions" }).click();
    await window.getByRole("button", { name: "Clear filters" }).click();
    await window.getByRole("row").filter({ hasText: "E2E lunch" }).getByRole("button", { name: "Edit transaction" }).click();
    await editor.getByLabel("Transaction scope").selectOption("travel");
    await expect(editor.getByLabel("Category")).toHaveValue("");
    await editor.getByLabel("Category").selectOption("Food");
    const status = window.getByRole("status");
    await editor.getByRole("button", { name: "Save changes" }).click();
    await expect(editor).not.toBeVisible();
    await expect(window.getByText("Saving…", { exact: true })).toHaveCount(0);
    await expect(status).toContainText("Saved to the shared finance file.");
    await expect(window.getByRole("row").filter({ hasText: "E2E lunch" })).toContainText("Food (Travel)");
    await expect.poll(async () => JSON.parse(await readFile(homeFile, "utf8"))).toEqual([]);
    expect(JSON.parse(await readFile(join(directory, `transactions_expense_${travelKey}.json`), "utf8"))).toEqual(before);
    expect(JSON.parse(await readFile(join(directory, "preferences.json"), "utf8")).travel_mode.recording_mode).toBe("home");
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("reviews and resolves a Syncthing loan conflict through the desktop bridge", async () => {
  const directory = await mkdtemp(join(tmpdir(), "finance-conflict-e2e-"));
  const fileName = "loans.sync-conflict-20261007-181259-IHHEE5V.json";
  const current = { id: "loan-1", borrower: "Alex", amount: 40, description: "Tickets", notes: "", date: "2026-10-01", custom: "kept" };
  const retained = { ...current, id: "loan-2", borrower: "Taylor", amount: -5 };
  const updated = { ...current, amount: 55 };
  const added = { ...current, id: "loan-3", borrower: "Sam", amount: 10 };
  const conflictText = JSON.stringify([added, updated]);
  await writeFile(join(directory, "finance_data.json"), JSON.stringify({
    expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] },
    budget_settings: { loans: [current, retained] }
  }), "utf8");
  await writeFile(join(directory, fileName), conflictText, "utf8");
  const app = await electron.launch({
    args: [join(process.cwd(), "out", "main", "index.js")],
    env: { ...process.env, FINANCE_DATA_DIR: directory, FINANCE_TRACKER_USER_DATA: join(directory, "user-data") }
  });
  try {
    const window = await app.firstWindow();
    await window.getByRole("button", { name: "Resolve sync conflicts" }).click();
    const resolver = window.getByRole("dialog", { name: "Resolve sync conflict" });
    await expect(resolver.getByText(join(directory, "loans.json"), { exact: true })).toBeVisible();
    await expect(resolver.getByText(join(directory, fileName), { exact: true })).toBeVisible();
    await resolver.getByRole("button", { name: "Keep current file" }).click();
    await resolver.getByRole("button", { name: "Cancel" }).click();
    expect(JSON.parse(await readFile(join(directory, "loans.json"), "utf8"))).toEqual([current, retained]);
    expect(await readFile(join(directory, fileName), "utf8")).toBe(conflictText);

    await window.getByRole("button", { name: "Resolve sync conflicts" }).click();
    await resolver.getByRole("button", { name: "Use conflict copy" }).click();
    expect(await readFile(join(directory, fileName), "utf8")).toBe(conflictText);
    await resolver.getByRole("button", { name: "Confirm resolution" }).click();
    await expect(resolver).not.toBeVisible();
    await expect(window.getByRole("status")).toContainText("Sync conflict resolved.");
    expect(JSON.parse(await readFile(join(directory, "loans.json"), "utf8"))).toEqual([added, updated]);
    await expect(readFile(join(directory, fileName))).rejects.toThrow();
    await expect(window.getByRole("button", { name: "Resolve sync conflicts" })).toHaveCount(0);
  } finally {
    await app.close();
    await rm(directory, { recursive: true, force: true });
  }
});
