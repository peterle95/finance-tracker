import type { BudgetSettings, CategoryScope, FinanceDocument, FinanceTransaction, ReportingScope, TransactionType } from "./types";

export const CATEGORY_SCOPES = ["home", "travel"] as const;
export const REPORTING_SCOPES = ["all", ...CATEGORY_SCOPES] as const;
export const SCOPE_LABELS = { home: "Home", travel: "Travel", all: "All" };

export function travelMode(settings: BudgetSettings) {
  const preferences = settings.travel_mode;
  const defaultRecording = preferences?.default_recording_mode === "travel" ? "travel" : "home";
  const recording = preferences?.recording_mode;
  const reporting = preferences?.default_reporting_scope;
  return {
    recording: recording === "home" || recording === "travel" ? recording : defaultRecording,
    defaultRecording,
    defaultReporting: reporting === "home" || reporting === "travel" ? reporting : "all"
  } as const;
}

export function categoriesFor(document: FinanceDocument, scope: CategoryScope, type: TransactionType): string[] {
  return scope === "home" ? document.categories[type] : document.travel_categories?.[type] ?? [];
}

export function scopeOf(transaction: Pick<FinanceTransaction, "scope">): CategoryScope {
  return transaction.scope ?? "home";
}

export function inScope(transaction: FinanceTransaction, scope: ReportingScope): boolean {
  return scope === "all" || scopeOf(transaction) === scope;
}

export function categoryLabels(document: FinanceDocument, scope: ReportingScope, types: readonly TransactionType[], recurringLabel?: string) {
  const entries = types.flatMap((type) => CATEGORY_SCOPES
    .filter((categoryScope) => scope === "all" || categoryScope === scope)
    .flatMap((categoryScope) => {
      const source = type === "Expense" ? document.expenses : document.incomes;
      return [...categoriesFor(document, categoryScope, type),
        ...source.filter((item) => scopeOf(item) === categoryScope).map((item) => item.category)]
        .map((name) => ({ name, categoryScope }));
    }));
  const occupied = new Set(recurringLabel ? [recurringLabel] : []);
  const labels = new Map<string, string>();
  const key = (name: string, categoryScope: CategoryScope) => JSON.stringify([categoryScope, name]);
  const scopesByName = new Map<string, Set<CategoryScope>>();
  for (const { name, categoryScope } of entries) {
    const folded = name.toLowerCase();
    const scopes = scopesByName.get(folded) ?? new Set();
    scopes.add(categoryScope);
    scopesByName.set(folded, scopes);
  }
  for (const { name, categoryScope } of entries) {
    const identity = key(name, categoryScope);
    if (labels.has(identity)) continue;
    const folded = name.toLowerCase();
    const base = scopesByName.get(folded)!.size > 1 || folded === recurringLabel?.toLowerCase()
      ? `${name} (${SCOPE_LABELS[categoryScope]})` : name;
    let label = base;
    for (let suffix = 2; occupied.has(label); suffix++) label = `${base} [${suffix}]`;
    occupied.add(label);
    labels.set(identity, label);
  }
  return { names: [...labels.values()], label: (name: string, categoryScope: CategoryScope) => labels.get(key(name, categoryScope)) ?? name };
}

export function reportingDocument(document: FinanceDocument, scope: ReportingScope, labelRecurring = false): FinanceDocument {
  const scoped = (type: TransactionType, items: FinanceTransaction[]) => {
    const recurringLabel = labelRecurring && scope !== "travel" ? type === "Expense" ? "Fixed Costs" : "Base Income" : undefined;
    const labels = categoryLabels(document, scope, [type], recurringLabel);
    return {
      names: labels.names,
      items: items.filter((item) => inScope(item, scope))
        .map((item) => ({ ...item, category: labels.label(item.category, scopeOf(item)) }))
    };
  };
  const expenses = scoped("Expense", document.expenses);
  const incomes = scoped("Income", document.incomes);
  return {
    ...document,
    expenses: expenses.items,
    incomes: incomes.items,
    categories: { Expense: expenses.names, Income: incomes.names },
    budget_settings: scope === "travel"
      ? { ...document.budget_settings, fixed_costs: [], monthly_income: [] }
      : document.budget_settings
  };
}
