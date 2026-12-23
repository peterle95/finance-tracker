import { randomUUID } from "node:crypto";
import { access, link, lstat, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { BrowserWindow, OpenDialogOptions, SaveDialogOptions } from "electron";
import { dialog } from "electron";
import { defaultDocument, normalizeDocument } from "../shared/finance";
import { parseBankCsvText } from "../shared/reconciliation";
import { categoriesFor, CATEGORY_SCOPES, scopeOf, travelMode } from "../shared/travel-mode";
import type {
  BudgetSettings,
  CategoryScope,
  ConflictPreview,
  ConflictResolution,
  CsvImportResult,
  DataConflict,
  DataLoadResult,
  FinanceDocument,
  FinanceTransaction,
  TransactionType
} from "../shared/types";
import { writeJsonAtomically } from "./file-utils";
import { compareConflict, conflictOriginalName, resolveConflictValue } from "./conflict-resolution";

interface LocalConfig {
  dataDirectory?: string;
  dataFile?: string;
}

interface CategoryRecord {
  name: string;
  file_key: string;
  scope?: CategoryScope;
  [key: string]: unknown;
}

interface CategoriesFile {
  Expense: CategoryRecord[];
  Income: CategoryRecord[];
  [key: string]: unknown;
}

type TransactionRow = Record<string, unknown>;

interface TransactionMove {
  source: string;
  destination: string;
  original: TransactionRow;
  copy: TransactionRow;
}

interface RemovedCategory {
  file: string;
  type: TransactionType;
  record: CategoryRecord;
}

const BUDGET_KEYS = ["monthly_income", "fixed_costs", "daily_savings_goal", "category_budgets"] as const;
const NET_WORTH_KEYS = [
  "bank_account_balance",
  "cash_balance",
  "wallet_balance",
  "savings_balance",
  "investment_balance",
  "money_lent_balance",
  "asset_snapshots"
] as const;
const PREFERENCE_KEYS = ["ai_settings", "default_behaviors", "default_ranges", "defaultNetWorthPeriod", "defaultNetWorthBreakdownPeriod", "travel_mode"] as const;
const TYPES = ["Expense", "Income"] as const;
const STALE_TRANSACTION = "A transaction was moved, removed, or duplicated. Reload the data before saving.";

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function equal(left: unknown, right: unknown): boolean {
  if (left === undefined || right === undefined) return left === right;
  return isDeepStrictEqual(JSON.parse(JSON.stringify(left)), JSON.parse(JSON.stringify(right)));
}

function matchingRows(rows: TransactionRow[], original: TransactionRow): TransactionRow[] {
  return typeof original.id === "string" && original.id.trim()
    ? rows.filter((row) => row.id === original.id)
    : rows.filter((row) => equal(row, original));
}

function recoveryName(file: string): string {
  return `finance-recovery-${file.slice(0, -5)}-${randomUUID()}.json`;
}

function decodeCsv(buffer: Buffer): string {
  const utf8 = buffer.toString("utf8");
  return utf8.includes("\uFFFD") ? buffer.toString("latin1") : utf8;
}

function slug(name: string, used: Set<string>): string {
  const base = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "category";
  let key = base;
  let suffix = 2;
  while (used.has(key)) {
    key = base + "-" + suffix;
    suffix += 1;
  }
  used.add(key);
  return key;
}

function transactionFile(type: TransactionType, key: string): string {
  return `transactions_${type.toLowerCase()}_${key}.json`;
}

function transactions(document: FinanceDocument, type: TransactionType): FinanceTransaction[] {
  return type === "Expense" ? document.expenses : document.incomes;
}

function onlyCategoryRenames(
  before: FinanceTransaction[],
  after: FinanceTransaction[],
  previous: FinanceDocument,
  requested: FinanceDocument,
  type: TransactionType
): boolean {
  if (before.length !== after.length) return false;
  return equal(before.map((item) => {
    const oldNames = categoriesFor(previous, scopeOf(item), type);
    const newNames = categoriesFor(requested, scopeOf(item), type);
    return { ...item, category: newNames.includes(item.category)
      ? item.category : newNames[oldNames.indexOf(item.category)] ?? item.category };
  }), after);
}

function withTransactionIds(items: FinanceTransaction[]): FinanceTransaction[] {
  return items.map((item) => item.id ? item : { ...item, id: randomUUID() });
}

function categoryRecords(document: FinanceDocument): CategoriesFile {
  return {
    Expense: makeRecords(document.categories.Expense),
    Income: makeRecords(document.categories.Income)
  };
}

function makeRecords(names: string[]): CategoryRecord[] {
  const used = new Set<string>();
  return names.map((name) => ({ name, file_key: slug(name, used) }));
}

function validNames(names: string[]): boolean {
  return names.every((name) => typeof name === "string" && name.trim())
    && new Set(names.map((name) => name.toLowerCase())).size === names.length;
}

function transactionInOwner(row: Record<string, unknown>, category: CategoryRecord) {
  const { scope: _scope, ...fields } = row;
  return { ...fields, category: category.name, ...(category.scope === "travel" ? { scope: "travel" } : {}) };
}

function extras(settings: BudgetSettings): Record<string, unknown> {
  const owned = new Set<string>([...BUDGET_KEYS, ...NET_WORTH_KEYS, ...PREFERENCE_KEYS, "loans", "savings_goals"]);
  return Object.fromEntries(Object.entries(settings).filter(([key]) => !owned.has(key)));
}

export class DataStore {
  private selectedPath: string | null = null;
  private temporaryIds = new Map<string, { file: string; row: Record<string, unknown> }>();
  private saveQueue: Promise<void> = Promise.resolve();

  public constructor(
    private readonly configPath: string,
    private readonly developmentDefault: string | null
  ) {}

  public async load(): Promise<DataLoadResult> {
    const dataPath = await this.resolveDataPath();
    if (!dataPath) {
      return {
        document: null,
        connection: {
          path: null,
          isConnected: false,
          message: "Choose your shared finance data directory to begin."
        }
      };
    }

    try {
      if (!await exists(join(dataPath, "categories.json"))) {
        const legacyPath = join(dataPath, "finance_data.json");
        if (await exists(legacyPath)) {
          await this.migrate(dataPath, legacyPath);
        } else {
          if ((await readdir(dataPath)).some((name) => name.endsWith(".json"))) {
            throw new Error("categories.json is missing from a non-empty finance data directory.");
          }
          await this.writeNewDirectory(dataPath, defaultDocument());
        }
      }
      const result = await this.readDirectory(dataPath);
      return {
        ...result,
        connection: { path: dataPath, isConnected: true }
      };
    } catch (error) {
      return {
        document: null,
        conflicts: await this.findConflicts(dataPath).catch(() => []),
        connection: {
          path: dataPath,
          isConnected: false,
          message: error instanceof Error ? error.message : "The finance data directory could not be read."
        }
      };
    }
  }

  public async chooseDataFile(parent?: BrowserWindow): Promise<DataLoadResult> {
    const result = await this.showDirectoryDialog("Connect finance data directory", parent);
    if (!result.canceled && result.filePaths[0]) {
      await this.setSelectedPath(result.filePaths[0]);
    }
    return this.load();
  }

  public async createDataFile(parent?: BrowserWindow): Promise<DataLoadResult> {
    const result = await this.showDirectoryDialog("Create finance data directory", parent);
    if (!result.canceled && result.filePaths[0]) {
      await this.setSelectedPath(result.filePaths[0]);
    }
    return this.load();
  }

  public async saveDocument(previous: FinanceDocument, requested: FinanceDocument): Promise<DataLoadResult> {
    const operation = this.saveQueue.then(() => this.saveDocumentNow(previous, requested));
    this.saveQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  public async readConflict(fileName: string): Promise<ConflictPreview> {
    const originalFileName = typeof fileName === "string" ? conflictOriginalName(fileName) : null;
    if (!originalFileName) throw new Error("Choose a supported Syncthing conflict file.");
    const dataPath = await this.resolveDataPath();
    if (!dataPath) throw new Error("Choose a finance data directory before resolving conflicts.");
    const currentText = await this.readConflictText(join(dataPath, originalFileName), true);
    const conflictText = (await this.readConflictText(join(dataPath, fileName)))!;
    const comparison = compareConflict(originalFileName, currentText, conflictText);
    return {
      directory: dataPath, fileName, originalFileName, currentText, conflictText,
      currentError: comparison.current.error, conflictError: comparison.conflict.error,
      canMerge: comparison.canMerge, differences: comparison.differences
    };
  }

  public async resolveConflict(preview: ConflictPreview, resolution: ConflictResolution): Promise<DataLoadResult> {
    const operation = this.saveQueue.then(() => this.resolveConflictNow(preview, resolution));
    this.saveQueue = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private async readConflictText(filePath: string, optional = false): Promise<string | null> {
    try {
      if (!(await lstat(filePath)).isFile()) throw new Error(`${basename(filePath)} is not a regular file.`);
      return await readFile(filePath, "utf8");
    } catch (error) {
      if (optional && (error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  private async checkConflictPreview(preview: ConflictPreview): Promise<ConflictPreview> {
    if (!isRecord(preview) || typeof preview.fileName !== "string") throw new Error("Reload the conflict preview before resolving it.");
    const latest = await this.readConflict(preview.fileName);
    if (latest.directory !== preview.directory || latest.originalFileName !== preview.originalFileName
      || latest.currentText !== preview.currentText || latest.conflictText !== preview.conflictText) {
      throw new Error("The data directory or a conflict version changed. Refresh the preview and review it again.");
    }
    return latest;
  }

  private async resolveConflictNow(preview: ConflictPreview, resolution: ConflictResolution): Promise<DataLoadResult> {
    const latest = await this.checkConflictPreview(preview);
    if (!isRecord(resolution)) throw new Error("Choose a valid conflict resolution.");
    const comparison = compareConflict(latest.originalFileName, latest.currentText, latest.conflictText);
    const value = resolveConflictValue(comparison, resolution);
    await this.validateConflictValue(latest.directory, latest.originalFileName, value, resolution.source !== "current");
    await this.checkConflictPreview(preview);
    let expectedText = latest.currentText;
    if (resolution.source !== "current") {
      await writeJsonAtomically(join(latest.directory, latest.originalFileName), value);
      expectedText = JSON.stringify(value, null, 2) + "\n";
    }
    const result = await this.readDirectory(latest.directory);
    await this.checkConflictPreview({ ...latest, currentText: expectedText });
    await rm(join(latest.directory, latest.fileName));
    return {
      document: result.document,
      warnings: result.warnings.filter((warning) => warning !== `Ignored conflict file: ${latest.fileName}`),
      conflicts: await this.findConflicts(latest.directory),
      connection: { path: latest.directory, isConnected: true }
    };
  }

  private async validateConflictValue(dataPath: string, fileName: string, value: unknown, replacing: boolean): Promise<void> {
    const arrayFile = fileName === "loans.json" || fileName === "savings_goals.json" || fileName.startsWith("transactions_");
    if (arrayFile) {
      if (!Array.isArray(value) || !value.every(isRecord)) throw new Error(`${fileName} must contain an array of objects.`);
      const identity = fileName === "savings_goals.json" ? "name" : "id";
      const ids = value.map((item) => item[identity]).filter((id) => id !== undefined);
      if (ids.some((id) => typeof id !== "string" || !id.trim()) || new Set(ids).size !== ids.length) {
        throw new Error(`${fileName} has invalid or duplicate ${identity} values.`);
      }
      for (const item of value) {
        if (fileName === "savings_goals.json") {
          if (typeof item.name !== "string" || !item.name.trim() || typeof item.target_amount !== "number"
            || !Number.isFinite(item.target_amount)
            || (item.allocated_amount !== undefined && (typeof item.allocated_amount !== "number" || !Number.isFinite(item.allocated_amount)))) {
            throw new Error(`${fileName} contains an invalid savings goal.`);
          }
        } else if (typeof item.amount !== "number" || !Number.isFinite(item.amount)
          || typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)
          || (fileName === "loans.json" && typeof item.borrower !== "string")) {
          throw new Error(`${fileName} entries require a valid amount and date${fileName === "loans.json" ? " and borrower" : ""}.`);
        }
      }
      return;
    }
    if (!isRecord(value)) throw new Error(`${fileName} must contain a JSON object.`);
    if (fileName === "categories.json") {
      const categories = this.parseCategories(value);
      const registered = new Set(((["Expense", "Income"] as const).flatMap((type) =>
        categories[type].map((category) => transactionFile(type, category.file_key)))));
      for (const name of replacing ? await readdir(dataPath) : []) {
        if (/^transactions_(expense|income)_[a-z0-9]+(?:-[a-z0-9]+)*\.json$/.test(name)
          && !registered.has(name) && (await this.readArray(join(dataPath, name))).length) {
          throw new Error(`This category version would hide transactions in ${name}. Keep or restore its category first.`);
        }
      }
    }
    const numberKeys = fileName === "net_worth.json" ? NET_WORTH_KEYS.filter((key) => key !== "asset_snapshots")
      : fileName === "budget.json" ? ["daily_savings_goal"] : [];
    if (numberKeys.some((key) => value[key] !== undefined && (typeof value[key] !== "number" || !Number.isFinite(value[key])))) {
      throw new Error(`${fileName} balance and savings values must be numbers.`);
    }
    const arrayKeys = fileName === "budget.json" ? ["fixed_costs"] : fileName === "net_worth.json" ? ["asset_snapshots"] : [];
    if (arrayKeys.some((key) => value[key] !== undefined && (!Array.isArray(value[key]) || !value[key].every(isRecord)))
      || (fileName === "budget.json" && value.monthly_income !== undefined && typeof value.monthly_income !== "number"
        && (!Array.isArray(value.monthly_income) || !value.monthly_income.every(isRecord)))) {
      throw new Error(`${fileName} contains an invalid record array.`);
    }
    if (fileName === "budget.json") {
      if ((typeof value.monthly_income === "number" && !Number.isFinite(value.monthly_income))
        || [value.fixed_costs, value.monthly_income].some((items) => Array.isArray(items)
          && items.some((item) => typeof item.amount !== "number" || !Number.isFinite(item.amount)))) {
        throw new Error("budget.json income and cost amounts must be numbers.");
      }
      const categoryBudgets = value.category_budgets;
      if (categoryBudgets !== undefined && (!isRecord(categoryBudgets)
        || ["Expense", "Income"].some((type) => categoryBudgets[type] !== undefined
          && (!isRecord(categoryBudgets[type]) || Object.values(categoryBudgets[type]).some((amount) => typeof amount !== "number" || !Number.isFinite(amount)))))) {
        throw new Error("budget.json category budgets must contain percentage maps.");
      }
    }
    if (fileName === "net_worth.json" && Array.isArray(value.asset_snapshots)
      && value.asset_snapshots.some((item) => typeof item.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date)
        || ["bank_balance", "wallet_balance", "savings_balance", "investment_balance", "money_lent_balance", "net_worth"]
          .some((key) => item[key] !== undefined && (typeof item[key] !== "number" || !Number.isFinite(item[key]))))) {
      throw new Error("net_worth.json contains an invalid asset snapshot.");
    }
  }

  private async saveDocumentNow(previous: FinanceDocument, requested: FinanceDocument): Promise<DataLoadResult> {
    const dataPath = await this.resolveDataPath();
    if (!dataPath || dataPath !== previous.category_snapshot?.directory) {
      throw new Error("Reload the finance data directory before saving.");
    }

    const categoryTypes = TYPES.filter((type) => CATEGORY_SCOPES.some((scope) =>
      !equal(categoriesFor(previous, scope, type), categoriesFor(requested, scope, type))));
    for (const type of categoryTypes) {
      if (!equal(transactions(previous, type), transactions(requested, type))
          && !onlyCategoryRenames(transactions(previous, type), transactions(requested, type), previous, requested, type)) {
        throw new Error(`Save ${type.toLowerCase()} category and transaction changes separately.`);
      }
    }
    if (categoryTypes.length) {
      await this.saveCategoryChanges(dataPath, categoryTypes, previous, requested);
    }

    await this.saveTransactions(dataPath, previous, requested, new Set(categoryTypes));
    await this.saveBudgetChanges(dataPath, previous, requested);
    await this.saveObjectChanges(dataPath, "net_worth.json", previous.budget_settings, requested.budget_settings, NET_WORTH_KEYS);
    await this.saveObjectChanges(dataPath, "preferences.json", previous.budget_settings, requested.budget_settings, PREFERENCE_KEYS);
    await this.saveArrayChange(dataPath, "loans.json", previous.budget_settings.loans, requested.budget_settings.loans);
    await this.saveArrayChange(dataPath, "savings_goals.json", previous.budget_settings.savings_goals, requested.budget_settings.savings_goals);

    const result = await this.readDirectory(dataPath);
    return { ...result, connection: { path: dataPath, isConnected: true } };
  }

  public async chooseBankCsv(parent?: BrowserWindow): Promise<CsvImportResult | null> {
    const options: OpenDialogOptions = {
      title: "Import bank CSV",
      properties: ["openFile"],
      filters: [{ name: "CSV files", extensions: ["csv", "txt"] }]
    };
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options);
    if (result.canceled || !result.filePaths[0]) {
      return null;
    }
    return parseBankCsvText(decodeCsv(await readFile(result.filePaths[0])));
  }

  public async exportText(defaultName: string, text: string, parent?: BrowserWindow): Promise<string | null> {
    const options: SaveDialogOptions = {
      title: "Export report",
      defaultPath: defaultName,
      filters: [{ name: "Text file", extensions: ["txt"] }]
    };
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) {
      return null;
    }
    await writeFile(result.filePath, text, "utf8");
    return result.filePath;
  }

  private async showDirectoryDialog(title: string, parent?: BrowserWindow) {
    const options: OpenDialogOptions = { title, properties: ["openDirectory", "createDirectory"] };
    return parent ? dialog.showOpenDialog(parent, options) : dialog.showOpenDialog(options);
  }

  private async migrate(dataPath: string, legacyPath: string): Promise<void> {
    const raw = await this.readJson(legacyPath);
    if (!isRecord(raw)) {
      throw new Error("The legacy finance_data.json must contain a JSON object.");
    }
    const document = normalizeDocument(raw);
    for (const [field, rows] of [["expenses", document.expenses], ["incomes", document.incomes]] as const) {
      if (raw[field] !== undefined && (!Array.isArray(raw[field]) || raw[field].length !== rows.length)) {
        throw new Error(`The legacy ${field} contains invalid transactions; finance_data.json was left untouched.`);
      }
    }
    document.expenses = withTransactionIds(document.expenses);
    document.incomes = withTransactionIds(document.incomes);
    for (const type of TYPES) {
      const names = new Map<string, string>();
      for (const row of transactions(document, type)) if (!row.category.trim()) row.category = "Other";
      for (const name of [...document.categories[type], ...transactions(document, type).map((item) => item.category)]) {
        if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
      }
      document.categories[type] = [...names.values()];
      for (const row of transactions(document, type)) row.category = names.get(row.category.toLowerCase())!;
    }
    await this.writeNewDirectory(dataPath, document, true);
  }

  private async writeNewDirectory(dataPath: string, document: FinanceDocument, verify = false): Promise<void> {
    const categories = categoryRecords(document);
    const settings = document.budget_settings;
    for (const type of TYPES) {
      for (const category of categories[type]) {
        await writeJsonAtomically(join(dataPath, transactionFile(type, category.file_key)),
          withTransactionIds(transactions(document, type).filter((item) => item.category === category.name)));
      }
    }
    await writeJsonAtomically(join(dataPath, "budget.json"), Object.fromEntries(BUDGET_KEYS.map((key) => [key, settings[key]])));
    await writeJsonAtomically(join(dataPath, "net_worth.json"), Object.fromEntries(NET_WORTH_KEYS.map((key) => [key, settings[key]])));
    await writeJsonAtomically(join(dataPath, "loans.json"), settings.loans ?? []);
    await writeJsonAtomically(join(dataPath, "savings_goals.json"), settings.savings_goals ?? []);
    await writeJsonAtomically(join(dataPath, "preferences.json"), {
      ...Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, settings[key]])),
      _extra: {
        legacy_budget_settings: extras(settings),
        legacy_root: Object.fromEntries(Object.entries(document).filter(([key]) => !["expenses", "incomes", "budget_settings", "categories"].includes(key)))
      }
    });
    if (verify) {
      const reconstructed = await this.readDocument(dataPath, categories, false);
      const expected = normalizeDocument({
        ...document,
        expenses: document.expenses.map(({ scope: _scope, ...row }) => row),
        incomes: document.incomes.map(({ scope: _scope, ...row }) => row)
      }, true);
      delete expected.travel_categories;
      const byId = (left: FinanceTransaction, right: FinanceTransaction) => (left.id ?? "").localeCompare(right.id ?? "");
      for (const type of TYPES) {
        for (const category of categories[type]) {
          const path = join(dataPath, transactionFile(type, category.file_key));
          if (!equal(await this.readArray(path), transactions(document, type).filter((row) => row.category === category.name))) {
            throw new Error("Migration verification failed; finance_data.json was left untouched.");
          }
        }
        transactions(expected, type).sort(byId);
        transactions(reconstructed, type).sort(byId);
      }
      if (!equal(reconstructed, expected)) throw new Error("Migration verification failed; finance_data.json was left untouched.");
    }
    await writeJsonAtomically(join(dataPath, "categories.json"), categories);
  }

  private async readDirectory(dataPath: string): Promise<{ document: FinanceDocument; warnings: string[]; conflicts: DataConflict[] }> {
    const categories = this.parseCategories(await this.readObject(join(dataPath, "categories.json")));
    const document = await this.readDocument(dataPath, categories);
    const owners = (type: TransactionType) => categories[type].map(({ name, file_key, scope }) => ({ name, file_key, scope: scope ?? "home" }));
    document.category_snapshot = {
      directory: dataPath,
      owners: { Expense: owners("Expense"), Income: owners("Income") }
    };
    return { document, warnings: await this.findWarnings(dataPath, categories), conflicts: await this.findConflicts(dataPath) };
  }

  private async readDocument(dataPath: string, categories: CategoriesFile, repairMissing = true): Promise<FinanceDocument> {
    const [budget, netWorth, loans, goals, preferences] = await Promise.all([
      this.readObject(join(dataPath, "budget.json")),
      this.readObject(join(dataPath, "net_worth.json")),
      this.readArray(join(dataPath, "loans.json")),
      this.readArray(join(dataPath, "savings_goals.json")),
      this.readObject(join(dataPath, "preferences.json"))
    ]);
    const extra = isRecord(preferences._extra) ? preferences._extra : {};
    const budgetExtra = {
      ...(isRecord(extra.budget_settings) ? extra.budget_settings : {}),
      ...(isRecord(extra.legacy_budget_settings) ? extra.legacy_budget_settings : {})
    };
    const documentExtra = {
      ...(isRecord(extra.document) ? extra.document : {}),
      ...(isRecord(extra.legacy_root) ? extra.legacy_root : {})
    };
    const { _extra: budgetExtraRaw, ...budgetFields } = budget;
    const { _extra: netWorthExtraRaw, ...netWorthFields } = netWorth;
    const names = (scope: CategoryScope) => ({
      Expense: categories.Expense.filter((category) => scopeOf(category) === scope).map((item) => item.name),
      Income: categories.Income.filter((category) => scopeOf(category) === scope).map((item) => item.name)
    });
    const travelCategories = names("travel");
    const temporaryIds = new Map<string, { file: string; row: Record<string, unknown> }>();
    const document = normalizeDocument({
      ...documentExtra,
      expenses: await this.readCategoryTransactions(dataPath, "Expense", categories.Expense, temporaryIds, repairMissing),
      incomes: await this.readCategoryTransactions(dataPath, "Income", categories.Income, temporaryIds, repairMissing),
      categories: names("home"),
      travel_categories: travelCategories.Expense.length || travelCategories.Income.length ? travelCategories : undefined,
      budget_settings: { ...budgetExtra,
        ...(isRecord(budgetExtraRaw) ? budgetExtraRaw : {}), ...budgetFields,
        ...(isRecord(netWorthExtraRaw) ? netWorthExtraRaw : {}), ...netWorthFields,
        loans, savings_goals: goals,
        ...Object.fromEntries(PREFERENCE_KEYS.map((key) => [key, preferences[key]])) }
    }, true);
    this.temporaryIds = temporaryIds;
    return document;
  }

  private parseCategories(raw: Record<string, unknown>): CategoriesFile {
    const parse = (value: unknown, type: TransactionType): CategoryRecord[] => {
      if (!Array.isArray(value)) {
        throw new Error(`categories.json ${type} must be an array.`);
      }
      return value.map((item) => {
        if (!isRecord(item) || typeof item.name !== "string" || typeof item.file_key !== "string") {
          throw new Error(`categories.json ${type} entries require name and file_key.`);
        }
        if (!item.name.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.file_key)) {
          throw new Error(`categories.json ${type} entries have an invalid name or file_key.`);
        }
        if (item.scope !== undefined && !CATEGORY_SCOPES.some((scope) => item.scope === scope)) {
          throw new Error(`categories.json ${type} entries have an invalid scope.`);
        }
        return { ...item } as CategoryRecord;
      });
    };
    const categories = { ...raw, Expense: parse(raw.Expense, "Expense"), Income: parse(raw.Income, "Income") };
    for (const type of TYPES) {
      if (CATEGORY_SCOPES.some((scope) => !validNames(categories[type].filter((item) => scopeOf(item) === scope).map((item) => item.name)))
          || new Set(categories[type].map((item) => item.file_key)).size !== categories[type].length) {
        throw new Error(`categories.json ${type} names must be unique within their scope and file_key values must be unique within their type.`);
      }
    }
    return categories;
  }

  private async readCategoryTransactions(dataPath: string, type: TransactionType, records: CategoryRecord[],
    temporaryIds: Map<string, { file: string; row: Record<string, unknown> }>, repairMissing: boolean) {
    const result = [];
    for (const category of records) {
      const file = transactionFile(type, category.file_key);
      const path = join(dataPath, file);
      if (repairMissing && !await exists(path)) await writeJsonAtomically(path, []);
      for (const row of await this.readTransactionRows(dataPath, file)) {
        const id = typeof row.id === "string" && row.id.trim() ? row.id : randomUUID();
        if (row.id !== id) temporaryIds.set(id, { file, row });
        result.push({ ...transactionInOwner(row, category), id });
      }
    }
    return result;
  }

  private async readTransactionRows(dataPath: string, file: string): Promise<Record<string, unknown>[]> {
    const rows = await this.readArray(join(dataPath, file));
    if (!rows.every(isRecord)) throw new Error(`${file} must contain transaction objects.`);
    return rows;
  }

  private async findWarnings(dataPath: string, categories: CategoriesFile): Promise<string[]> {
    const names = await readdir(dataPath);
    const warnings = names.filter((name) => /conflict/i.test(name)).map((name) => `Ignored conflict file: ${name}`);
    for (const name of names.filter((entry) => entry.startsWith("finance-recovery-") && entry.endsWith(".json"))) {
      warnings.push(`Transaction recovery file needs review: ${name}`);
    }
    const known = new Set(((["Expense", "Income"] as const).flatMap((type) =>
      categories[type].map((category) => transactionFile(type, category.file_key)))));
    for (const name of names.filter((item) => !/conflict/i.test(item) && /^transactions_(expense|income)_.+\.json$/.test(item))) {
      if (!known.has(name)) {
        warnings.push(`Orphan transaction file: ${name}`);
      }
    }
    return warnings;
  }

  private async findConflicts(dataPath: string): Promise<DataConflict[]> {
    const entries = await readdir(dataPath, { withFileTypes: true });
    return entries.flatMap((entry) => {
      const originalFileName = conflictOriginalName(entry.name);
      return entry.isFile() && originalFileName ? [{ fileName: entry.name, originalFileName }] : [];
    }).sort((left, right) => left.fileName.localeCompare(right.fileName));
  }

  private async saveCategoryChanges(
    dataPath: string,
    types: TransactionType[],
    previous: FinanceDocument,
    requested: FinanceDocument
  ): Promise<void> {
    const registryPath = join(dataPath, "categories.json");
    const snapshot = await this.readObject(registryPath);
    const categories = this.parseCategories(snapshot);
    const filesToCreate: string[] = [];
    const filesToRemove: RemovedCategory[] = [];
    const renamedFiles = new Map<string, string>();
    const budgetChanges: Array<{ type: TransactionType; name: string; replacement?: string }> = [];
    for (const type of types) {
      for (const scope of CATEGORY_SCOPES) {
        const oldNames = categoriesFor(previous, scope, type);
        const newNames = categoriesFor(requested, scope, type);
        if (equal(oldNames, newNames)) continue;
        if (!validNames(newNames)) throw new Error("Category names must be non-empty and unique within their type and scope.");
        const removed = oldNames.filter((name) => !newNames.includes(name));
        const added = newNames.filter((name) => !oldNames.includes(name));
        const rename = removed.length === added.length && removed.every((name) => added.includes(newNames[oldNames.indexOf(name)]));
        const records = categories[type];
        for (const name of removed) {
          const record = this.latestOwner(previous, categories, type, scope, name);
          const file = transactionFile(type, record.file_key);
          const replacement = rename ? newNames[oldNames.indexOf(name)] : undefined;
          if (replacement !== undefined) {
            await this.readTransactionRows(dataPath, file);
            renamedFiles.set(file, replacement);
            record.name = replacement;
          } else {
            filesToRemove.push({ file, type, record });
            records.splice(records.indexOf(record), 1);
          }
          if (scope === "home") budgetChanges.push({ type, name, replacement });
        }
        if (!rename) {
          for (const name of added) {
            const base = slug(name, new Set());
            const file_key = `${scope === "travel" ? "travel-" : ""}${base}-${randomUUID().replaceAll("-", "")}`;
            filesToCreate.push(transactionFile(type, file_key));
            records.push({ name, file_key, ...(scope === "travel" ? { scope } : {}) });
          }
        }
        const order = new Map(newNames.map((name, index) => [name, index]));
        const scoped = records.filter((record) => scopeOf(record) === scope)
          .sort((left, right) => (order.get(left.name) ?? Infinity) - (order.get(right.name) ?? Infinity));
        let index = 0;
        categories[type] = records.map((record) => scopeOf(record) === scope ? scoped[index++] : record);
      }
    }
    this.parseCategories(categories);
    for (const removal of filesToRemove) await this.requireEmptyCategory(dataPath, removal);
    for (const file of filesToCreate) await writeFile(join(dataPath, file), "[]\n", { flag: "wx" });
    for (const [file, name] of renamedFiles) {
      const rows = await this.readTransactionRows(dataPath, file);
      await writeJsonAtomically(join(dataPath, file), rows.map((row) => ({ ...row, category: name })));
    }
    await writeJsonAtomically(registryPath, categories, async () => {
      for (const removal of filesToRemove) await this.requireEmptyCategory(dataPath, removal);
      if (!equal(await this.readObject(registryPath), snapshot)) throw new Error("The category registry changed. Reload the data before saving.");
    });
    const pending = new Set(filesToRemove);
    try {
      for (const removal of filesToRemove) {
        await this.finishCategoryRemoval(dataPath, removal);
        pending.delete(removal);
      }
      for (const { file } of filesToRemove) {
        if (await exists(join(dataPath, file))) throw new Error(`Category removal stopped because sync recreated ${join(dataPath, file)}.`);
      }
    } catch (error) {
      for (const removal of filesToRemove) if (await exists(join(dataPath, removal.file))) pending.add(removal);
      try {
        await this.restoreCategories(dataPath, pending);
      } catch (restoreError) {
        const files = [...pending].map(({ file }) => join(dataPath, file));
        throw new Error(`Category removal could not be finished safely. Review ${[registryPath, ...files].join(", ")}. ${String(error)}`, {
          cause: new AggregateError([error, restoreError])
        });
      }
      throw error;
    }
    if (budgetChanges.length) {
      const path = join(dataPath, "budget.json");
      const budget = await this.readObject(path);
      const limits = budget.category_budgets;
      if (isRecord(limits)) {
        let changed = false;
        for (const { type, name, replacement } of budgetChanges) {
          const percentages = limits[type];
          if (!isRecord(percentages) || !Object.hasOwn(percentages, name)) continue;
          if (replacement !== undefined) limits[type] = { ...percentages, [replacement]: percentages[name] };
          delete (limits[type] as Record<string, unknown>)[name];
          changed = true;
        }
        if (changed) await writeJsonAtomically(path, budget);
      }
    }
  }

  private async requireEmptyCategory(dataPath: string, { file, record }: RemovedCategory) {
    if ((await this.readTransactionRows(dataPath, file)).length) {
      throw new Error(`Cannot delete category "${record.name}" because it has transactions.`);
    }
  }

  private async finishCategoryRemoval(dataPath: string, removal: RemovedCategory) {
    const path = join(dataPath, removal.file);
    const heldFile = recoveryName(removal.file);
    const heldPath = join(dataPath, heldFile);
    await this.requireEmptyCategory(dataPath, removal);
    await rename(path, heldPath);
    try {
      await this.requireEmptyCategory(dataPath, { ...removal, file: heldFile });
    } catch (error) {
      try {
        await link(heldPath, path);
        await rm(heldPath);
      } catch (restoreError) {
        throw new Error(`Category removal stopped. Review ${path} and the preserved copy at ${heldPath}.`, {
          cause: new AggregateError([error, restoreError])
        });
      }
      throw error;
    }
    await rm(heldPath);
    if (await exists(path)) throw new Error(`Category removal stopped because sync recreated ${path}.`);
  }

  private async restoreCategories(dataPath: string, removals: Set<RemovedCategory>) {
    if (!removals.size) return;
    const path = join(dataPath, "categories.json");
    const snapshot = await this.readObject(path);
    const categories = this.parseCategories(snapshot);
    for (const { type, record } of removals) {
      if (!categories[type].some((item) => item.file_key === record.file_key && item.name === record.name && scopeOf(item) === scopeOf(record))) {
        categories[type].push(record);
      }
    }
    this.parseCategories(categories);
    if (!equal(categories, snapshot)) {
      await writeJsonAtomically(path, categories, async () => {
        if (!equal(await this.readObject(path), snapshot)) throw new Error("The category registry changed while restoring the category.");
      });
    }
  }

  private latestOwner(previous: FinanceDocument, categories: CategoriesFile, type: TransactionType, scope: CategoryScope, name: string): CategoryRecord {
    const known = previous.category_snapshot?.owners[type].find((item) => item.scope === scope && item.name === name);
    if (!known) throw new Error(`Unknown ${scope} ${type.toLowerCase()} category "${name}".`);
    const latest = categories[type].find((item) => item.file_key === known.file_key && scopeOf(item) === scope && item.name === name);
    if (!latest) throw new Error(`Category "${name}" changed. Reload the data before saving.`);
    return latest;
  }

  private async saveTransactions(dataPath: string, previous: FinanceDocument, requested: FinanceDocument, renamedTypes: Set<TransactionType>) {
    const types = TYPES.filter((type) => !renamedTypes.has(type) && !equal(transactions(previous, type), transactions(requested, type)));
    if (!types.length) return;
    const registryPath = join(dataPath, "categories.json");
    const snapshot = await this.readObject(registryPath);
    const categories = this.parseCategories(snapshot);
    const owners = new Map<string, { rows: TransactionRow[]; incoming: TransactionRow[]; edits: Map<TransactionRow, TransactionRow | null> }>();
    const latestById = new Map<unknown, Array<{ file: string; row: TransactionRow }>>();
    for (const type of TYPES) for (const record of categories[type]) {
      const file = transactionFile(type, record.file_key);
      const rows = await this.readTransactionRows(dataPath, file);
      owners.set(file, { rows, incoming: [], edits: new Map() });
      for (const row of rows) {
        if (!row.id) continue;
        const matches = latestById.get(row.id) ?? [];
        matches.push({ file, row });
        latestById.set(row.id, matches);
      }
    }
    const changedIds = new Set<string>();
    const moves: TransactionMove[] = [];
    for (const type of types) {
      const index = (items: FinanceTransaction[]) => {
        const byId = new Map<string, FinanceTransaction[]>();
        for (const item of items) {
          if (typeof item.id !== "string" || !item.id.trim()) throw new Error(STALE_TRANSACTION);
          const group = byId.get(item.id) ?? [];
          group.push(item);
          byId.set(item.id, group);
        }
        return byId;
      };
      const before = index(transactions(previous, type));
      const after = index(transactions(requested, type));
      const fileFor = (item: FinanceTransaction) => transactionFile(type,
        this.latestOwner(previous, categories, type, scopeOf(item), item.category).file_key);
      for (const id of new Set([...before.keys(), ...after.keys()])) {
        const oldGroup = before.get(id) ?? [];
        const nextGroup = after.get(id) ?? [];
        if (equal(oldGroup, nextGroup)) continue;
        if (changedIds.has(id) || oldGroup.length > 1 || nextGroup.length > 1) throw new Error(STALE_TRANSACTION);
        changedIds.add(id);
        const old = oldGroup.at(0);
        const next = nextGroup.at(0);
        const source = old ? fileFor(old) : undefined;
        const destination = next ? fileFor(next) : undefined;
        const matches = latestById.get(id) ?? [];
        const temporary = this.temporaryIds.get(id);
        const rawRows = source && temporary?.file === source && !matches.length
          ? owners.get(source)!.rows.filter((row) => equal(row, temporary.row))
          : matches.filter((match) => match.file === source).map((match) => match.row);
        if (matches.length > 1 || (old ? rawRows.length !== 1 : matches.length > 0)) {
          throw new Error(STALE_TRANSACTION);
        }
        const raw = rawRows[0];
        if (!next || !destination) {
          owners.get(source!)!.edits.set(raw, null);
          continue;
        }
        const edited = { ...raw, id, category: next.category };
        if (!old || scopeOf(old) === scopeOf(next)) {
          for (const key of old ? ["date", "amount", "description", "behavior_date"] : Object.keys(next)) {
            if (["id", "category", "scope"].includes(key) || equal(old?.[key], next[key])) continue;
            Object.defineProperty(edited, key, { value: next[key], enumerable: true, configurable: true, writable: true });
          }
        }
        if (source !== destination) {
          owners.get(destination)!.incoming.push(edited);
          if (source) {
            owners.get(source)!.edits.set(raw, null);
            moves.push({ source, destination, original: raw, copy: edited });
          }
        } else {
          owners.get(destination)!.edits.set(raw, edited);
        }
      }
    }
    const verifyRegistry = async () => {
      if (!equal(await this.readObject(registryPath), snapshot)) throw new Error("The category registry changed. Reload the data before saving.");
    };
    await verifyRegistry();
    const pending = new Set<TransactionMove>();
    const sourceWritten = new Set<TransactionMove>();
    try {
      for (const [file, { incoming }] of owners) {
        if (!incoming.length) continue;
        const rows = await this.readTransactionRows(dataPath, file);
        if (incoming.some((row) => matchingRows(rows, row).length)) throw new Error(STALE_TRANSACTION);
        await writeJsonAtomically(join(dataPath, file), [...rows, ...incoming], async () => {
          await verifyRegistry();
          await this.requireUnchangedTransactions(dataPath, file, rows);
        });
        for (const move of moves) if (move.destination === file) pending.add(move);
      }
      await verifyRegistry();
      for (const [file, { edits }] of owners) {
        if (!edits.size) continue;
        const outgoing = [...pending].filter((move) => move.source === file);
        for (const move of outgoing) await this.requireMoveDestination(dataPath, move);
        const rows = await this.readTransactionRows(dataPath, file);
        const replacements = new Map<TransactionRow, TransactionRow | null>();
        for (const [original, replacement] of edits) {
          const matches = matchingRows(rows, original);
          if (matches.length !== 1 || !equal(matches[0], original)) throw new Error("A source transaction changed. Reload the data before saving.");
          replacements.set(matches[0], replacement);
        }
        await writeJsonAtomically(join(dataPath, file), rows.flatMap((row) => replacements.has(row) ? replacements.get(row) ?? [] : row), async () => {
          await verifyRegistry();
          await this.requireUnchangedTransactions(dataPath, file, rows);
          for (const move of outgoing) await this.requireMoveDestination(dataPath, move);
        });
        for (const move of outgoing) sourceWritten.add(move);
        for (const move of outgoing) {
          await this.requireMoveDestination(dataPath, move);
          pending.delete(move);
        }
      }
    } catch (error) {
      const failures = [];
      const reviewFiles = new Set<string>();
      for (const move of pending) {
        try {
          if (sourceWritten.has(move)) {
            try {
              await this.requireMoveDestination(dataPath, move);
            } catch {
              await this.restoreMoveSource(dataPath, move);
            }
          } else {
            await this.rollBackMove(dataPath, move);
          }
        } catch (rollbackError) {
          failures.push(rollbackError);
          reviewFiles.add(join(dataPath, move.source));
          reviewFiles.add(join(dataPath, move.destination));
          if (sourceWritten.has(move)) {
            const recovery = join(dataPath, recoveryName(move.source));
            try {
              await writeFile(recovery, JSON.stringify([move.original], null, 2) + "\n", { flag: "wx" });
              reviewFiles.add(recovery);
            } catch (recoveryError) {
              failures.push(recoveryError);
              reviewFiles.add(`${recovery} (recovery write failed)`);
            }
          }
        }
      }
      if (failures.length) {
        throw new Error(`The move could not be rolled back safely. Reload and review ${[...reviewFiles].join(", ")} before retrying.`, {
          cause: new AggregateError([error, ...failures])
        });
      }
      throw error;
    }
  }

  private async requireUnchangedTransactions(dataPath: string, file: string, expected: TransactionRow[]) {
    if (!equal(await this.readTransactionRows(dataPath, file), expected)) {
      throw new Error(`The transaction file changed before saving: ${join(dataPath, file)}.`);
    }
  }

  private async requireMoveDestination(dataPath: string, { destination, copy }: TransactionMove) {
    const copies = matchingRows(await this.readTransactionRows(dataPath, destination), copy);
    if (copies.length !== 1 || !equal(copies[0], copy)) {
      throw new Error(`The destination transaction changed during the move: ${join(dataPath, destination)}.`);
    }
  }

  private async restoreMoveSource(dataPath: string, { source, original }: TransactionMove) {
    const rows = await this.readTransactionRows(dataPath, source);
    const originals = matchingRows(rows, original);
    if (originals.length === 1 && equal(originals[0], original)) return;
    if (originals.length) throw new Error(STALE_TRANSACTION);
    await writeJsonAtomically(join(dataPath, source), [...rows, original], () =>
      this.requireUnchangedTransactions(dataPath, source, rows));
  }

  private async rollBackMove(dataPath: string, { source, destination, original, copy }: TransactionMove) {
    const requireSource = async () => {
      if (matchingRows(await this.readTransactionRows(dataPath, source), original).length !== 1) throw new Error(STALE_TRANSACTION);
    };
    await requireSource();
    const rows = await this.readTransactionRows(dataPath, destination);
    const copies = matchingRows(rows, copy);
    if (!copies.length) return;
    if (copies.length !== 1 || !equal(copies[0], copy)) throw new Error(STALE_TRANSACTION);
    await writeJsonAtomically(join(dataPath, destination), rows.filter((row) => row !== copies[0]), async () => {
      await requireSource();
      await this.requireUnchangedTransactions(dataPath, destination, rows);
    });
  }

  private async saveBudgetChanges(dataPath: string, previous: FinanceDocument, requested: FinanceDocument) {
    const before = previous.budget_settings;
    const after = requested.budget_settings;
    const changed = BUDGET_KEYS.filter((key) => !equal(before[key], after[key]));
    if (!changed.length) return;
    const path = join(dataPath, "budget.json");
    const categories = changed.includes("category_budgets")
      ? this.parseCategories(await this.readObject(join(dataPath, "categories.json"))) : undefined;
    const latest = await this.readObject(path);
    for (const key of changed) {
      if (key !== "category_budgets") latest[key] = after[key];
    }
    if (categories) {
      const limits = isRecord(latest.category_budgets) ? latest.category_budgets : {};
      for (const type of TYPES) {
        const oldLimits = before.category_budgets?.[type] ?? {};
        const newLimits = after.category_budgets?.[type] ?? {};
        const percentages = isRecord(limits[type]) ? { ...limits[type] } : {};
        for (const name of new Set([...Object.keys(oldLimits), ...Object.keys(newLimits)])) {
          const old = Object.hasOwn(oldLimits, name) ? oldLimits[name] : undefined;
          const next = Object.hasOwn(newLimits, name) ? newLimits[name] : undefined;
          if (equal(old, next)) continue;
          if (next !== undefined || categories[type].some((category) => scopeOf(category) === "home" && category.name === name)) {
            this.latestOwner(previous, categories, type, "home", name);
          }
          if (next === undefined) delete percentages[name];
          else Object.defineProperty(percentages, name, { value: next, enumerable: true, configurable: true, writable: true });
        }
        if (!equal(percentages, limits[type] ?? {})) limits[type] = percentages;
      }
      latest.category_budgets = limits;
    }
    await writeJsonAtomically(path, latest);
  }

  private async saveObjectChanges(
    dataPath: string,
    fileName: string,
    previous: BudgetSettings,
    requested: BudgetSettings,
    keys: readonly string[]
  ) {
    const changed = keys.filter((key) => !equal(previous[key], requested[key]));
    if (!changed.length) return;
    const latest = await this.readObject(join(dataPath, fileName));
    for (const key of changed) {
      if (key !== "travel_mode") {
        latest[key] = requested[key];
        continue;
      }
      const latestMode = isRecord(latest.travel_mode) ? latest.travel_mode : {};
      const priorMode = previous.travel_mode;
      const nextMode = requested.travel_mode;
      const defaultsChanged = !equal(priorMode?.default_recording_mode, nextMode?.default_recording_mode);
      if (defaultsChanged && !CATEGORY_SCOPES.some((scope) => latestMode.recording_mode === scope)) {
        latestMode.recording_mode = travelMode({ travel_mode: latestMode }).recording;
      }
      for (const field of ["recording_mode", "default_recording_mode", "default_reporting_scope"] as const) {
        if (equal(priorMode?.[field], nextMode?.[field])) continue;
        if (field === "recording_mode" && defaultsChanged && !CATEGORY_SCOPES.some((scope) => priorMode?.recording_mode === scope)
          && nextMode?.recording_mode === travelMode(previous).recording) continue;
        latestMode[field] = nextMode?.[field];
      }
      latest.travel_mode = latestMode;
    }
    await writeJsonAtomically(join(dataPath, fileName), latest);
  }

  private async saveArrayChange(dataPath: string, fileName: string, previous: unknown, requested: unknown) {
    if (!equal(previous, requested)) await writeJsonAtomically(join(dataPath, fileName), requested ?? []);
  }

  private async resolveDataPath(): Promise<string | null> {
    if (this.selectedPath && await exists(this.selectedPath)) {
      const normalized = await this.normalizeDataPath(this.selectedPath);
      if (normalized !== this.selectedPath) await this.setSelectedPath(normalized);
      return normalized;
    }
    const config = await this.readConfig();
    const configured = config.dataDirectory ?? (config.dataFile ? dirname(config.dataFile) : null);
    if (configured && await exists(configured)) {
      const normalized = await this.normalizeDataPath(configured);
      if (normalized !== resolve(configured)) await this.setSelectedPath(normalized);
      else this.selectedPath = normalized;
      return normalized;
    }
    const environmentPath = process.env.FINANCE_DATA_DIR
      ?? (process.env.FINANCE_DATA_FILE && await exists(process.env.FINANCE_DATA_FILE)
        ? dirname(process.env.FINANCE_DATA_FILE) : null);
    if (environmentPath && await exists(environmentPath)) {
      const normalized = await this.normalizeDataPath(environmentPath);
      await this.setSelectedPath(normalized);
      return normalized;
    }
    if (this.developmentDefault && await exists(this.developmentDefault)) {
      await this.setSelectedPath(this.developmentDefault);
      return resolve(this.developmentDefault);
    }
    return null;
  }

  private async normalizeDataPath(dataPath: string): Promise<string> {
    const normalized = resolve(dataPath);
    const shared = join(normalized, "shared");
    return !await exists(join(normalized, "categories.json")) && await exists(join(shared, "categories.json"))
      ? shared
      : normalized;
  }

  private async readJson(filePath: string): Promise<unknown> {
    try {
      return JSON.parse(await readFile(filePath, "utf8"));
    } catch (error) {
      if (error instanceof SyntaxError) throw new Error(`${filePath.split(/[\\/]/).at(-1)} is not valid JSON.`);
      throw error;
    }
  }

  private async readObject(filePath: string): Promise<Record<string, unknown>> {
    const value = await this.readJson(filePath);
    if (!isRecord(value)) throw new Error(`${filePath.split(/[\\/]/).at(-1)} must contain a JSON object.`);
    return value;
  }

  private async readArray(filePath: string): Promise<unknown[]> {
    const value = await this.readJson(filePath);
    if (!Array.isArray(value)) throw new Error(`${filePath.split(/[\\/]/).at(-1)} must contain a JSON array.`);
    return value;
  }

  private async setSelectedPath(dataPath: string): Promise<void> {
    this.selectedPath = resolve(dataPath);
    await writeJsonAtomically(this.configPath, { dataDirectory: this.selectedPath });
  }

  private async readConfig(): Promise<LocalConfig> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.configPath, "utf8"));
      return isRecord(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
}
