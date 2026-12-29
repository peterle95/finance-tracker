// @vitest-environment node

import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cloneDocument } from "../shared/finance";
import { travelMode } from "../shared/travel-mode";
import * as fileUtils from "./file-utils";

vi.mock("electron", () => ({ dialog: {} }));
vi.mock("node:fs/promises", { spy: true });

import { DataStore } from "./data-store";

async function json(path: string): Promise<any> {
  return JSON.parse(await readFile(path, "utf8"));
}

describe.sequential("DataStore", () => {
  let directory: string;
  let previousDataDirectory: string | undefined;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "finance-store-"));
    previousDataDirectory = process.env.FINANCE_DATA_DIR;
    process.env.FINANCE_DATA_DIR = directory;
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (previousDataDirectory === undefined) delete process.env.FINANCE_DATA_DIR;
    else process.env.FINANCE_DATA_DIR = previousDataDirectory;
    await rm(directory, { recursive: true, force: true });
  });

  function store() {
    return new DataStore(join(directory, "config", "settings.json"), null);
  }

  it("migrates legacy data, adds transaction IDs, and leaves the legacy file untouched", async () => {
    const legacy = {
      expenses: [
        { date: "2026-08-01", amount: 12, category: "Food", description: "Lunch", receipt: "kept" },
        { date: "2026-08-02", amount: 8, category: "Travel", description: "Bus" }
      ],
      incomes: [],
      categories: { Expense: ["Food"], Income: ["Salary"] },
      budget_settings: { monthly_income: 1000, custom_setting: "kept" },
      custom_root: { kept: true }
    };
    const legacyText = JSON.stringify(legacy);
    await writeFile(join(directory, "finance_data.json"), legacyText, "utf8");

    const result = await store().load();

    expect(result.connection.message).toBeUndefined();
    expect(result.document?.expenses[0]).toMatchObject({ category: "Food", receipt: "kept" });
    expect(result.document?.expenses[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.document?.budget_settings.custom_setting).toBe("kept");
    expect(result.document?.custom_root).toEqual({ kept: true });
    expect(await readFile(join(directory, "finance_data.json"), "utf8")).toBe(legacyText);
    expect(await json(join(directory, "categories.json"))).toEqual({
      Expense: [{ name: "Food", file_key: "food" }, { name: "Travel", file_key: "travel" }],
      Income: [{ name: "Salary", file_key: "salary" }]
    });
    expect(await json(join(directory, "transactions_expense_travel.json"))).toEqual([
      expect.objectContaining({ category: "Travel", description: "Bus" })
    ]);
    expect((await json(join(directory, "preferences.json")))._extra).toEqual({
      legacy_budget_settings: { custom_setting: "kept" },
      legacy_root: { custom_root: { kept: true } }
    });
  });

  it("reads temporary aliases and unwraps owner extras", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    await dataStore.load();
    await writeFile(join(directory, "budget.json"), JSON.stringify({
      monthly_income: 10, owner_budget: "kept", _extra: { hidden_budget: true }
    }), "utf8");
    await writeFile(join(directory, "net_worth.json"), JSON.stringify({
      bank_account_balance: 20, owner_net_worth: "kept", _extra: { hidden_net_worth: true }
    }), "utf8");
    await writeFile(join(directory, "preferences.json"), JSON.stringify({
      _extra: {
        budget_settings: { alias_setting: "kept" },
        document: { alias_root: "kept" }
      }
    }), "utf8");

    const result = await dataStore.load();

    expect(result.document?.budget_settings).toMatchObject({
      owner_budget: "kept", hidden_budget: true,
      owner_net_worth: "kept", hidden_net_worth: true,
      alias_setting: "kept"
    });
    expect(result.document?.budget_settings).not.toHaveProperty("_extra");
    expect(result.document?.alias_root).toBe("kept");
  });

  it("creates and loads missing registered transaction files", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    await dataStore.load();
    const path = join(directory, "transactions_expense_food.json");
    await rm(path);

    const result = await dataStore.load();

    expect(result.document?.expenses).toEqual([]);
    expect(await json(path)).toEqual([]);
  });

  it("does not initialize over split files when the category registry is missing", async () => {
    const path = join(directory, "net_worth.json");
    const original = '{"wallet_balance":321}';
    await writeFile(path, original, "utf8");

    const result = await store().load();

    expect(result.document).toBeNull();
    expect(result.connection.message).toContain("categories.json is missing");
    expect(await readFile(path, "utf8")).toBe(original);
  });

  it("redirects a remembered repository root to its shared dataset", async () => {
    const shared = join(directory, "shared");
    await mkdir(shared);
    process.env.FINANCE_DATA_DIR = shared;
    await new DataStore(join(directory, "first-config.json"), null).load();
    process.env.FINANCE_DATA_DIR = directory;

    const result = await new DataStore(join(directory, "second-config.json"), null).load();

    expect(result.connection.path).toBe(shared);
    await expect(readFile(join(directory, "categories.json"), "utf8")).rejects.toThrow();
  });

  it("rejects unsafe file keys and malformed transaction rows", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    await dataStore.load();
    const categories = await json(join(directory, "categories.json"));
    categories.Expense[0].file_key = "../../escape";
    await writeFile(join(directory, "categories.json"), JSON.stringify(categories), "utf8");
    expect((await dataStore.load()).connection.message).toContain("invalid name or file_key");

    categories.Expense[0].file_key = "food";
    await writeFile(join(directory, "categories.json"), JSON.stringify(categories), "utf8");
    await writeFile(join(directory, "transactions_expense_food.json"), '["junk"]', "utf8");
    expect((await dataStore.load()).connection.message).toContain("must contain transaction objects");
  });

  it("changes only requested feature fields and preserves latest unrelated data", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] },
      budget_settings: { daily_savings_goal: 1, bank_account_balance: 10 }
    }), "utf8");
    const dataStore = store();
    const loaded = await dataStore.load();
    const previous = loaded.document!;
    const next = cloneDocument(previous);
    next.budget_settings.daily_savings_goal = 5;
    const netWorthPath = join(directory, "net_worth.json");
    const netWorth = await json(netWorthPath);
    await writeFile(netWorthPath, JSON.stringify({ ...netWorth, bank_account_balance: 999, external: "kept" }), "utf8");
    const budgetPath = join(directory, "budget.json");
    const budget = await json(budgetPath);
    await writeFile(budgetPath, JSON.stringify({ ...budget, external: "kept" }), "utf8");

    await writeFile(join(directory, "budget.sync-conflict-save.json"), "{}", "utf8");
    const result = await dataStore.saveDocument(previous, next);

    expect(await json(netWorthPath)).toMatchObject({ bank_account_balance: 999, external: "kept" });
    expect(await json(budgetPath)).toMatchObject({ daily_savings_goal: 5, external: "kept" });
    expect(result.document?.budget_settings).toMatchObject({ bank_account_balance: 999, external: "kept" });
    expect(result.warnings).toContain("Ignored conflict file: budget.sync-conflict-save.json");
  });

  it("creates collision-safe files, retains keys on rename, and enforces category deletion", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [{ id: "tx-1", date: "2026-08-01", amount: 3, category: "Food", description: "Snack", extra: true }],
      incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    const loaded = await dataStore.load();
    const original = loaded.document!;
    const add = cloneDocument(original);
    add.categories.Expense.push("Fóód");
    const added = (await dataStore.saveDocument(original, add)).document!;
    const newKey = (await json(join(directory, "categories.json"))).Expense.find((record: { name: string }) => record.name === "Fóód").file_key;
    expect(newKey).toMatch(/^food-[a-f0-9]{32}$/);
    const addedFile = join(directory, `transactions_expense_${newKey}.json`);
    expect(await json(addedFile)).toEqual([]);

    const remove = cloneDocument(added);
    remove.categories.Expense = ["Food"];
    const removed = (await dataStore.saveDocument(added, remove)).document!;
    await expect(readFile(addedFile, "utf8")).rejects.toThrow();

    const rename = cloneDocument(removed);
    rename.categories.Expense = ["Dining"];
    rename.expenses[0].category = "Dining";
    const renamed = (await dataStore.saveDocument(removed, rename)).document!;
    expect((await json(join(directory, "categories.json"))).Expense).toEqual([{ name: "Dining", file_key: "food" }]);
    expect(await json(join(directory, "transactions_expense_food.json"))).toEqual([
      expect.objectContaining({ id: "tx-1", category: "Dining", extra: true })
    ]);

    const deleted = cloneDocument(renamed);
    deleted.categories.Expense = [];
    await expect(dataStore.saveDocument(renamed, deleted)).rejects.toThrow("Cannot delete category \"Dining\" because it has transactions.");
  });

  it("ignores conflict files and warns about conflicts and orphan transaction files", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [], incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    await dataStore.load();
    await writeFile(join(directory, "budget.sync-conflict-20260810.json"), "{}", "utf8");
    await writeFile(join(directory, "transactions_expense_orphan.json"), "[]", "utf8");

    const result = await dataStore.load();

    expect(result.warnings).toEqual(expect.arrayContaining([
      "Ignored conflict file: budget.sync-conflict-20260810.json",
      "Orphan transaction file: transactions_expense_orphan.json"
    ]));
    expect(result.conflicts).toEqual([{ fileName: "budget.sync-conflict-20260810.json", originalFileName: "budget.json" }]);
    expect(await readFile(join(directory, "transactions_expense_orphan.json"), "utf8")).toBe("[]");
  });

  it("moves a transaction using only its source and destination files", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [{ id: "move", date: "2026-08-01", amount: 3, category: "Food", description: "Snack", extra: "kept" }],
      incomes: [], categories: { Expense: ["Food", "Travel"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    const loaded = await dataStore.load();
    const previous = loaded.document!;
    const next = cloneDocument(previous);
    next.expenses[0].category = "Travel";
    const foodPath = join(directory, "transactions_expense_food.json");
    const food = await json(foodPath);
    food.push({ id: "external", date: "2026-08-02", amount: 4, category: "Food", description: "External" });
    await writeFile(foodPath, JSON.stringify(food), "utf8");
    const categoriesBefore = await readFile(join(directory, "categories.json"), "utf8");

    await dataStore.saveDocument(previous, next);

    expect(await json(foodPath)).toEqual([expect.objectContaining({ id: "external" })]);
    expect(await json(join(directory, "transactions_expense_travel.json"))).toEqual([
      expect.objectContaining({ id: "move", category: "Travel", extra: "kept" })
    ]);
    expect(await readFile(join(directory, "categories.json"), "utf8")).toBe(categoriesBefore);
  });

  it("does not treat a moved delete-plus-add as a populated category rename", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [{ id: "food", date: "2026-08-01", amount: 3, category: "Food", description: "Snack" }],
      incomes: [], categories: { Expense: ["Food", "Travel"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    const loaded = await dataStore.load();
    const next = cloneDocument(loaded.document!);
    next.categories.Expense = ["Travel", "Cafe"];

    await expect(dataStore.saveDocument(loaded.document!, next)).rejects.toThrow("Cannot delete category");
    expect(await json(join(directory, "transactions_expense_food.json"))).toHaveLength(1);
  });

  it("does not overwrite malformed rows introduced after load", async () => {
    await writeFile(join(directory, "finance_data.json"), JSON.stringify({
      expenses: [{ id: "food", date: "2026-08-01", amount: 3, category: "Food", description: "Snack" }],
      incomes: [], categories: { Expense: ["Food"], Income: ["Salary"] }, budget_settings: {}
    }), "utf8");
    const dataStore = store();
    const loaded = await dataStore.load();
    const next = cloneDocument(loaded.document!);
    next.expenses[0].amount = 4;
    const path = join(directory, "transactions_expense_food.json");
    await writeFile(path, '[{"id":"food","date":"2026-08-01","amount":3,"category":"Food","description":"Snack"},"junk"]', "utf8");

    await expect(dataStore.saveDocument(loaded.document!, next)).rejects.toThrow("must contain transaction objects");
    expect(await json(path)).toHaveLength(2);
  });

  it("verifies grouped legacy transactions, including raw extensions, before publishing the registry", async () => {
    const expenses = [
      { id: "food-1", date: "2026-08-01", amount: 1, category: "Food", description: "" },
      { id: "other", date: "2026-08-02", amount: 2, category: "Other", description: "", scope: "legacy-extension" },
      { id: "food-2", date: "2026-08-03", amount: 3, category: "FOOD", description: "" }
    ];
    const legacy = JSON.stringify({ expenses, categories: { Expense: ["Food", "Other"], Income: ["Salary"] } });
    const source = join(directory, "finance_data.json");
    const registry = join(directory, "categories.json");
    await writeFile(source, legacy, "utf8");
    const atomicWrite = fileUtils.writeJsonAtomically;
    const spy = vi.spyOn(fileUtils, "writeJsonAtomically").mockImplementation(async (path, value) =>
      atomicWrite(path, path.endsWith("transactions_expense_other.json") ? [] : value));
    const dataStore = store();

    expect((await dataStore.load()).connection.message).toContain("Migration verification failed");
    expect(spy.mock.calls.some(([path]) => path === registry)).toBe(false);
    await expect(readFile(registry, "utf8")).rejects.toThrow("ENOENT");
    expect(await readFile(source, "utf8")).toBe(legacy);

    spy.mockRestore();
    const result = await dataStore.load();
    expect(result.connection.isConnected).toBe(true);
    expect(result.document?.expenses.map((row) => [row.id, row.category, row.scope]))
      .toEqual([["food-1", "Food", undefined], ["food-2", "Food", undefined], ["other", "Other", undefined]]);
    expect(await json(join(directory, "transactions_expense_other.json"))).toEqual([expenses[1]]);
  });

  it("adds same-name Travel owners without rewriting Home or discarding a synced sibling", async () => {
    const dataStore = store();
    const home = (await dataStore.load()).document!;
    const registry = join(directory, "categories.json");
    const homeFood = join(directory, "transactions_expense_food.json");
    await writeFile(homeFood, "[ ]\n", "utf8");
    const latest = await json(registry);
    latest.Expense.push({ name: "Bus", file_key: "travel-bus-sync", scope: "travel", extension: true });
    latest.extension = "keep";
    await writeFile(join(directory, "transactions_expense_travel-bus-sync.json"), "[]", "utf8");
    await writeFile(registry, JSON.stringify(latest), "utf8");

    const next = cloneDocument(home);
    next.travel_categories = { Expense: ["Food"], Income: ["Salary"] };
    const saved = (await dataStore.saveDocument(home, next)).document!;

    expect(saved.travel_categories).toEqual({ Expense: ["Food", "Bus"], Income: ["Salary"] });
    expect((await json(registry)).extension).toBe("keep");
    expect((await json(registry)).Expense).toEqual(expect.arrayContaining([
      latest.Expense[0], latest.Expense.at(-1), { name: "Food", scope: "travel", file_key: expect.stringMatching(/^travel-food-[a-f0-9]{32}$/) }
    ]));
    expect(await readFile(homeFood, "utf8")).toBe("[ ]\n");
    const duplicate = cloneDocument(saved);
    duplicate.travel_categories!.Expense.push("fOoD");
    await expect(dataStore.saveDocument(saved, duplicate)).rejects.toThrow("unique");
  });

  it("keeps registry identity on scoped renames, updates only Home limits and blocks populated deletion", async () => {
    const dataStore = store();
    await dataStore.load();
    const registry = join(directory, "categories.json");
    const budget = join(directory, "budget.json");
    const categories = await json(registry);
    const travel = { name: "Food", file_key: "travel-food-sync", scope: "travel", extension: ["keep"] };
    categories.Expense.push(travel);
    await writeFile(registry, JSON.stringify(categories), "utf8");
    const travelFile = join(directory, "transactions_expense_travel-food-sync.json");
    const travelRow = { id: "travel", date: "2026-09-01", amount: 1.234, category: "Outdated", description: "", scope: "opaque", extension: true };
    await writeFile(travelFile, JSON.stringify([travelRow]), "utf8");
    const rawBudget = JSON.stringify({ category_budgets: { Expense: { Food: 25, Other: 40 } }, custom: "keep" });
    await writeFile(budget, rawBudget, "utf8");
    const previous = (await dataStore.load()).document!;
    expect(previous.expenses[0]).toMatchObject({ category: "Food", scope: "travel" });
    const syncedTravelRow = { ...travelRow, extension: { updated: true } };
    await writeFile(travelFile, JSON.stringify([syncedTravelRow]), "utf8");

    const renamed = cloneDocument(previous);
    renamed.travel_categories!.Expense[0] = "Dining";
    renamed.expenses[0].category = "Dining";
    const next = (await dataStore.saveDocument(previous, renamed)).document!;
    expect(await readFile(budget, "utf8")).toBe(rawBudget);
    expect((await json(registry)).Expense.at(-1)).toEqual({ ...travel, name: "Dining" });
    expect(await json(travelFile)).toEqual([{ ...syncedTravelRow, category: "Dining" }]);
    const deleteTravel = cloneDocument(next);
    deleteTravel.travel_categories!.Expense = [];
    await expect(dataStore.saveDocument(next, deleteTravel)).rejects.toThrow("Cannot delete category");

    const homeRename = cloneDocument(next);
    homeRename.categories.Expense[0] = "Groceries";
    await dataStore.saveDocument(next, homeRename);
    expect(await json(budget)).toEqual({ category_budgets: { Expense: { Groceries: 25, Other: 40 } }, custom: "keep" });
    expect(await json(travelFile)).toEqual([{ ...syncedTravelRow, category: "Dining" }]);
  });

  async function addTravelFood(dataStore: DataStore) {
    const home = (await dataStore.load()).document!;
    const draft = cloneDocument(home);
    draft.travel_categories = { Expense: ["Food"], Income: [] };
    await dataStore.saveDocument(home, draft);
    const registry = await json(join(directory, "categories.json"));
    const owner = registry.Expense.find((category: { scope?: string }) => category.scope === "travel");
    return join(directory, `transactions_expense_${owner.file_key}.json`);
  }

  it("corrects a same-name cross-scope owner using the latest raw transaction without changing mode", async () => {
    const dataStore = store();
    const travelFile = await addTravelFood(dataStore);
    const homeFile = join(directory, "transactions_expense_food.json");
    const preferences = join(directory, "preferences.json");
    const original = { id: "meal", amount: 12.345, date: "2026-09-01", behavior_date: "2026-08-15", category: "Food", description: "Lunch" };
    await writeFile(homeFile, JSON.stringify([original]), "utf8");
    const previous = (await dataStore.load()).document!;
    const synced = { ...original, behavior_date: "2026-08-16", description: "Team lunch", extra: ["latest"], scope: "unrelated" };
    await writeFile(homeFile, JSON.stringify([synced]), "utf8");
    const preferencesBefore = await readFile(preferences, "utf8");
    const corrected = cloneDocument(previous);
    corrected.expenses[0] = { ...corrected.expenses[0], scope: "travel", date: "2000-01-01", amount: 99 };

    const atomicWrite = fileUtils.writeJsonAtomically;
    const write = vi.spyOn(fileUtils, "writeJsonAtomically").mockRejectedValueOnce(new Error("Disk full"));
    await expect(dataStore.saveDocument(previous, corrected)).rejects.toThrow("Disk full");
    expect(await json(homeFile)).toEqual([synced]);
    expect(await json(travelFile)).toEqual([]);
    write.mockImplementation(atomicWrite);
    const saved = (await dataStore.saveDocument(previous, corrected)).document!;
    expect(write.mock.calls.map(([path]) => path)).toEqual([travelFile, travelFile, homeFile]);
    expect(await json(homeFile)).toEqual([]);
    expect(await json(travelFile)).toEqual([synced]);
    expect(saved.expenses).toEqual([expect.objectContaining({ id: "meal", scope: "travel", category: "Food", behavior_date: "2026-08-16" })]);
    expect(await readFile(preferences, "utf8")).toBe(preferencesBefore);

    const restored = cloneDocument(saved);
    delete restored.expenses[0].scope;
    const home = (await dataStore.saveDocument(saved, restored)).document!;
    expect(await json(homeFile)).toEqual([synced]);
    expect(await json(travelFile)).toEqual([]);
    const deleted = cloneDocument(home);
    deleted.travel_categories!.Expense = [];
    expect((await dataStore.saveDocument(home, deleted)).document?.travel_categories).toBeUndefined();
    await expect(readFile(travelFile, "utf8")).rejects.toThrow("ENOENT");
    expect(await json(homeFile)).toEqual([synced]);
  });

  it("moves an unambiguous ID-less row once without adding redundant wire scope", async () => {
    const dataStore = store();
    const travelFile = await addTravelFood(dataStore);
    const homeFile = join(directory, "transactions_expense_food.json");
    const legacy = { amount: 4, date: "2026-09-01", category: "Food", description: "" };
    await writeFile(homeFile, JSON.stringify([legacy]), "utf8");
    const previous = (await dataStore.load()).document!;
    const next = cloneDocument(previous);
    next.expenses[0].scope = "travel";

    await writeFile(homeFile, JSON.stringify([legacy, legacy]), "utf8");
    await expect(dataStore.saveDocument(previous, next)).rejects.toThrow("moved, removed, or duplicated");
    expect(await json(travelFile)).toEqual([]);
    await writeFile(homeFile, JSON.stringify([legacy]), "utf8");
    await dataStore.saveDocument(previous, next);
    expect(await json(travelFile)).toEqual([{ ...legacy, id: previous.expenses[0].id }]);
    expect(await json(homeFile)).toEqual([]);
  });

  it.each(["source sibling", "changed source", "failed source write", "changed destination"])(
    "keeps both owners safe when a move encounters a %s after writing the destination", async (event) => {
      const dataStore = store();
      const travelFile = await addTravelFood(dataStore);
      const homeFile = join(directory, "transactions_expense_food.json");
      const meal = { id: "move", amount: 5, date: "2026-09-01", category: "Food", description: "" };
      const sibling = { ...meal, id: "synced", description: "Synced sibling", extra: true };
      const destinationSibling = { ...sibling, id: "synced-destination" };
      await writeFile(homeFile, JSON.stringify([meal]), "utf8");
      const original = (await dataStore.load()).document!;
      const corrected = cloneDocument(original);
      corrected.expenses[0].scope = "travel";
      const atomicWrite = fileUtils.writeJsonAtomically;
      const changedMeal = { ...meal, description: "Synced correction" };
      let destinationWritten = false;
      const spy = vi.spyOn(fileUtils, "writeJsonAtomically").mockImplementation(async (path, value, beforeReplace) => {
        if (path === homeFile && event === "failed source write") throw new Error("Source write failed");
        await atomicWrite(path, value, beforeReplace);
        if (path !== travelFile || destinationWritten) return;
        destinationWritten = true;
        if (event === "source sibling") await writeFile(homeFile, JSON.stringify([meal, sibling]), "utf8");
        if (event === "changed source") await writeFile(homeFile, JSON.stringify([changedMeal]), "utf8");
        await writeFile(travelFile, JSON.stringify([event === "changed destination" ? changedMeal : meal, destinationSibling]), "utf8");
      });

      if (event === "source sibling") {
        const result = await dataStore.saveDocument(original, corrected);
        expect(result.document?.expenses.filter((row) => row.id === meal.id)).toHaveLength(1);
        expect(await json(homeFile)).toEqual([sibling]);
        expect(await json(travelFile)).toEqual([meal, destinationSibling]);
      } else {
        const expected = event === "changed source" ? "source transaction changed"
          : event === "failed source write" ? "Source write failed" : "could not be rolled back safely";
        await expect(dataStore.saveDocument(original, corrected)).rejects.toThrow(expected);
        expect(await json(homeFile)).toEqual([event === "changed source" ? changedMeal : meal]);
        expect(await json(travelFile)).toEqual(event === "changed destination" ? [changedMeal, destinationSibling] : [destinationSibling]);
      }

      spy.mockRestore();
      const reloaded = (await dataStore.load()).document!;
      const next = cloneDocument(reloaded);
      next.expenses.push({ ...meal, id: "other", category: "Other" });
      await dataStore.saveDocument(reloaded, next);
      expect(await json(join(directory, "transactions_expense_other.json"))).toEqual([{ ...meal, id: "other", category: "Other" }]);
    }
  );

  it.each(["before source replacement", "after source replacement", "during rollback", "during recovery"])(
    "preserves transaction data if sync changes a move %s", async (timing) => {
      const dataStore = store();
      const travelFile = await addTravelFood(dataStore);
      const homeFile = join(directory, "transactions_expense_food.json");
      const meal = { id: "move", amount: 5.321, date: "2026-09-01", behavior_date: "2026-08-03", category: "Food", description: "", raw: [true] };
      const sibling = { ...meal, id: "synced", description: "Synced sibling" };
      const changed = { ...meal, description: "Independently changed" };
      await writeFile(homeFile, JSON.stringify([meal]), "utf8");
      const original = (await dataStore.load()).document!;
      const corrected = cloneDocument(original);
      corrected.expenses[0].scope = "travel";
      const atomicWrite = fileUtils.writeJsonAtomically;
      const actual = await vi.importActual<typeof fs>("node:fs/promises");
      let destinationWritten = false;
      let sourceFailed = false;
      let injected = false;
      vi.spyOn(fs, "readFile").mockImplementation((async (...args: Parameters<typeof actual.readFile>) => {
        if (args[0] === homeFile && !injected && ((destinationWritten && timing === "before source replacement")
          || (sourceFailed && timing === "during rollback"))) {
          injected = true;
          await writeFile(travelFile, JSON.stringify(timing === "during rollback" ? [changed, sibling] : [sibling]), "utf8");
        }
        return actual.readFile(...args);
      }) as typeof actual.readFile);
      vi.spyOn(fileUtils, "writeJsonAtomically").mockImplementation(async (path, value, beforeReplace) => {
        if (path === homeFile && timing === "during rollback") {
          sourceFailed = true;
          throw new Error("Source write failed");
        }
        await atomicWrite(path, value, beforeReplace);
        if (path === travelFile) destinationWritten = true;
        if (path === homeFile && !injected && (timing === "after source replacement" || timing === "during recovery")) {
          injected = true;
          await writeFile(travelFile, JSON.stringify([sibling]), "utf8");
          await writeFile(homeFile, JSON.stringify(timing === "during recovery" ? [changed, sibling] : [sibling]), "utf8");
        }
      });

      const needsReview = timing === "during rollback" || timing === "during recovery";
      await expect(dataStore.saveDocument(original, corrected)).rejects.toThrow(needsReview ? "could not be rolled back safely" : "destination transaction changed");
      expect(injected).toBe(true);
      expect(await json(homeFile)).toEqual(timing === "after source replacement" ? [sibling, meal]
        : timing === "during recovery" ? [changed, sibling] : [meal]);
      expect(await json(travelFile)).toEqual(timing === "during rollback" ? [changed, sibling] : [sibling]);
      if (timing === "during recovery") {
        const recovery = (await fs.readdir(directory)).find((name) => name.startsWith("finance-recovery-"))!;
        expect(await json(join(directory, recovery))).toEqual([meal]);
        expect((await dataStore.load()).warnings).toContain(`Transaction recovery file needs review: ${recovery}`);
      }
    }
  );

  it.each(["after the registry write", "at the final file removal"])(
    "restores a category and keeps synced transactions appended %s", async (timing) => {
      const dataStore = store();
      const foodFile = await addTravelFood(dataStore);
      const original = (await dataStore.load()).document!;
      const requested = cloneDocument(original);
      requested.travel_categories!.Expense = [];
      const registryPath = join(directory, "categories.json");
      const originalOwner = (await json(registryPath)).Expense.find((record: { scope?: string }) => record.scope === "travel");
      const syncedOwner = { name: "Bus", file_key: "travel-bus-sync", scope: "travel", extension: "keep" };
      const meal = { id: "arrived", amount: 5, date: "2026-09-01", category: "Food", description: "Synced", extra: true };
      const atomicWrite = fileUtils.writeJsonAtomically;
      const actual = await vi.importActual<typeof fs>("node:fs/promises");
      let injected = false;
      const sync = async () => {
        injected = true;
        await writeFile(foodFile, JSON.stringify([meal]), "utf8");
        const latest = await json(registryPath);
        latest.Expense.push(syncedOwner);
        await writeFile(registryPath, JSON.stringify({ ...latest, extension: true }), "utf8");
        await writeFile(join(directory, "transactions_expense_travel-bus-sync.json"), "[]", "utf8");
      };
      vi.spyOn(fileUtils, "writeJsonAtomically").mockImplementation(async (path, value, beforeReplace) => {
        await atomicWrite(path, value, beforeReplace);
        if (path === registryPath && !injected && timing === "after the registry write") await sync();
      });
      vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
        if (from === foodFile && !injected && timing === "at the final file removal") await sync();
        await actual.rename(from, to);
      });

      await expect(dataStore.saveDocument(original, requested)).rejects.toThrow("Cannot delete category");
      expect(injected).toBe(true);
      expect(await json(registryPath)).toMatchObject({ Expense: expect.arrayContaining([originalOwner, syncedOwner]), extension: true });
      expect(await json(foodFile)).toEqual([meal]);
      expect((await dataStore.load()).document?.expenses).toEqual([expect.objectContaining({ id: "arrived", scope: "travel", extra: true })]);
    }
  );

  it.each(["delete", "rename", "add transaction", "correct scope"])(
    "rejects a stale %s after a reload replaces a same-name Travel owner", async (action) => {
      const dataStore = store();
      const travelFile = await addTravelFood(dataStore);
      const homeFile = join(directory, "transactions_expense_food.json");
      const home = { id: "meal", amount: 5, date: "2026-09-01", category: "Food", description: "" };
      await writeFile(homeFile, JSON.stringify([home]), "utf8");
      const original = cloneDocument((await dataStore.load()).document!);
      const requested = cloneDocument(original);
      if (action === "delete") requested.travel_categories!.Expense = [];
      if (action === "rename") requested.travel_categories!.Expense = ["Dining"];
      if (action === "add transaction") requested.expenses.push({ ...home, id: "new", scope: "travel" });
      if (action === "correct scope") requested.expenses[0].scope = "travel";

      const path = join(directory, "categories.json");
      const registry = await json(path);
      registry.Expense.find((record: { scope?: string }) => record.scope === "travel").file_key = "travel-food-reborn";
      const replacement = join(directory, "transactions_expense_travel-food-reborn.json");
      await rm(travelFile);
      await writeFile(path, JSON.stringify(registry), "utf8");
      await writeFile(replacement, "[]\n", "utf8");
      expect((await dataStore.load()).document?.travel_categories?.Expense).toEqual(["Food"]);

      await expect(dataStore.saveDocument(original, requested)).rejects.toThrow('Category "Food" changed.');
      expect(await json(path)).toEqual(registry);
      expect(await readFile(replacement, "utf8")).toBe("[]\n");
      expect(await json(homeFile)).toEqual([home]);
    }
  );

  it("merges a queued Home limit edit without restoring a renamed limit or overwriting synced limits", async () => {
    const dataStore = store();
    await dataStore.load();
    const path = join(directory, "budget.json");
    await writeFile(path, JSON.stringify({ category_budgets: { Expense: { Food: 25, Transportation: 10, Other: 40 } } }), "utf8");
    const original = (await dataStore.load()).document!;
    const rename = cloneDocument(original);
    rename.categories.Expense[0] = "Groceries";
    const change = cloneDocument(original);
    change.budget_settings.category_budgets!.Expense!.Other = 35;
    await writeFile(path, JSON.stringify({
      category_budgets: { Expense: { Food: 20, Transportation: 15, Other: 40 }, extension: true }
    }), "utf8");

    await Promise.all([dataStore.saveDocument(original, rename), dataStore.saveDocument(original, change)]);
    const saved = { category_budgets: { Expense: { Groceries: 20, Transportation: 15, Other: 35 }, extension: true } };
    expect(await json(path)).toEqual(saved);

    change.budget_settings.category_budgets!.Expense!.Food = 50;
    await expect(dataStore.saveDocument(original, change)).rejects.toThrow('Category "Food" changed.');
    expect(await json(path)).toEqual(saved);
  });

  it("refuses a stale or duplicated transaction without writing either owner", async () => {
    const dataStore = store();
    const travelFile = await addTravelFood(dataStore);
    const homeFile = join(directory, "transactions_expense_food.json");
    const row = { id: "duplicate", amount: 4, date: "2026-09-01", category: "Food", description: "" };
    await writeFile(homeFile, JSON.stringify([row]), "utf8");
    const previous = (await dataStore.load()).document!;
    const corrected = cloneDocument(previous);
    corrected.expenses[0].scope = "travel";

    await writeFile(travelFile, JSON.stringify([row]), "utf8");
    await expect(dataStore.saveDocument(previous, corrected)).rejects.toThrow("moved, removed, or duplicated");
    expect(await json(homeFile)).toEqual([row]);
    expect(await json(travelFile)).toEqual([row]);
    await writeFile(homeFile, "[]", "utf8");
    await expect(dataStore.saveDocument(previous, corrected)).rejects.toThrow("moved, removed, or duplicated");
    expect(await json(homeFile)).toEqual([]);
    expect(await json(travelFile)).toEqual([row]);

    await writeFile(homeFile, JSON.stringify([row]), "utf8");
    const registry = join(directory, "categories.json");
    const changed = await json(registry);
    changed.Expense.find((record: { scope?: string }) => record.scope === "travel").file_key = "travel-food-replacement";
    await writeFile(registry, JSON.stringify(changed), "utf8");
    const replacement = join(directory, "transactions_expense_travel-food-replacement.json");
    await writeFile(replacement, "[]", "utf8");
    await expect(dataStore.saveDocument(previous, corrected)).rejects.toThrow('Category "Food" changed.');
    expect(await json(homeFile)).toEqual([row]);
    expect(await json(replacement)).toEqual([]);
  });

  it("keeps recording mode separate from defaults and merges only changed preference keys", async () => {
    const dataStore = store();
    const initial = (await dataStore.load()).document!;
    const path = join(directory, "preferences.json");
    const root = { unrelated: true, travel_mode: { future: { keep: true } } };
    await writeFile(path, JSON.stringify(root), "utf8");
    const changed = cloneDocument(initial);
    changed.budget_settings.travel_mode = { default_recording_mode: "travel", default_reporting_scope: "home" };
    const saved = (await dataStore.saveDocument(initial, changed)).document!;
    expect(travelMode(saved.budget_settings)).toEqual({ recording: "home", defaultRecording: "travel", defaultReporting: "home" });
    expect(await json(path)).toEqual({ ...root, travel_mode: { ...root.travel_mode, recording_mode: "home", default_recording_mode: "travel", default_reporting_scope: "home" } });
    const selected = cloneDocument(saved);
    selected.budget_settings.travel_mode!.recording_mode = "travel";
    const latest = await json(path);
    latest.travel_mode.default_reporting_scope = "travel";
    latest.travel_mode.future.sync = true;
    await writeFile(path, JSON.stringify(latest), "utf8");
    await dataStore.saveDocument(saved, selected);
    expect(await json(path)).toEqual({ ...latest, travel_mode: { ...latest.travel_mode, recording_mode: "travel" } });
  });

  it("validates scoped name and file key uniqueness when resolving registry conflicts", async () => {
    const dataStore = store();
    await dataStore.load();
    const path = join(directory, "categories.json");
    const original = await readFile(path, "utf8");
    const file = "categories.sync-conflict-scoped.json";
    const registry = JSON.parse(original);
    for (const candidate of [
      { name: "FOOD", file_key: "new", scope: "home" },
      { name: "Food", file_key: "food", scope: "travel" },
      { name: "Food", file_key: "new", scope: "Travel" }
    ]) {
      await writeFile(join(directory, file), JSON.stringify({ ...registry, Expense: [...registry.Expense, candidate] }), "utf8");
      await expect(dataStore.resolveConflict(await dataStore.readConflict(file), { source: "conflict" })).rejects.toThrow(/unique|invalid scope/);
      expect(await readFile(path, "utf8")).toBe(original);
    }
    const valid = { name: "FOOD", file_key: "travel-food-conflict", scope: "travel" };
    await writeFile(join(directory, file), JSON.stringify({ ...registry, Expense: [...registry.Expense, valid] }), "utf8");
    const result = await dataStore.resolveConflict(await dataStore.readConflict(file), { source: "conflict" });
    expect(result.document?.travel_categories?.Expense).toEqual(["FOOD"]);
    expect(await json(join(directory, "transactions_expense_travel-food-conflict.json"))).toEqual([]);
  });

  it("keeps the current bytes and removes only the reviewed conflict copy", async () => {
    const dataStore = store();
    await dataStore.load();
    const originalText = "[ ]\n";
    const fileName = "loans.sync-conflict-20261007-181259-IHHEE5V.json";
    const otherName = "loans.sync-conflict-20261008-181259-OTHER.json";
    await writeFile(join(directory, "loans.json"), originalText, "utf8");
    await writeFile(join(directory, fileName), "[]", "utf8");
    await writeFile(join(directory, otherName), "[]", "utf8");
    const netWorthText = await readFile(join(directory, "net_worth.json"), "utf8");

    const preview = await dataStore.readConflict(fileName);
    expect(preview.differences).toEqual([]);
    const result = await dataStore.resolveConflict(preview, { source: "current" });

    expect(await readFile(join(directory, "loans.json"), "utf8")).toBe(originalText);
    await expect(readFile(join(directory, fileName))).rejects.toThrow();
    expect(await readFile(join(directory, otherName), "utf8")).toBe("[]");
    expect(await readFile(join(directory, "net_worth.json"), "utf8")).toBe(netWorthText);
    expect(result.conflicts).toEqual([{ fileName: otherName, originalFileName: "loans.json" }]);
    expect(result.warnings).not.toContain(`Ignored conflict file: ${fileName}`);
  });

  it.each(["loans.json", "transactions_expense_food.json"])("merges %s by stable IDs with explicit additions, deletions, and changed records", async (owner) => {
    const dataStore = store();
    await dataStore.load();
    const first = { id: "first", date: "2026-10-01", amount: 10, description: "Tickets", custom: "kept",
      ...(owner === "loans.json" ? { borrower: "Alex" } : { category: "Food", behavior_date: "2026-09-12" }) };
    const retained = { ...first, id: "retained", amount: 20 };
    const removed = { ...first, id: "removed", amount: 5 };
    const added = { ...first, id: "added", amount: -7 };
    const updated = { ...first, amount: 40 };
    const fileName = owner.replace(".json", ".sync-conflict-20261007-181259-IHHEE5V.json");
    await writeFile(join(directory, owner), JSON.stringify([first, retained, removed]), "utf8");
    await writeFile(join(directory, fileName), JSON.stringify([added, updated]), "utf8");
    const preview = await dataStore.readConflict(fileName);

    expect(preview.canMerge).toBe(true);
    expect(preview.differences.map((item) => item.key)).toEqual(["first", "retained", "removed", "added"]);
    await expect(dataStore.resolveConflict(preview, { source: "merge", choices: { first: "conflict" } })).rejects.toThrow("every difference");
    expect(await json(join(directory, owner))).toEqual([first, retained, removed]);
    const result = await dataStore.resolveConflict(preview, { source: "merge", choices: {
      first: "conflict", retained: "current", removed: "conflict", added: "conflict"
    } });

    expect(await json(join(directory, owner))).toEqual([updated, retained, added]);
    expect(result.connection.isConnected).toBe(true);
    expect(result.conflicts).toEqual([]);
    await expect(readFile(join(directory, fileName))).rejects.toThrow();
  });

  it("merges object settings while preserving selected extensions and ignoring JSON key order", async () => {
    const dataStore = store();
    await dataStore.load();
    const current = { daily_savings_goal: 5, monthly_income: 100, _extra: { first: 1, second: 2 }, custom: "keep" };
    const fileName = "budget.sync-conflict-20261007-181259-IHHEE5V.json";
    await writeFile(join(directory, "budget.json"), JSON.stringify(current), "utf8");
    await writeFile(join(directory, fileName), JSON.stringify({ monthly_income: 200, daily_savings_goal: 8, _extra: { second: 2, first: 1 } }), "utf8");
    const preview = await dataStore.readConflict(fileName);

    expect(preview.differences.map((item) => item.key)).toEqual(["daily_savings_goal", "monthly_income", "custom"]);
    await dataStore.resolveConflict(preview, { source: "merge", choices: {
      daily_savings_goal: "conflict", monthly_income: "current", custom: "current"
    } });

    expect(await json(join(directory, "budget.json"))).toEqual({ ...current, daily_savings_goal: 8 });
  });

  it("requires an explicit merge choice for record IDs that shadow prototype properties", async () => {
    const dataStore = store();
    await dataStore.load();
    const loan = { id: "constructor", borrower: "Alex", amount: 10, date: "2026-10-01" };
    const fileName = "loans.sync-conflict-20261007-181259-IHHEE5V.json";
    await writeFile(join(directory, "loans.json"), JSON.stringify([loan]), "utf8");
    await writeFile(join(directory, fileName), JSON.stringify([{ ...loan, amount: 20 }]), "utf8");
    const preview = await dataStore.readConflict(fileName);

    expect(preview.differences.map((item) => item.key)).toEqual(["constructor"]);
    await expect(dataStore.resolveConflict(preview, { source: "merge", choices: {} })).rejects.toThrow("every difference");
    await dataStore.resolveConflict(preview, { source: "merge", choices: { ["constructor"]: "conflict" as const } });
    expect(await json(join(directory, "loans.json"))).toEqual([{ ...loan, amount: 20 }]);
  });

  it("matches goals by name and offers whole-file choices for arrays without stable IDs", async () => {
    const dataStore = store();
    await dataStore.load();
    const goal = { name: "Emergency", target_amount: 1000, allocated_amount: 50, extension: true };
    const goalName = "savings_goals.sync-conflict-goals.json";
    await writeFile(join(directory, "savings_goals.json"), JSON.stringify([goal]), "utf8");
    await writeFile(join(directory, goalName), JSON.stringify([{ ...goal, allocated_amount: 100 }]), "utf8");
    const preview = await dataStore.readConflict(goalName);
    expect(preview.differences[0].key).toBe("Emergency");
    await dataStore.resolveConflict(preview, { source: "merge", choices: { Emergency: "conflict" } });
    expect(await json(join(directory, "savings_goals.json"))).toEqual([{ ...goal, allocated_amount: 100 }]);

    const loan = { borrower: "Alex", amount: 1, date: "2026-10-01" };
    const fileName = "loans.sync-conflict-legacy.json";
    await writeFile(join(directory, "loans.json"), JSON.stringify([loan]), "utf8");
    await writeFile(join(directory, fileName), JSON.stringify([{ ...loan, amount: 2 }]), "utf8");
    const legacyPreview = await dataStore.readConflict(fileName);
    expect(legacyPreview.canMerge).toBe(false);
    await dataStore.resolveConflict(legacyPreview, { source: "conflict" });
    expect(await json(join(directory, "loans.json"))).toEqual([{ ...loan, amount: 2 }]);
  });

  it.each(["loans.json", "loans.sync-conflict-stale.json"])("refuses a stale preview when %s changes", async (changedFile) => {
    const dataStore = store();
    await dataStore.load();
    const fileName = "loans.sync-conflict-stale.json";
    await writeFile(join(directory, fileName), "[]", "utf8");
    const preview = await dataStore.readConflict(fileName);
    await writeFile(join(directory, changedFile), "[ ]\n", "utf8");
    const currentText = await readFile(join(directory, "loans.json"), "utf8");
    const conflictText = await readFile(join(directory, fileName), "utf8");

    await expect(dataStore.resolveConflict(preview, { source: "conflict" })).rejects.toThrow("changed");
    expect(await readFile(join(directory, "loans.json"), "utf8")).toBe(currentText);
    expect(await readFile(join(directory, fileName), "utf8")).toBe(conflictText);
  });

  it("rejects path traversal, non-files, and previews from another directory", async () => {
    const dataStore = store();
    await dataStore.load();
    await expect(dataStore.readConflict("../loans.sync-conflict-outside.json")).rejects.toThrow("supported");
    await expect(dataStore.readConflict("..\\loans.sync-conflict-outside.json")).rejects.toThrow("supported");
    await expect(dataStore.readConflict("settings.sync-conflict-unrelated.json")).rejects.toThrow("supported");
    await mkdir(join(directory, "loans.sync-conflict-directory.json"));
    await expect(dataStore.readConflict("loans.sync-conflict-directory.json")).rejects.toThrow("regular file");
    const fileName = "loans.sync-conflict-path.json";
    await writeFile(join(directory, fileName), "[]", "utf8");
    const preview = await dataStore.readConflict(fileName);
    await expect(dataStore.resolveConflict({ ...preview, directory: join(directory, "other") }, { source: "current" })).rejects.toThrow("directory");
    expect(await readFile(join(directory, fileName), "utf8")).toBe("[]");
  });

  it.each(["{", "{}", '[{"id":"bad","borrower":"Alex","amount":"invalid","date":"2026-10-01"}]'])("retains both files when the chosen copy is invalid: %s", async (invalidText) => {
    const dataStore = store();
    await dataStore.load();
    const currentText = await readFile(join(directory, "loans.json"), "utf8");
    const fileName = "loans.sync-conflict-invalid.json";
    await writeFile(join(directory, fileName), invalidText, "utf8");
    const preview = await dataStore.readConflict(fileName);

    await expect(dataStore.resolveConflict(preview, { source: "conflict" })).rejects.toThrow();
    expect(await readFile(join(directory, "loans.json"), "utf8")).toBe(currentText);
    expect(await readFile(join(directory, fileName), "utf8")).toBe(invalidText);
    await dataStore.resolveConflict(preview, { source: "current" });
    await expect(readFile(join(directory, fileName))).rejects.toThrow();
  });

  it("exposes conflicts when loading fails and restores a missing current file", async () => {
    const dataStore = store();
    await dataStore.load();
    const fileName = "loans.sync-conflict-recovery.json";
    const loan = { id: "recovered", borrower: "Alex", amount: -10, date: "2026-10-01", custom: "kept" };
    await writeFile(join(directory, fileName), JSON.stringify([loan]), "utf8");
    await rm(join(directory, "loans.json"));
    const failedLoad = await dataStore.load();
    expect(failedLoad.document).toBeNull();
    expect(failedLoad.conflicts).toEqual([{ fileName, originalFileName: "loans.json" }]);
    const preview = await dataStore.readConflict(fileName);
    expect(preview.currentError).toContain("missing");
    await expect(dataStore.resolveConflict(preview, { source: "current" })).rejects.toThrow("missing");
    const result = await dataStore.resolveConflict(preview, { source: "conflict" });
    expect(result.document?.budget_settings.loans).toEqual([expect.objectContaining(loan)]);
    expect(await json(join(directory, "loans.json"))).toEqual([loan]);
  });

  it("keeps the conflict copy if writing fails or it changes during the write", async () => {
    const dataStore = store();
    await dataStore.load();
    const fileName = "loans.sync-conflict-write.json";
    const loan = { id: "new", borrower: "Alex", amount: 10, date: "2026-10-01" };
    const conflictText = JSON.stringify([loan]);
    await writeFile(join(directory, fileName), conflictText, "utf8");
    const preview = await dataStore.readConflict(fileName);
    const atomicWrite = fileUtils.writeJsonAtomically;
    const spy = vi.spyOn(fileUtils, "writeJsonAtomically").mockRejectedValueOnce(new Error("Disk full"));
    await expect(dataStore.resolveConflict(preview, { source: "conflict" })).rejects.toThrow("Disk full");
    expect(await json(join(directory, "loans.json"))).toEqual([]);
    expect(await readFile(join(directory, fileName), "utf8")).toBe(conflictText);

    spy.mockImplementationOnce(async (path, value) => {
      await atomicWrite(path, value);
      await writeFile(join(directory, fileName), "[]", "utf8");
    });
    await expect(dataStore.resolveConflict(preview, { source: "conflict" })).rejects.toThrow("changed");
    expect(await json(join(directory, "loans.json"))).toEqual([loan]);
    expect(await readFile(join(directory, fileName), "utf8")).toBe("[]");
  });

  it("does not replace the category registry with a version that hides populated transaction files", async () => {
    const dataStore = store();
    await dataStore.load();
    const categoriesText = await readFile(join(directory, "categories.json"), "utf8");
    await writeFile(join(directory, "transactions_expense_food.json"), JSON.stringify([
      { id: "kept", date: "2026-10-01", amount: 10, category: "Food", description: "Lunch" }
    ]), "utf8");
    const fileName = "categories.sync-conflict-deleted.json";
    await writeFile(join(directory, fileName), JSON.stringify({ Expense: [], Income: [] }), "utf8");
    const preview = await dataStore.readConflict(fileName);
    await expect(dataStore.resolveConflict(preview, { source: "conflict" })).rejects.toThrow("hide transactions");
    expect(await readFile(join(directory, "categories.json"), "utf8")).toBe(categoriesText);
    expect(await readFile(join(directory, fileName), "utf8")).toContain("Expense");
  });
});
