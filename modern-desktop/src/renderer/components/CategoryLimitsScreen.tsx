import { CircleDollarSign, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  autoAssignCategoryBudgets,
  categoryBudgetPercentages,
  cloneDocument,
  computeNetAvailableForSpending,
  currentMonth,
  formatCurrency
} from "../../shared/finance";
import { categoriesFor, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { CategoryScope, FinanceDocument, TransactionType } from "../../shared/types";
import { Button, Card, PageHeader } from "./ui";

export function CategoryLimitsScreen({
  document,
  saving,
  onModeChange,
  onSave
}: {
  document: FinanceDocument;
  saving?: boolean;
  onModeChange(mode: CategoryScope): void;
  onSave(document: FinanceDocument): void;
}) {
  const month = currentMonth();
  const [categoryDraft, setCategoryDraft] = useState("");
  const [message, setMessage] = useState("");
  const [type, setType] = useState<TransactionType>("Expense");
  const mode = travelMode(document.budget_settings).recording;
  const categories = categoriesFor(document, mode, type);
  const showLimits = mode === "home" && type === "Expense";
  const limits = categoryBudgetPercentages(document);
  const flexibleBudget = computeNetAvailableForSpending(document, month);
  const percentageFor = (category: string) => Object.hasOwn(limits, category) ? limits[category] : 0;
  const allocatedPercent = document.categories.Expense.reduce((total, category) => total + percentageFor(category), 0);
  const remainingPercent = 100 - allocatedPercent;

  function updateLimits(category: string, rawValue: number) {
    if (saving) return;
    const value = Math.max(0, Math.min(100, Math.round(rawValue * 10) / 10));
    const next = cloneDocument(document);
    next.budget_settings.category_budgets = {
      ...(next.budget_settings.category_budgets ?? {}),
      Expense: {
        ...(next.budget_settings.category_budgets?.Expense ?? {}),
        [category]: value
      }
    };
    onSave(next);
  }

  function autoAssign() {
    if (saving) return;
    const result = autoAssignCategoryBudgets(document, month);
    setMessage(result.message);
    if (!Object.keys(result.percentages).length) {
      return;
    }
    const next = cloneDocument(document);
    next.budget_settings.category_budgets = {
      ...(next.budget_settings.category_budgets ?? {}),
      Expense: result.percentages
    };
    onSave(next);
  }

  function setCategories(next: FinanceDocument, names: string[]) {
    if (mode === "home") next.categories[type] = names;
    else {
      next.travel_categories ??= { Expense: [], Income: [] };
      next.travel_categories[type] = names;
    }
  }

  function clearDraft() {
    setCategoryDraft("");
    setMessage("");
  }

  function addCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const category = categoryDraft.trim();
    if (!category || categories.some((name) => name.toLowerCase() === category.toLowerCase())) {
      setMessage(category ? "That category already exists in this list." : "Enter a category name.");
      return;
    }
    const next = cloneDocument(document);
    setCategories(next, [...categories, category].sort((left, right) => left.localeCompare(right)));
    onSave(next);
    clearDraft();
  }

  function removeCategory(category: string) {
    if (saving) return;
    const next = cloneDocument(document);
    setCategories(next, categories.filter((entry) => entry !== category));
    clearDraft();
    onSave(next);
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow={showLimits ? "Budget allocation" : "Recording categories"}
        title="Categories"
        description="Manage income and expense categories for the current recording mode. Only Home expenses have limits."
        action={<div className="button-group">
          <Button variant="secondary" aria-disabled={saving} onClick={() => {
            if (saving) return;
            clearDraft();
            onModeChange(mode === "home" ? "travel" : "home");
          }}>Recording mode: {SCOPE_LABELS[mode]}</Button>
          {showLimits ? <Button variant="secondary" disabled={saving} onClick={autoAssign}><RefreshCw size={16} /> Auto-assign from spending</Button> : null}
        </div>}
      />

      {showLimits ? <div className="metric-grid">
        <Card className="metric"><p>Flexible budget</p><strong>{formatCurrency(flexibleBudget)}</strong><span>{month}</span></Card>
        <Card className="metric metric-positive"><p>Allocated</p><strong>{allocatedPercent.toFixed(1)}%</strong><span>{formatCurrency(flexibleBudget * allocatedPercent / 100)}</span></Card>
        <Card className={"metric " + (remainingPercent < 0 ? "metric-warning" : "")}><p>{remainingPercent < 0 ? "Over-allocated" : "Unallocated"}</p><strong>{Math.abs(remainingPercent).toFixed(1)}%</strong><span>{formatCurrency(Math.abs(flexibleBudget * remainingPercent / 100))}</span></Card>
        <Card className="metric"><p>Categories</p><strong>{document.categories.Expense.length}</strong><span>Expense envelopes</span></Card>
      </div> : null}

      <Card className="category-limits-card">
        <div className="card-heading">
          <div><p className="eyebrow">{SCOPE_LABELS[mode]}</p><h2>{showLimits ? "How your flexible budget is split" : `${type} categories`}</h2></div>
          <label className="control-label"><span>Category type</span><select value={type} onChange={(event) => { clearDraft(); setType(event.target.value as TransactionType); }}>
            <option value="Expense">Expenses</option><option value="Income">Income</option>
          </select></label>
          <CircleDollarSign size={22} />
        </div>
        {showLimits ? <div className="category-limit-head">
          <span>Category</span><span>Limit</span><span>Allocation</span><span />
        </div> : null}
        <div className="category-limit-list">
          {categories.map((category) => {
            const percentage = percentageFor(category);
            const allocation = flexibleBudget * percentage / 100;
            return (
              <div className={showLimits ? "category-limit-row" : "category-limit-row category-list-row"} key={category}>
                <div><strong>{category}</strong>{showLimits ? <small>{formatCurrency(allocation)} of this month’s flexible budget</small> : null}</div>
                {showLimits ? <div className="limit-control">
                  <input aria-label={category + " limit"} type="range" min="0" max="100" step="0.5" value={percentage} disabled={saving} onChange={(event) => updateLimits(category, Number(event.target.value))} />
                  <input aria-label={category + " percentage"} type="number" min="0" max="100" step="0.5" value={percentage} disabled={saving} onChange={(event) => updateLimits(category, Number(event.target.value))} />
                  <span>%</span>
                </div> : null}
                {showLimits ? <strong className="allocation-value">{formatCurrency(allocation)}</strong> : null}
                <button type="button" className="icon-button danger-icon" disabled={saving} onClick={() => removeCategory(category)} aria-label={"Remove " + category}><Trash2 size={16} /></button>
              </div>
            );
          })}
          {!categories.length ? <p className="muted-copy">No categories in this list yet.</p> : null}
        </div>
      </Card>

      <div className="two-column">
        <Card>
          <div className="card-heading"><div><p className="eyebrow">{type} categories</p><h2>Add category</h2></div></div>
          <form className="inline-form short-form" onSubmit={addCategory}>
            <label className="control-label"><span>Category name</span><input name="category" required value={categoryDraft} onChange={(event) => setCategoryDraft(event.target.value)} placeholder={`New ${type.toLowerCase()} category`} /></label>
            <Button type="submit" disabled={saving}><Plus size={16} /> Add category</Button>
          </form>
          {message ? <p className="status-message" role="status">{message}</p> : null}
        </Card>
        {showLimits ? <Card className="allocation-note">
          <p className="eyebrow">Allocation guide</p>
          <h2>Every percentage maps to spendable money</h2>
          <p>Limits are based on monthly income, flexible income, recurring costs, and the daily savings target. Keep the total at or below 100% to avoid assigning the same euro twice.</p>
        </Card> : null}
      </div>
    </div>
  );
}
