import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { currentMonth, formatCurrency, getActiveMonthlyIncome, monthOffset, sumFixedCosts } from "../../shared/finance";
import { categoryLabels, inScope, scopeOf, travelMode } from "../../shared/travel-mode";
import type { FinanceDocument, FinanceTransaction, ReportingScope, TransactionType } from "../../shared/types";
import { Button, Card, EmptyState, PageHeader, ScopeSelect } from "./ui";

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
    const source: Array<{ type: TransactionType; transaction: FinanceTransaction }> = [
      ...document.expenses.map((transaction) => ({ type: "Expense" as const, transaction })),
      ...document.incomes.map((transaction) => ({ type: "Income" as const, transaction }))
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

  function toggleSort(next: typeof sortKey) {
    if (next === sortKey) {
      setDescending((value) => !value);
    } else {
      setSortKey(next);
      setDescending(true);
    }
  }

  return (
    <div className="page">
      <PageHeader
        eyebrow="Shared ledger"
        title="Transactions"
        description="Search, refine, and correct every income and expense without losing its original data."
        action={
          <div className="button-group">
            <Button variant="secondary" onClick={() => onAdd("Income")}><ArrowUpRight size={16} /> Income</Button>
            <Button onClick={() => onAdd("Expense")}><Plus size={16} /> Expense</Button>
          </div>
        }
      />

      <Card className="toolbar-card">
        <div className="toolbar transactions-toolbar">
          <label className="search-field">
            <Search size={17} />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search description, category, or date" />
          </label>
          <select value={type} onChange={(event) => setType(event.target.value as "All" | TransactionType)}>
            <option value="All">All types</option>
            <option value="Expense">Expenses</option>
            <option value="Income">Income</option>
          </select>
          <ScopeSelect ariaLabel="Transaction scope filter" value={scope} onChange={(value) => { setScope(value); setCategory(""); }} />
          <select aria-label="Filter by category" value={categoryFilter} onChange={(event) => setCategory(event.target.value)}>
            <option value="">All categories</option>
            {categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}
          </select>
          <div className="segmented-control" aria-label="Transaction date filter">
            <button className={dateFilterMode === "month" ? "selected" : ""} onClick={() => setDateFilterMode("month")}>Month</button>
            <button className={dateFilterMode === "range" ? "selected" : ""} onClick={() => setDateFilterMode("range")}>Range</button>
          </div>
          {dateFilterMode === "month" ? (
            <div className="budget-month-navigation" aria-label="Transaction month navigation">
              <Button type="button" variant="ghost" aria-label="Previous transaction month" onClick={() => setMonth(monthOffset(month, -1))}><ChevronLeft size={17} /></Button>
              <input aria-label="Transaction month" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
              <Button type="button" variant="ghost" aria-label="Next transaction month" onClick={() => setMonth(monthOffset(month, 1))}><ChevronRight size={17} /></Button>
            </div>
          ) : <>
            <input aria-label="Filter from booking month" type="month" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} />
            <input aria-label="Filter to booking month" type="month" value={endMonth} onChange={(event) => setEndMonth(event.target.value)} />
          </>}
          <Button variant="ghost" onClick={() => { setQuery(""); setType("All"); setScope(defaultScope); setCategory(""); setDateFilterMode("range"); setStartMonth(""); setEndMonth(""); }}>Clear filters</Button>
        </div>
      </Card>

      <Card className="transactions-summary">
        <div>
          <p className="eyebrow">Flexible costs</p>
          <strong>{formatCurrency(flexibleCosts)}</strong>
            <span>{query || type !== "All" ? "Matching filters" : dateFilterMode === "month" ? "In " + month : startMonth || endMonth ? "In selected months" : "Matching transactions"}</span>
        </div>
        <div>
          <p className="eyebrow">Total income − total costs</p>
          <strong className={totalIncomeDifference < 0 ? "amount-expense" : "amount-income"}>
            {formatCurrency(totalIncomeDifference)}
          </strong>
          <span>Total income minus total costs</span>
        </div>
      </Card>

      {transactions.length ? (
        <Card className="table-card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th><button onClick={() => toggleSort("date")}>Date</button></th>
                  <th><button onClick={() => toggleSort("category")}>Category</button></th>
                  <th>Description</th>
                  <th className="number"><button onClick={() => toggleSort("amount")}>Amount</button></th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {transactions.map(({ type: transactionType, transaction }, index) => (
                  <tr key={transaction.id ?? transaction.date + index}>
                    <td>
                      <span className={"type-pill " + (transactionType === "Expense" ? "expense" : "income")}>
                        {transactionType === "Expense" ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />}
                        {transactionType}
                      </span>
                    </td>
                    <td>{transaction.date}{transaction.behavior_date ? <span className="subtle-line">Spent {transaction.behavior_date}</span> : null}</td>
                    <td>{labels.label(transaction.category, scopeOf(transaction))}</td>
                    <td>{transaction.description || "—"}</td>
                    <td className={"number " + (transactionType === "Expense" ? "amount-expense" : "amount-income")}>
                      {transactionType === "Expense" ? "−" : "+"}{formatCurrency(transaction.amount)}
                    </td>
                    <td>
                      <div className="row-actions">
                        <button className="icon-button" onClick={() => onEdit(transactionType, transaction)} aria-label="Edit transaction">
                          <Pencil size={16} />
                        </button>
                        <button className="icon-button danger-icon" onClick={() => onDelete(transactionType, transaction)} aria-label="Delete transaction">
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <EmptyState
          title="No transactions match these filters"
          detail="Try a different month or add a new income or expense."
          action={<Button onClick={() => onAdd("Expense")}>Add a transaction</Button>}
        />
      )}
    </div>
  );
}
