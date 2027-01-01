import {
  ArrowDown, ArrowDownRight, ArrowUp, ArrowUpDown, ArrowUpRight, Briefcase, ChevronLeft, ChevronRight,
  Clock3, Pencil, Plane, Plus, ReceiptText, Search, ShoppingBag, ShoppingCart, TrainFront, Trash2, Utensils
} from "lucide-react";
import { useId, useMemo, useState } from "react";
import { currentMonth, formatCurrency, getActiveMonthlyIncome, monthOffset, sumFixedCosts } from "../../shared/finance";
import { categoryLabels, inScope, SCOPE_LABELS, scopeOf, travelMode } from "../../shared/travel-mode";
import type { FinanceDocument, FinanceTransaction, ReportingScope, TransactionType } from "../../shared/types";
import { Button, Card, PageHeader, ScopeSelect } from "./ui";
import "./TransactionsScreen.css";

const categoryIcons = new Map([
  ["Food", Utensils],
  ["Groceries", ShoppingCart],
  ["Transportation", TrainFront],
  ["Shopping", ShoppingBag],
  ["Travel", Plane]
]);
const monthFormat = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" });

function displayMonth(month: string) {
  const date = new Date(`${month}-01T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? month : monthFormat.format(date);
}

interface TransactionsScreenProps {
  document: FinanceDocument;
  onAdd(type: TransactionType): void;
  onEdit(type: TransactionType, transaction: FinanceTransaction): void;
  onDelete(type: TransactionType, transaction: FinanceTransaction): void;
}

export function TransactionsScreen({
  document,
  onAdd,
  onEdit,
  onDelete
}: TransactionsScreenProps) {
  const [type, setType] = useState<"All" | TransactionType>("All");
  const defaultScope = travelMode(document.budget_settings).defaultReporting;
  const [scope, setScope] = useState<ReportingScope>(defaultScope);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [dateFilterMode, setDateFilterMode] = useState<"month" | "range">("month");
  const [month, setMonth] = useState(currentMonth);
  const [startMonth, setStartMonth] = useState(currentMonth);
  const [endMonth, setEndMonth] = useState(currentMonth);
  const [sortKey, setSortKey] = useState<"date" | "amount" | "category">("date");
  const [descending, setDescending] = useState(true);
  const headingId = useId();
  const rangeErrorId = useId();
  const labels = useMemo(() => categoryLabels(document, scope, ["Expense", "Income"]), [document, scope]);
  const categories = [...labels.names].sort((first, second) => first.localeCompare(second));
  const categoryFilter = labels.names.includes(category) ? category : "";
  const rangeStart = dateFilterMode === "month" ? month : startMonth;
  const rangeEnd = dateFilterMode === "month" ? month : endMonth;
  const selectedMonths = useMemo(() => {
    if (!rangeStart || !rangeEnd || rangeStart > rangeEnd) {
      return [];
    }
    const months: string[] = [];
    for (let selected = rangeStart; selected <= rangeEnd; selected = monthOffset(selected, 1)) {
      months.push(selected);
    }
    return months;
  }, [rangeStart, rangeEnd]);

  const transactions = useMemo(() => {
    const source = [
      ...document.expenses.map((transaction, index) => ({
        type: "Expense" as const, transaction, key: transaction.id ? `expense-id:${transaction.id}` : `expense-index:${index}`
      })),
      ...document.incomes.map((transaction, index) => ({
        type: "Income" as const, transaction, key: transaction.id ? `income-id:${transaction.id}` : `income-index:${index}`
      }))
    ];
    return source
      .filter((entry) => inScope(entry.transaction, scope))
      .filter((entry) => type === "All" || entry.type === type)
      .filter((entry) => !categoryFilter || labels.label(entry.transaction.category, scopeOf(entry.transaction)) === categoryFilter)
      .filter((entry) => (!rangeStart || entry.transaction.date.slice(0, 7) >= rangeStart)
        && (!rangeEnd || entry.transaction.date.slice(0, 7) <= rangeEnd))
      .filter((entry) => {
        const value = [
          entry.transaction.description,
          labels.label(entry.transaction.category, scopeOf(entry.transaction)),
          entry.transaction.date,
          entry.transaction.behavior_date ?? ""
        ].join(" ").toLocaleLowerCase();
        return value.includes(query.toLocaleLowerCase());
      })
      .sort((first, second) => {
        if (sortKey === "date") {
          const compared = first.transaction.date.localeCompare(second.transaction.date)
            || (first.transaction.behavior_date ?? "").localeCompare(second.transaction.behavior_date ?? "")
            || first.transaction.category.localeCompare(second.transaction.category);
          return descending ? -compared : compared;
        }
        const firstValue = sortKey === "category" ? labels.label(first.transaction.category, scopeOf(first.transaction)) : first.transaction.amount;
        const secondValue = sortKey === "category" ? labels.label(second.transaction.category, scopeOf(second.transaction)) : second.transaction.amount;
        const compared = typeof firstValue === "number" && typeof secondValue === "number"
          ? firstValue - secondValue
          : String(firstValue).localeCompare(String(secondValue));
        return descending ? -compared : compared;
      });
  }, [document, scope, labels, type, categoryFilter, query, rangeStart, rangeEnd, sortKey, descending]);

  const flexibleCosts = transactions
    .filter((entry) => entry.type === "Expense")
    .reduce((total, entry) => total + entry.transaction.amount, 0);
  const flexibleIncome = transactions
    .filter((entry) => entry.type === "Income")
    .reduce((total, entry) => total + entry.transaction.amount, 0);
  const recurringIncome = scope === "travel" ? 0 : selectedMonths.reduce((total, month) => total + getActiveMonthlyIncome(document, month), 0);
  const recurringCosts = scope === "travel" ? 0 : selectedMonths.reduce((total, month) => total + sumFixedCosts(document, month), 0);
  const totalIncome = recurringIncome + flexibleIncome;
  const totalCosts = flexibleCosts + recurringCosts;
  const totalIncomeDifference = totalIncome - totalCosts;
  const invalidRange = Boolean(rangeStart && rangeEnd && rangeStart > rangeEnd);
  const period = invalidRange ? "Invalid booking range"
    : rangeStart && rangeStart === rangeEnd ? displayMonth(rangeStart)
    : rangeStart && rangeEnd ? `${displayMonth(rangeStart)} – ${displayMonth(rangeEnd)}`
    : rangeStart ? `From ${displayMonth(rangeStart)}`
    : rangeEnd ? `Through ${displayMonth(rangeEnd)}` : "All booking dates";

  function toggleSort(next: typeof sortKey) {
    if (next === sortKey) {
      setDescending((value) => !value);
    } else {
      setSortKey(next);
      setDescending(true);
    }
  }

  function clearFilters() {
    setQuery("");
    setType("All");
    setScope(defaultScope);
    setCategory("");
    setDateFilterMode("range");
    setStartMonth("");
    setEndMonth("");
  }

  function sortHeading(key: typeof sortKey, label: string, className?: string) {
    const active = sortKey === key;
    const SortIcon = !active ? ArrowUpDown : descending ? ArrowDown : ArrowUp;
    return (
      <th role="columnheader" scope="col" className={className} aria-sort={active ? descending ? "descending" : "ascending" : undefined}>
        <button type="button" aria-description="Sortable" onClick={() => toggleSort(key)}>
          {label}<SortIcon className="ledger-icon" aria-hidden="true" />
        </button>
      </th>
    );
  }

  return (
    <div className="page ledger-page ledger-transactions">
      <PageHeader
        title="Transactions"
        description="Search, refine, and correct every income and expense without losing its original data."
        action={
          <>
            <Button type="button" variant="secondary" onClick={() => onAdd("Income")}><ArrowUpRight className="ledger-icon" aria-hidden="true" /> Income</Button>
            <Button type="button" onClick={() => onAdd("Expense")}><Plus className="ledger-icon" aria-hidden="true" /> Expense</Button>
          </>
        }
      />

      <section className="ledger-grid ledger-tx-metrics" aria-label="Transaction totals">
        <Card className="ledger-tx-metric">
          <h2 className="ledger-label">Flexible costs</h2>
          <strong>{formatCurrency(flexibleCosts)}</strong>
          <small>{query || type !== "All" ? "Matching filters" : dateFilterMode === "month" ? `In ${displayMonth(month)}` : startMonth || endMonth ? "In selected months" : "Matching transactions"}</small>
        </Card>
        <Card className="ledger-tx-metric">
          <h2 className="ledger-label">Flexible income</h2>
          <strong className="ledger-tx-positive">{formatCurrency(flexibleIncome)}</strong>
          <small>Income in this view</small>
        </Card>
        <Card className="ledger-tx-metric">
          <h2 className="ledger-label">Total income − total costs</h2>
          <strong className={totalIncomeDifference < 0 ? "ledger-tx-negative" : "ledger-tx-positive"}>
            {formatCurrency(totalIncomeDifference)}
          </strong>
          <small>Total income minus total costs</small>
        </Card>
      </section>

      <Card className="ledger-tx-ledger" aria-labelledby={headingId}>
        <div className="ledger-heading ledger-tx-heading">
          <div>
            <h2 className="ledger-h2" id={headingId}>Transaction history</h2>
            <p className="ledger-muted" aria-live="polite">
              {period} · {transactions.length} {transactions.length === 1 ? "transaction" : "transactions"}
            </p>
          </div>
        </div>
        <div className={`ledger-tx-filters${dateFilterMode === "range" ? " ledger-tx-filters-range" : ""}`} role="group" aria-label="Transaction filters">
          <label className="ledger-field ledger-tx-find">
            <span className="ledger-label">Find a transaction</span>
            <span className="ledger-tx-search">
              <Search className="ledger-icon" aria-hidden="true" />
              <input className="ledger-control" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search description, category, or date" />
            </span>
          </label>
          <label className="ledger-field ledger-tx-type-filter">
            <span className="ledger-label">Type</span>
            <select className="ledger-control" value={type} onChange={(event) => setType(event.target.value as "All" | TransactionType)}>
              <option value="All">All types</option>
              <option value="Expense">Expenses</option>
              <option value="Income">Income</option>
            </select>
          </label>
          <div className="ledger-tx-scope-filter">
            <ScopeSelect label="Scope" ariaLabel="Transaction scope filter" value={scope} onChange={(value) => { setScope(value); setCategory(""); }} />
          </div>
          <label className="ledger-field ledger-tx-category-filter">
            <span className="ledger-label">Filter by category</span>
            <select className="ledger-control" value={categoryFilter} onChange={(event) => setCategory(event.target.value)}>
              <option value="">All categories</option>
              {categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
            </select>
          </label>
          <div className="ledger-tx-period">
            <span className="ledger-label">Booking period</span>
            <div className="ledger-tx-period-controls">
              <div className="ledger-segmented" role="group" aria-label="Transaction date filter">
                <button type="button" aria-pressed={dateFilterMode === "month"} onClick={() => setDateFilterMode("month")}>Month</button>
                <button type="button" aria-pressed={dateFilterMode === "range"} onClick={() => setDateFilterMode("range")}>Range</button>
              </div>
              {dateFilterMode === "month" ? (
                <div className="ledger-tx-month" role="group" aria-label="Transaction month navigation">
                  <button type="button" className="ledger-icon-btn" aria-label="Previous transaction month" title="Previous transaction month" onClick={() => setMonth(monthOffset(month, -1))}><ChevronLeft className="ledger-icon" aria-hidden="true" /></button>
                  <input className="ledger-control" aria-label="Transaction month" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
                  <button type="button" className="ledger-icon-btn" aria-label="Next transaction month" title="Next transaction month" onClick={() => setMonth(monthOffset(month, 1))}><ChevronRight className="ledger-icon" aria-hidden="true" /></button>
                </div>
              ) : (
                <div className="ledger-tx-range">
                  <label className="ledger-field"><span>From</span><input className="ledger-control" aria-label="Filter from booking month" type="month" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} /></label>
                  <label className="ledger-field"><span>To</span><input className="ledger-control" aria-label="Filter to booking month" aria-invalid={invalidRange || undefined} aria-describedby={invalidRange ? rangeErrorId : undefined} type="month" value={endMonth} onChange={(event) => setEndMonth(event.target.value)} /></label>
                </div>
              )}
            </div>
            {invalidRange && <small id={rangeErrorId} className="ledger-tx-negative">End month must be on or after start month.</small>}
          </div>
          <Button type="button" variant="secondary" className="ledger-tx-clear" onClick={clearFilters}>Clear filters</Button>
        </div>

        {transactions.length ? (
          <table className="ledger-tx-table" role="table" aria-labelledby={headingId}>
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader" className="ledger-tx-fixed-heading">Description</th>
                {sortHeading("category", "Category")}
                {sortHeading("date", "Date")}
                <th scope="col" role="columnheader" className="ledger-tx-fixed-heading">Type</th>
                {sortHeading("amount", "Amount", "ledger-tx-number")}
                <th scope="col" role="columnheader" className="ledger-tx-fixed-heading" aria-label="Actions" />
              </tr>
            </thead>
            <tbody role="rowgroup">
              {transactions.map(({ type: transactionType, transaction, key }) => {
                const expense = transactionType === "Expense";
                const owner = scopeOf(transaction);
                const TypeIcon = expense ? ArrowDownRight : ArrowUpRight;
                const CategoryIcon = (expense && categoryIcons.get(transaction.category)) || (expense ? ReceiptText : Briefcase);
                return (
                  <tr role="row" key={key}>
                    <th scope="row" role="rowheader" className="ledger-tx-name-cell">
                      <div className="ledger-tx-name">
                        <span className="ledger-tx-tile"><CategoryIcon className="ledger-icon" aria-hidden="true" /></span>
                        <div>
                          <span>{transaction.description || "—"}</span>
                          <small>{SCOPE_LABELS[owner]}</small>
                        </div>
                      </div>
                    </th>
                    <td role="cell" className="ledger-tx-category">{labels.label(transaction.category, owner)}</td>
                    <td role="cell" className="ledger-tx-booked">
                      <span className="ledger-tx-booked-label">Booked </span><time dateTime={transaction.date}>{transaction.date}</time>
                      {transaction.behavior_date && (
                        <div><span className="ledger-tx-deferred" title="Original spend date">
                          <Clock3 className="ledger-icon" aria-hidden="true" /><span>Spent {transaction.behavior_date}</span>
                        </span></div>
                      )}
                    </td>
                    <td role="cell" className="ledger-tx-type">
                      <span className={`ledger-tx-pill${expense ? "" : " ledger-tx-pill-income"}`}>
                        <TypeIcon className="ledger-icon" aria-hidden="true" />{transactionType}
                      </span>
                    </td>
                    <td role="cell" className={`ledger-tx-number${expense ? "" : " ledger-tx-positive"}`}>
                      {expense ? "−" : "+"}{formatCurrency(transaction.amount)}
                    </td>
                    <td role="cell" className="ledger-tx-action-cell">
                      <div className="ledger-tx-row-actions">
                        <button type="button" className="ledger-icon-btn" onClick={() => onEdit(transactionType, transaction)} aria-label="Edit transaction" title="Edit transaction">
                          <Pencil className="ledger-icon" aria-hidden="true" />
                        </button>
                        <button type="button" className="ledger-icon-btn ledger-tx-remove" onClick={() => onDelete(transactionType, transaction)} aria-label="Delete transaction" title="Delete transaction">
                          <Trash2 className="ledger-icon" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="ledger-tx-empty">
            <span className="ledger-tx-tile"><ReceiptText className="ledger-icon" aria-hidden="true" /></span>
            <h3 className="ledger-h3">No transactions match these filters</h3>
            <p className="ledger-muted">Try a different month or add a new income or expense.</p>
            <Button type="button" onClick={() => onAdd("Expense")}>Add a transaction</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
