import { CircleDollarSign, Plus, ReceiptText, RefreshCw, Tag, Trash2 } from "lucide-react";
import { useState, type CSSProperties } from "react";
import {
  autoAssignCategoryBudgets,
  categoryBudgetPercentages,
  cloneDocument,
  computeNetAvailableForSpending,
  currentMonth,
  formatCurrency,
  monthTransactions
} from "../../shared/finance";
import { categoriesFor, inScope, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { CategoryScope, FinanceDocument, TransactionType } from "../../shared/types";
import { Button, Card, PageHeader } from "./ui";
import "./CategoryLimitsScreen.css";

const monthFormat = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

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
  const monthLabel = monthFormat.format(new Date(`${month}-01T00:00:00Z`));
  const [categoryDraft, setCategoryDraft] = useState("");
  const [message, setMessage] = useState<{ text: string; source: "allocation" | "category" } | null>(null);
  const [type, setType] = useState<TransactionType>("Expense");
  const mode = travelMode(document.budget_settings).recording;
  const categories = categoriesFor(document, mode, type);
  const showLimits = mode === "home" && type === "Expense";
  const limits = categoryBudgetPercentages(document);
  const flexibleBudget = computeNetAvailableForSpending(document, month);
  const percentageFor = (category: string) => Object.hasOwn(limits, category) ? limits[category] : 0;
  const allocatedPercent = document.categories.Expense.reduce((total, category) => total + percentageFor(category), 0);
  const remainingPercent = 100 - allocatedPercent;
  const overAllocated = remainingPercent < 0;
  const remainingAmount = formatCurrency(Math.abs(flexibleBudget * remainingPercent / 100));
  const monthActivity = monthTransactions(document, type, month).filter((entry) => inScope(entry, mode));
  const recent = monthActivity.sort((left, right) => right.date.localeCompare(left.date)).slice(0, 5);
  const activityCounts = new Map<string, number>();
  for (const entry of monthActivity) {
    activityCounts.set(entry.category, (activityCounts.get(entry.category) ?? 0) + 1);
  }
  const CategoryIcon = type === "Expense" ? Tag : CircleDollarSign;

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
    setMessage({ text: result.message, source: "allocation" });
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
    setMessage(null);
  }

  function addCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const category = categoryDraft.trim();
    if (!category || categories.some((name) => name.toLowerCase() === category.toLowerCase())) {
      setMessage({ text: category ? "That category already exists in this list." : "Enter a category name.", source: "category" });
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
    <div className="page ledger-page ledger-categories">
      <PageHeader
        eyebrow={showLimits ? "Budget allocation" : "Recording categories"}
        title="Categories"
        description="Manage income and expense categories for the current recording mode. Only Home expenses have limits."
        action={<>
          <Button type="button" variant="secondary" aria-disabled={saving} onClick={() => {
            if (saving) return;
            clearDraft();
            onModeChange(mode === "home" ? "travel" : "home");
          }}>Recording mode: {SCOPE_LABELS[mode]}</Button>
          {showLimits ? <Button type="button" variant="secondary" disabled={saving} onClick={autoAssign}><RefreshCw className="ledger-icon" aria-hidden="true" /> Auto-assign from spending</Button> : null}
        </>}
      />

      {showLimits ? <section className="ledger-grid ledger-grid-4 ledger-cat-metrics" aria-label="Monthly category allocation">
        <Card className="ledger-cat-metric">
          <div className="ledger-cat-metric-top"><p className="ledger-label">Flexible budget</p><time dateTime={month}>{monthLabel}</time></div>
          <strong>{formatCurrency(flexibleBudget)}</strong>
        </Card>
        <Card className="ledger-cat-metric">
          <div className="ledger-cat-metric-top"><p className="ledger-label">Allocated</p><span className="ledger-cat-badge" data-tone="positive">{formatCurrency(flexibleBudget * allocatedPercent / 100)}</span></div>
          <strong>{allocatedPercent.toFixed(1)}%</strong>
        </Card>
        <Card className="ledger-cat-metric">
          <div className="ledger-cat-metric-top"><p className="ledger-label">{overAllocated ? "Over-allocated" : "Unallocated"}</p><span className="ledger-cat-badge" data-tone={overAllocated ? "warning" : undefined}>{remainingAmount}</span></div>
          <strong>{Math.abs(remainingPercent).toFixed(1)}%</strong>
        </Card>
        <Card className="ledger-cat-metric">
          <div className="ledger-cat-metric-top"><p className="ledger-label">Categories</p><span>Expense envelopes</span></div>
          <strong>{document.categories.Expense.length}</strong>
        </Card>
      </section> : null}

      <div className="ledger-grid ledger-cat-layout">
        <div className="ledger-grid ledger-cat-main">
          <Card className="ledger-cat-register" aria-labelledby="ledger-cat-register-title">
            <div className="ledger-heading ledger-cat-register-heading">
              <div>
                <h2 className="ledger-h2" id="ledger-cat-register-title">{showLimits ? "How your flexible budget is split" : `${type} categories`}</h2>
                <p className="ledger-muted ledger-cat-note">{showLimits ? "Set monthly limits for Home expenses." : `${SCOPE_LABELS[mode]} recording mode`}</p>
              </div>
              <label className="ledger-field ledger-cat-type">
                <span>Category type</span>
                <select className="ledger-control" value={type} onChange={(event) => { clearDraft(); setType(event.target.value as TransactionType); }}>
                  <option value="Expense">Expenses</option><option value="Income">Income</option>
                </select>
              </label>
            </div>
            {showLimits && categories.length ? <div className="ledger-cat-columns ledger-cat-has-limits" aria-hidden="true">
              <span>Category</span><span>Limit</span><span className="ledger-cat-amount">Allocation</span>
            </div> : null}
            {categories.length ? <ul className="ledger-cat-list" aria-label={`${SCOPE_LABELS[mode]} ${type.toLowerCase()} categories`}>
              {categories.map((category) => {
                const percentage = percentageFor(category);
                const allocation = formatCurrency(flexibleBudget * percentage / 100);
                const count = activityCounts.get(category) ?? 0;
                return (
                  <li className={showLimits ? "ledger-cat-row ledger-cat-has-limits" : "ledger-cat-row"} key={category}>
                    <div className="ledger-cat-identity">
                      <span className="ledger-cat-tile"><CategoryIcon className="ledger-icon" aria-hidden="true" /></span>
                      <div><strong>{category}</strong><small>{count} {count === 1 ? "transaction" : "transactions"} this month</small></div>
                    </div>
                    {showLimits ? <>
                      <div className="ledger-cat-limit">
                        <input className="ledger-cat-range" style={{ "--ledger-cat-limit": `${percentage}%` } as CSSProperties} aria-label={category + " limit"} type="range" min="0" max="100" step="0.5" value={percentage} disabled={saving} onChange={(event) => updateLimits(category, Number(event.target.value))} />
                        <input className="ledger-control ledger-cat-number" aria-label={category + " percentage"} type="number" min="0" max="100" step="0.5" value={percentage} disabled={saving} onChange={(event) => updateLimits(category, Number(event.target.value))} />
                        <span aria-hidden="true">%</span>
                      </div>
                      <strong className="ledger-cat-amount" title={`${allocation} of this month’s flexible budget`}>{allocation}</strong>
                    </> : null}
                    <button className="ledger-icon-btn ledger-cat-remove" type="button" disabled={saving} onClick={() => removeCategory(category)} aria-label={"Remove " + category}><Trash2 className="ledger-icon" aria-hidden="true" /></button>
                  </li>
                );
              })}
            </ul> : <p className="ledger-muted ledger-cat-empty">No categories in this list yet.</p>}
            <p className="ledger-muted ledger-cat-foot">Home and Travel have separate category lists. Limits apply to Home expenses only.</p>
          </Card>

          <Card aria-labelledby="ledger-cat-add-title">
            <div className="ledger-heading">
              <h2 className="ledger-h2" id="ledger-cat-add-title">Add category</h2>
              <p className="ledger-muted ledger-cat-note">{SCOPE_LABELS[mode]} {type.toLowerCase()} categories</p>
            </div>
            <form className="ledger-form ledger-cat-add" onSubmit={addCategory}>
              <label className="ledger-field">
                <span>Category name</span>
                <input className="ledger-control" name="category" required value={categoryDraft} aria-invalid={message?.source === "category" || undefined} aria-describedby={message?.source === "category" ? "ledger-cat-validation" : undefined} onChange={(event) => setCategoryDraft(event.target.value)} placeholder={`New ${type.toLowerCase()} category`} />
              </label>
              <Button type="submit" disabled={saving}><Plus className="ledger-icon" aria-hidden="true" /> Add category</Button>
            </form>
            {message?.source === "category" ? <p className="ledger-cat-message" id="ledger-cat-validation" data-error="true" role="status">{message.text}</p> : null}
          </Card>
        </div>

        <div className="ledger-grid ledger-cat-side">
          {showLimits ? <Card aria-labelledby="ledger-cat-guide-title">
            <div className="ledger-heading">
              <h2 className="ledger-h2" id="ledger-cat-guide-title">Allocation guide</h2>
              <time className="ledger-muted ledger-cat-note" dateTime={month}>{monthLabel}</time>
            </div>
            <div className="ledger-cat-pace" data-over={overAllocated}>
              <h3 className="ledger-h3">{overAllocated ? "Over budget" : "Available to allocate"}</h3>
              <div className="ledger-cat-pace-totals"><strong>{remainingAmount}</strong><span>{allocatedPercent.toFixed(1)}% allocated</span></div>
              <progress className="ledger-cat-progress" aria-label="Flexible budget allocated" aria-valuetext={`${allocatedPercent.toFixed(1)}% allocated`} max={100} value={Math.max(0, Math.min(100, allocatedPercent))} />
              <p className="ledger-muted ledger-cat-note">Every percentage maps to spendable money after recurring costs and daily savings. Keep the total at or below 100% to avoid assigning the same euro twice.</p>
            </div>
            {message?.source === "allocation" ? <p className="ledger-cat-message" role="status">{message.text}</p> : null}
          </Card> : null}
          <Card aria-labelledby="ledger-cat-activity-title">
            <div className="ledger-heading">
              <h2 className="ledger-h2" id="ledger-cat-activity-title">Recent activity</h2>
              <span className="ledger-muted ledger-cat-note">{SCOPE_LABELS[mode]} · {type === "Expense" ? "Expenses" : "Income"}</span>
            </div>
            <p className="ledger-muted ledger-cat-note">Transactions booked in {monthLabel}.</p>
            {recent.length ? <ul className="ledger-cat-list ledger-cat-activity">
              {recent.map((entry, index) => {
                const date = new Date(`${entry.date}T00:00:00Z`);
                const dateLabel = Number.isNaN(date.getTime()) ? entry.date : dayFormat.format(date);
                const amount = type === "Income" ? entry.amount : -entry.amount;
                return (
                  <li className="ledger-cat-row" key={entry.id ?? `${entry.date}-${index}`}>
                    <div className="ledger-cat-identity">
                      <span className="ledger-cat-tile"><ReceiptText className="ledger-icon" aria-hidden="true" /></span>
                      <div><strong>{entry.description || "No description"}</strong><small>{`${entry.category} · ${dateLabel}`}</small></div>
                    </div>
                    <strong className="ledger-cat-amount" data-income={type === "Income" && amount > 0}>{`${amount > 0 ? "+" : ""}${formatCurrency(amount || 0)}`}</strong>
                  </li>
                );
              })}
            </ul> : <p className="ledger-muted ledger-cat-empty">No transactions in this month and recording mode.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}
