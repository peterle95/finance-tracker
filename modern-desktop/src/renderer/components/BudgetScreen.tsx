import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDownRight, ArrowUpRight, Briefcase, ChevronLeft, ChevronRight, HandCoins, Pencil, Plus, Trash2, WalletCards, X } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  cloneDocument,
  currentMonth,
  dailyBudgetOverview,
  formatCurrency,
  getActiveFixedCosts,
  getMonthlyIncomeSources,
  isoToday,
  monthOffset,
  monthTransactions,
  moneyLentFromLoans,
  netWorth,
  rawNetAvailableForSpending,
  roundCurrency
} from "../../shared/finance";
import { DEFAULT_BEHAVIOR_SETTINGS, type DefaultBehaviorSettings } from "../../shared/behavior-settings";
import { categoryLabels, inScope, scopeOf, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { BudgetSettings, FinanceDocument, FixedCost, IncomeSource, Loan, ReportingScope } from "../../shared/types";
import { DEFAULT_RANGE_SETTINGS, type DefaultRangeSettings } from "../../shared/range-settings";
import { Button, Card, PageHeader, ScopeSelect } from "./ui";
import { BudgetDepletionChart } from "./BudgetDepletionChart";
import { LoanEditor } from "./LoanEditor";
import "./BudgetScreen.css";

interface BudgetScreenProps {
  document: FinanceDocument;
  defaultRanges?: DefaultRangeSettings;
  defaultBehaviors?: DefaultBehaviorSettings;
  onSave(document: FinanceDocument): void | boolean | Promise<void | boolean>;
}

const emptyIncome = (): IncomeSource => ({
  amount: 0,
  description: "",
  start_date: isoToday(),
  end_date: null
});

const emptyCost = (): FixedCost => ({
  amount: 0,
  description: "",
  desc: "",
  start_date: isoToday(),
  end_date: null
});

const emptyLoan = () => ({ borrower: "", amount: "", description: "", date: isoToday() });

const budgetDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
const activityDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const activityMonth = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function formatBookingDate(value: string) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) ? activityDate.format(date) : value;
}

function BudgetMetric({ label, value, detail, tone }: {
  label: string;
  value: number;
  detail: string;
  tone?: "positive" | "negative";
}) {
  return <Card className="ledger-budget-metric">
    <div className="ledger-budget-metric-top">
      <h2 className="ledger-label">{label}</h2>
      <span className="ledger-budget-pill" data-tone={tone}>{detail}</span>
    </div>
    <strong className="ledger-budget-value">{formatCurrency(value)}</strong>
  </Card>;
}

function BudgetRow({ label, amount, total }: { label: string; amount: number; total?: boolean }) {
  return <div className="ledger-budget-summary-row" data-total={total || undefined}>
    <dt>{label}</dt><dd>{formatCurrency(amount)}</dd>
  </div>;
}

function BudgetItem({ icon, name, detail, amount, actions, editing, positive }: {
  icon: ReactNode;
  name: string;
  detail: ReactNode;
  amount: number;
  actions?: ReactNode;
  editing?: boolean;
  positive?: boolean;
}) {
  return <li className="ledger-budget-item" data-editing={editing || undefined}>
    <span className="ledger-budget-tile">{icon}</span>
    <div className="ledger-budget-item-name"><strong>{name}</strong><small>{detail}</small></div>
    <strong className="ledger-budget-item-amount" data-positive={positive || undefined}>{positive ? "+" : null}{formatCurrency(amount)}</strong>
    {actions ? <div className="ledger-budget-item-actions">{actions}</div> : null}
  </li>;
}

function BudgetActivity({ document, month }: { document: FinanceDocument; month: string }) {
  const id = useId();
  const [scope, setScope] = useState<ReportingScope>(() => travelMode(document.budget_settings).defaultReporting);
  const activity = useMemo(() => {
    const labels = categoryLabels(document, scope, ["Expense", "Income"]);
    return (["Income", "Expense"] as const).flatMap((type) =>
      monthTransactions(document, type, month).filter((entry) => inScope(entry, scope)).map((entry) => ({
        entry, type, label: labels.label(entry.category, scopeOf(entry))
      }))
    ).sort((first, second) => second.entry.date.localeCompare(first.entry.date));
  }, [document, month, scope]);
  const selectedDate = new Date(`${month}-01T12:00:00Z`);
  const selectedMonth = Number.isFinite(selectedDate.getTime()) ? activityMonth.format(selectedDate) : month;
  const selectedScope = scope === "all" ? "All activity" : `${SCOPE_LABELS[scope]} activity`;

  function activityList(entries: typeof activity) {
    return <ol className="ledger-budget-items" role="list">
      {entries.map(({ entry, type, label }, index) => {
        const Icon = type === "Income" ? ArrowUpRight : ArrowDownRight;
        const amount = type === "Income" ? entry.amount : -entry.amount;
        return <BudgetItem key={`${type}-${entry.id ?? index}-${entry.date}-${index}`} icon={<Icon className="ledger-icon" aria-hidden />}
          name={entry.description || label} amount={amount} positive={amount > 0}
          detail={<>{label} · <time dateTime={entry.date}>{formatBookingDate(entry.date)}</time>
            {scope === "all" && scopeOf(entry) === "travel" && label === entry.category && label !== "Travel" ? " · Travel" : null}
            {entry.behavior_date && entry.behavior_date !== entry.date ? <> · Spent <time dateTime={entry.behavior_date}>{formatBookingDate(entry.behavior_date)}</time></> : null}
          </>} />;
      })}
    </ol>;
  }

  return <Card className="ledger-budget-activity" aria-labelledby={`${id}-activity`}>
    <Dialog.Root>
      <div className="ledger-heading">
        <h2 className="ledger-h2" id={`${id}-activity`}>Budget activity</h2>
        <Dialog.Trigger asChild><Button type="button" variant="secondary" disabled={!activity.length}>View all</Button></Dialog.Trigger>
      </div>
      <div className="ledger-budget-activity-controls">
        <p className="ledger-muted">The activity filter does not change your plan.</p>
        <ScopeSelect label="Scope" ariaLabel="Budget activity scope" value={scope} onChange={setScope} />
      </div>
      {activity.length ? activityList(activity.slice(0, 3)) : <p className="ledger-budget-empty">No transactions in this view.</p>}
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
        <Dialog.Content className="dialog-content ledger-dialog ledger-budget ledger-budget-activity-dialog">
          <div className="ledger-dialog-heading">
            <div>
              <Dialog.Title>Budget activity</Dialog.Title>
              <Dialog.Description className="ledger-description">{selectedMonth} · {selectedScope}</Dialog.Description>
            </div>
            <Dialog.Close asChild><Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Close budget activity"><X className="ledger-icon" aria-hidden /></Button></Dialog.Close>
          </div>
          {activityList(activity)}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </Card>;
}

export function BudgetScreen({ document, defaultRanges = DEFAULT_RANGE_SETTINGS, defaultBehaviors = DEFAULT_BEHAVIOR_SETTINGS, onSave }: BudgetScreenProps) {
  const now = new Date();
  const localBudgetDay = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const localBudgetMonth = currentMonth(localBudgetDay);
  const [month, setMonth] = useState(localBudgetMonth);
  const settings = document.budget_settings;
  const [includeCarryover, setIncludeCarryover] = useState(defaultBehaviors.includeNegativeCarryover);
  const [carryoverMonths, setCarryoverMonths] = useState(defaultRanges.carryoverMonths);
  const [incomeDraft, setIncomeDraft] = useState<IncomeSource>(emptyIncome);
  const [costDraft, setCostDraft] = useState<FixedCost>(emptyCost);
  const [loanDraft, setLoanDraft] = useState(emptyLoan);
  const [editingLoan, setEditingLoan] = useState<Loan | null>(null);
  const [editingCostIndex, setEditingCostIndex] = useState<number | null>(null);
  const [showFinishedCosts, setShowFinishedCosts] = useState(false);
  const [balanceView, setBalanceView] = useState<"income" | "costs" | null>(null);
  const [balancesOpen, setBalancesOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [balanceSaveFailed, setBalanceSaveFailed] = useState(false);
  const [costSaveError, setCostSaveError] = useState("");
  const savePending = useRef(false);
  const balancesTrigger = useRef<HTMLButtonElement>(null);
  const balanceForm = useRef<HTMLFormElement>(null);
  const recurringName = useRef<HTMLInputElement>(null);
  const recurringSwitch = useRef<HTMLDivElement>(null);
  const focusCostForm = useRef(false);
  const budgetId = useId();
  const today = isoToday(now);
  const incomeSources = getMonthlyIncomeSources(document, month);
  const fixedCosts = getActiveFixedCosts(document, month);
  const costsWithIndexes = (settings.fixed_costs ?? []).map((cost, index) => ({ cost, index }));
  const ongoingCosts = costsWithIndexes.filter(({ cost }) => !cost.end_date || cost.end_date >= today);
  const finishedCosts = costsWithIndexes.filter(({ cost }) => Boolean(cost.end_date && cost.end_date < today));
  const displayedCosts = showFinishedCosts ? [...ongoingCosts, ...finishedCosts] : ongoingCosts;
  const visibleOverview = dailyBudgetOverview(document, month, includeCarryover, localBudgetDay, "transaction", carryoverMonths);
  const carryoverLabel = visibleOverview.carryover > 0 ? "Surplus carryover" : visibleOverview.carryover < 0 ? "Deficit carryover" : "Net carryover";
  const balances = [
    { name: "Bank", field: "bank", amount: settings.bank_account_balance ?? 0 },
    { name: "Wallet", field: "wallet", amount: settings.wallet_balance ?? 0 },
    { name: "Savings", field: "savings", amount: settings.savings_balance ?? 0 },
    { name: "Investments", field: "investments", amount: settings.investment_balance ?? 0 },
    { name: "Money lent / owed", field: "moneyLent", amount: settings.money_lent_balance ?? 0 }
  ];
  const hasLoans = Boolean(settings.loans?.length);

  useLayoutEffect(() => {
    if (balanceView === "costs" && focusCostForm.current) {
      focusCostForm.current = false;
      recurringName.current?.focus();
    }
  }, [balanceView]);

  function openCostForm() {
    if (recurringName.current) recurringName.current.focus();
    else focusCostForm.current = true;
    setBalanceView("costs");
  }

  function openBalances(event: MouseEvent<HTMLButtonElement>) {
    balancesTrigger.current = event.currentTarget;
    setBalanceSaveFailed(false);
    setBalancesOpen(true);
  }

  async function updateSettings(update: (next: BudgetSettings) => void) {
    if (savePending.current) return false;
    savePending.current = true;
    setSaving(true);
    try {
      const next = cloneDocument(document);
      update(next.budget_settings);
      return (await onSave(next)) !== false;
    } catch {
      return false;
    } finally {
      savePending.current = false;
      setSaving(false);
    }
  }

  async function saveBalances(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savePending.current) return;
    const form = new FormData(event.currentTarget);
    setBalanceSaveFailed(false);
    const saved = await updateSettings((next) => {
      next.bank_account_balance = roundCurrency(Number(form.get("bank") ?? 0));
      next.wallet_balance = roundCurrency(Number(form.get("wallet") ?? 0));
      next.savings_balance = roundCurrency(Number(form.get("savings") ?? 0));
      next.investment_balance = roundCurrency(Number(form.get("investments") ?? 0));
      if (!(next.loans ?? []).length) {
        next.money_lent_balance = roundCurrency(Number(form.get("moneyLent") ?? 0));
      }
      next.daily_savings_goal = roundCurrency(Number(form.get("dailySavings") ?? 0));
    });
    if (saved) setBalancesOpen(false);
    else setBalanceSaveFailed(true);
  }

  function addIncome(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savePending.current || !incomeDraft.description || incomeDraft.amount <= 0) {
      return;
    }
    void updateSettings((next) => {
      const existing = Array.isArray(next.monthly_income)
        ? next.monthly_income
        : typeof next.monthly_income === "number"
          ? [{
            amount: next.monthly_income,
            description: "Base Income",
            start_date: "2000-01-01",
            end_date: null
          }]
          : [];
      next.monthly_income = [...existing, incomeDraft];
    });
    setIncomeDraft(emptyIncome());
  }

  async function saveCost(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savePending.current || !costDraft.description || costDraft.amount <= 0) {
      return;
    }
    setCostSaveError("");
    const saved = await updateSettings((next) => {
      const cost = {
        ...costDraft,
        desc: costDraft.description
      };
      next.fixed_costs = editingCostIndex === null
        ? [...(next.fixed_costs ?? []), cost]
        : (next.fixed_costs ?? []).map((entry, index) => index === editingCostIndex ? cost : entry);
    });
    if (!saved) {
      setCostSaveError("Could not save the fixed cost. Your draft is still here.");
      return;
    }
    setCostDraft(emptyCost());
    setEditingCostIndex(null);
  }

  function editCost(cost: FixedCost, index: number) {
    setCostSaveError("");
    setEditingCostIndex(index);
    setCostDraft({
      ...cost,
      description: cost.description ?? cost.desc ?? "",
      desc: cost.desc ?? cost.description ?? ""
    });
  }

  function saveLoan(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = roundCurrency(Number(loanDraft.amount));
    if (savePending.current || !loanDraft.borrower || !Number.isFinite(amount) || amount === 0) {
      return;
    }
    const loan: Loan = {
      id: typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()),
      borrower: loanDraft.borrower,
      amount,
      description: loanDraft.description,
      date: loanDraft.date
    };
    void updateSettings((next) => {
      const loans = [...(next.loans ?? []), loan];
      next.loans = loans;
      next.money_lent_balance = moneyLentFromLoans(loans);
    });
    setLoanDraft(emptyLoan());
  }

  async function removeCost(index: number) {
    if (savePending.current) return;
    setCostSaveError("");
    const saved = await updateSettings((next) => {
      next.fixed_costs = (next.fixed_costs ?? []).filter((_entry, row) => row !== index);
    });
    if (!saved) {
      setCostSaveError("Could not remove the fixed cost. Try again.");
      return;
    }
    if (editingCostIndex === index) {
      setEditingCostIndex(null);
      setCostDraft(emptyCost());
    } else if (editingCostIndex !== null && editingCostIndex > index) {
      setEditingCostIndex(editingCostIndex - 1);
    }
  }

  function saveLoanChanges(loan: Loan) {
    updateSettings((next) => {
      const loans = (next.loans ?? []).map((entry) => entry.id === loan.id ? loan : entry);
      next.loans = loans;
      next.money_lent_balance = moneyLentFromLoans(loans);
    });
    setEditingLoan(null);
  }

  function markLoanReturned(loan: Loan) {
    updateSettings((next) => {
      const loans = (next.loans ?? []).filter((entry) => entry.id !== loan.id);
      next.loans = loans;
      next.money_lent_balance = moneyLentFromLoans(loans);
    });
    if (editingLoan?.id === loan.id) {
      setEditingLoan(null);
    }
  }

  const isIncomeView = balanceView === "income";
  const incomeList = Array.isArray(settings.monthly_income) ? settings.monthly_income : [];
  const costList = balanceView === "costs" ? displayedCosts : ongoingCosts.slice(0, 4);

  return (
    <div className="page ledger-page ledger-budget">
      <PageHeader title="Budget" description={budgetDate.format(now)} action={<>
        <div className="ledger-budget-month" role="group" aria-label="Budget month navigation">
          <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Previous month" onClick={() => setMonth(monthOffset(month, -1))}><ChevronLeft className="ledger-icon" aria-hidden /></Button>
          <input className="ledger-control" aria-label="Budget month" type="month" value={month} onChange={(event) => {
            if (event.target.value) setMonth(event.target.value);
          }} />
          <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Next month" onClick={() => setMonth(monthOffset(month, 1))}><ChevronRight className="ledger-icon" aria-hidden /></Button>
        </div>
        <Button type="button" aria-haspopup="dialog" data-budget-target="dailySavings" onClick={openBalances} disabled={saving}><Pencil className="ledger-icon" aria-hidden /> Edit plan</Button>
      </>} />

      <section className="ledger-grid ledger-grid-4 ledger-budget-metrics" aria-label="Monthly budget summary">
        <BudgetMetric label="Base income" value={visibleOverview.baseIncome} detail={`${incomeSources.length} ${incomeSources.length === 1 ? "source" : "sources"}`} />
        <BudgetMetric label="Fixed costs" value={visibleOverview.fixedCosts} detail={`${fixedCosts.length} active`} />
        <BudgetMetric label="Today's Target" value={visibleOverview.dailyTarget} detail={`${visibleOverview.daysRemaining} days left`} tone={visibleOverview.dailyTarget > 0 ? "positive" : undefined} />
        <BudgetMetric label="Flexible balance" value={visibleOverview.remainingBudget} detail={includeCarryover ? "Carryover included" : "No carryover"} tone={visibleOverview.remainingBudget < 0 ? "negative" : "positive"} />
      </section>

      <div className="ledger-grid ledger-budget-overview">
        <BudgetDepletionChart document={document} month={month} includeNegativeCarryover={includeCarryover} carryoverMonths={carryoverMonths} now={now} />
        <Card className="ledger-budget-plan" aria-labelledby={`${budgetId}-plan`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${budgetId}-plan`}>Monthly plan</h2>
            <span className="ledger-budget-pill">All accounts</span>
          </div>
          <dl className="ledger-budget-summary">
            <BudgetRow label="Base income" amount={visibleOverview.baseIncome} />
            <BudgetRow label="Flexible income" amount={visibleOverview.flexibleIncome} />
            <BudgetRow label="Fixed costs" amount={-visibleOverview.fixedCosts} />
            <BudgetRow label="Monthly savings target" amount={-visibleOverview.savingsGoal} />
            {includeCarryover ? <BudgetRow label={`${carryoverLabel} (${carryoverMonths} ${carryoverMonths === 1 ? "month" : "months"})`} amount={visibleOverview.carryover} /> : null}
            <BudgetRow label="Flexible budget" amount={rawNetAvailableForSpending(document, month) + visibleOverview.carryover} total />
            <BudgetRow label={month === localBudgetMonth ? "Spent this month" : "Spent in selected month"} amount={visibleOverview.spent} />
          </dl>
          <div className="ledger-budget-carry">
            <div className="ledger-check">
              <input id={`${budgetId}-carryover`} type="checkbox" checked={includeCarryover} onChange={(event) => setIncludeCarryover(event.target.checked)} />
              <span><label htmlFor={`${budgetId}-carryover`}>Include previous deficits</label>{" "}
                <label htmlFor={`${budgetId}-carryover`}>and surpluses</label></span>
            </div>
            {includeCarryover ? <label className="ledger-budget-lookback"><span>Months back</span><input className="ledger-control" aria-label="Carryover months" type="number" min="1" max="24" value={carryoverMonths} onChange={(event) => {
              const value = Number(event.target.value);
              setCarryoverMonths(Number.isFinite(value) ? Math.min(24, Math.max(1, Math.floor(value))) : 1);
            }} /></label> : null}
          </div>
        </Card>
      </div>

      <div className="ledger-grid ledger-grid-2 ledger-budget-lower">
        <Card aria-labelledby={`${budgetId}-recurring`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${budgetId}-recurring`}>Recurring items</h2>
            {balanceView ? <Button type="button" variant="secondary" onClick={() => {
              recurringSwitch.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
              setBalanceView(null);
            }}>Close fixed {isIncomeView ? "income" : "costs"}</Button>
              : <Button type="button" variant="secondary" onClick={openCostForm}><Plus className="ledger-icon" aria-hidden /> Add cost</Button>}
          </div>
          <div className="ledger-budget-switch">
            <div ref={recurringSwitch} className="ledger-segmented" role="group" aria-label="Recurring item type">
              <Button type="button" variant="ghost" aria-pressed={isIncomeView} onClick={() => setBalanceView("income")}>Fixed income</Button>
              <Button type="button" variant="ghost" aria-pressed={!isIncomeView} onClick={() => setBalanceView("costs")}>Fixed costs</Button>
            </div>
            {balanceView === "costs" && finishedCosts.length ? <Button type="button" variant="ghost" onClick={() => setShowFinishedCosts((value) => !value)}>
              {showFinishedCosts ? "Hide finished" : "Show finished (" + finishedCosts.length + ")"}
            </Button> : null}
          </div>
          {isIncomeView ? <>
            <h3 className="ledger-h3">Income sources</h3>
            {incomeList.length ? <ul className="ledger-budget-items">{incomeList.map((income, index) =>
              <BudgetItem key={income.description + index} icon={<Briefcase className="ledger-icon" aria-hidden />} name={income.description}
                detail={`${income.start_date} – ${income.end_date ?? "Ongoing"}`} amount={income.amount}
                actions={<Button type="button" variant="ghost" className="ledger-icon-btn ledger-budget-remove" aria-label="Remove income source" disabled={saving} onClick={() => updateSettings((next) => {
                  next.monthly_income = (Array.isArray(next.monthly_income) ? next.monthly_income : []).filter((_entry, row) => row !== index);
                })}><Trash2 className="ledger-icon" aria-hidden /></Button>} />
            )}</ul> : <p className="ledger-budget-empty">No recurring income sources yet.</p>}
            <form className="ledger-form ledger-budget-inline" onSubmit={addIncome}>
              <label className="ledger-field"><span>Description</span><input className="ledger-control" value={incomeDraft.description} onChange={(event) => setIncomeDraft({ ...incomeDraft, description: event.target.value })} placeholder="Description" /></label>
              <label className="ledger-field"><span>Amount</span><input className="ledger-control" value={incomeDraft.amount || ""} onChange={(event) => setIncomeDraft({ ...incomeDraft, amount: Number(event.target.value) })} type="number" step="0.01" placeholder="Amount" /></label>
              <label className="ledger-field"><span>Start date</span><input className="ledger-control" value={incomeDraft.start_date} onChange={(event) => setIncomeDraft({ ...incomeDraft, start_date: event.target.value })} type="date" /></label>
              <label className="ledger-field"><span>End date (optional)</span><input className="ledger-control" value={incomeDraft.end_date ?? ""} onChange={(event) => setIncomeDraft({ ...incomeDraft, end_date: event.target.value || null })} type="date" /></label>
              <div className="ledger-actions ledger-budget-form-actions"><Button type="submit" variant="secondary" disabled={saving}><Plus className="ledger-icon" aria-hidden /> Add</Button></div>
            </form>
          </> : <>
            {balanceView === "costs" ? <h3 className="ledger-h3">Recurring costs</h3> : null}
            {costSaveError ? <p role="alert" className="ledger-budget-save-error">{costSaveError}</p> : null}
            {costList.length ? <ul className="ledger-budget-items">{costList.map(({ cost, index }) => {
              const description = cost.description ?? cost.desc ?? "";
              return <BudgetItem key={description + index} icon={<WalletCards className="ledger-icon" aria-hidden />} name={description}
                detail={`${cost.start_date} – ${cost.end_date ?? "Ongoing"}`} amount={cost.amount} editing={!saving && editingCostIndex === index}
                actions={<>
                  <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label={"Edit fixed cost " + description} disabled={saving} onClick={() => {
                    editCost(cost, index);
                    openCostForm();
                  }}><Pencil className="ledger-icon" aria-hidden /></Button>
                  {balanceView === "costs" ? <Button type="button" variant="ghost" className="ledger-icon-btn ledger-budget-remove" aria-label="Remove fixed cost" disabled={saving} onClick={() => removeCost(index)}><Trash2 className="ledger-icon" aria-hidden /></Button> : null}
                </>} />;
            })}</ul> : <p className="ledger-budget-empty">{balanceView === "costs" && showFinishedCosts ? "No recurring costs yet." : "No ongoing recurring costs."}</p>}
            {balanceView === "costs" ? <form className="ledger-form ledger-budget-inline" onSubmit={saveCost}>
              <label className="ledger-field"><span>Description</span><input ref={recurringName} className="ledger-control" value={costDraft.description} onChange={(event) => setCostDraft({ ...costDraft, description: event.target.value, desc: event.target.value })} placeholder="Description" readOnly={saving} /></label>
              <label className="ledger-field"><span>Amount</span><input className="ledger-control" value={costDraft.amount || ""} onChange={(event) => setCostDraft({ ...costDraft, amount: Number(event.target.value) })} type="number" step="0.01" placeholder="Amount" readOnly={saving} /></label>
              <label className="ledger-field"><span>Start date</span><input className="ledger-control" value={costDraft.start_date} onChange={(event) => setCostDraft({ ...costDraft, start_date: event.target.value })} type="date" readOnly={saving} /></label>
              <label className="ledger-field"><span>End date (optional)</span><input className="ledger-control" value={costDraft.end_date ?? ""} onChange={(event) => setCostDraft({ ...costDraft, end_date: event.target.value || null })} type="date" readOnly={saving} /></label>
              <div className="ledger-actions ledger-budget-form-actions">
                {editingCostIndex !== null ? <Button type="button" variant="ghost" disabled={saving} onClick={() => {
                  setEditingCostIndex(null);
                  setCostDraft(emptyCost());
                  setCostSaveError("");
                }}>Cancel</Button> : null}
                <Button type="submit" variant="secondary" disabled={saving}>{editingCostIndex === null ? <><Plus className="ledger-icon" aria-hidden /> Add</> : "Save changes"}</Button>
              </div>
            </form> : null}
          </>}
        </Card>

        <Card aria-labelledby={`${budgetId}-balances`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${budgetId}-balances`}>Account balances</h2>
            <Button type="button" variant="secondary" aria-haspopup="dialog" data-budget-target="bank" onClick={openBalances} disabled={saving}>Edit balances</Button>
          </div>
          <dl className="ledger-budget-summary">
            {balances.map(({ field, name, amount }) => <BudgetRow key={field} label={name} amount={amount} />)}
            <BudgetRow label="Total balances" amount={netWorth(document)} total />
          </dl>
        </Card>
        <Card aria-labelledby={`${budgetId}-loans`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${budgetId}-loans`}>Money lent and owed</h2>
          </div>
          {hasLoans ? <ul className="ledger-budget-items">{settings.loans?.map((loan) => (
            <BudgetItem key={loan.id} icon={<HandCoins className="ledger-icon" aria-hidden />} name={loan.borrower}
              detail={loan.description || loan.date} amount={loan.amount} actions={<>
                <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label={"Modify loan for " + loan.borrower} aria-disabled={saving || undefined} onClick={() => {
                  if (!savePending.current) setEditingLoan(loan);
                }}><Pencil className="ledger-icon" aria-hidden /></Button>
                <Button type="button" variant="secondary" disabled={saving} onClick={() => markLoanReturned(loan)}>Returned</Button>
              </>} />
          ))}</ul> : <p className="ledger-budget-empty">No active loans.</p>}
          <form className="ledger-form ledger-budget-inline ledger-budget-add-loan" onSubmit={saveLoan}>
            <label className="ledger-field"><span>Borrower</span><input className="ledger-control" value={loanDraft.borrower} onChange={(event) => setLoanDraft({ ...loanDraft, borrower: event.target.value })} placeholder="Borrower" /></label>
            <label className="ledger-field"><span>Amount (negative if owed)</span><input className="ledger-control" value={loanDraft.amount} onChange={(event) => setLoanDraft({ ...loanDraft, amount: event.target.value })} type="number" step="0.01" placeholder="Amount (negative if owed)" /></label>
            <label className="ledger-field"><span>Description</span><input className="ledger-control" value={loanDraft.description} onChange={(event) => setLoanDraft({ ...loanDraft, description: event.target.value })} placeholder="Description" /></label>
            <label className="ledger-field"><span>Date</span><input className="ledger-control" value={loanDraft.date} onChange={(event) => setLoanDraft({ ...loanDraft, date: event.target.value })} type="date" /></label>
            <div className="ledger-actions ledger-budget-form-actions"><Button type="submit" variant="secondary" disabled={saving}><Plus className="ledger-icon" aria-hidden /> Add loan</Button></div>
          </form>
        </Card>
        <BudgetActivity document={document} month={month} />
      </div>

      <Dialog.Root open={balancesOpen} onOpenChange={(open) => {
        if (!savePending.current) setBalancesOpen(open);
      }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
          <Dialog.Content className="dialog-content ledger-dialog ledger-budget" onOpenAutoFocus={(event) => {
            const name = balancesTrigger.current?.dataset.budgetTarget;
            const field = name ? balanceForm.current?.elements.namedItem(name) : null;
            if (field instanceof HTMLInputElement) {
              event.preventDefault();
              field.focus();
            }
          }} onCloseAutoFocus={(event) => {
            event.preventDefault();
            balancesTrigger.current?.focus();
          }}>
            <div className="ledger-dialog-heading">
              <div>
                <Dialog.Title>Edit balances and savings</Dialog.Title>
                <Dialog.Description className="ledger-description">Update account balances and your daily savings goal for the monthly plan.</Dialog.Description>
              </div>
              <Dialog.Close asChild><Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Close balance editor" disabled={saving}><X className="ledger-icon" aria-hidden /></Button></Dialog.Close>
            </div>
            <form ref={balanceForm} className="ledger-form" onSubmit={saveBalances} aria-busy={saving}>
              <div className="ledger-fields">
                {balances.map(({ field, name, amount }) => <label key={field} className="ledger-field">
                  <span>{name}</span><input className="ledger-control" name={field} type="number" step="0.01" defaultValue={amount}
                    readOnly={saving} disabled={field === "moneyLent" && hasLoans} aria-describedby={field === "moneyLent" && hasLoans ? `${budgetId}-lending-help` : undefined} />
                  {field === "moneyLent" && hasLoans ? <small className="ledger-muted" id={`${budgetId}-lending-help`}>Calculated from active loan entries.</small> : null}
                </label>)}
                <label className="ledger-field"><span>Daily savings goal</span><input className="ledger-control" name="dailySavings" type="number" step="0.01" min="0" defaultValue={settings.daily_savings_goal ?? 0} readOnly={saving} /></label>
              </div>
              {balanceSaveFailed ? <p role="alert" className="ledger-budget-save-error">Could not save your balances. Your changes are still here. Try again.</p> : null}
              <div className="ledger-actions ledger-dialog-actions">
                <Dialog.Close asChild><Button type="button" variant="secondary" disabled={saving}>Cancel</Button></Dialog.Close>
                <Button type="submit" disabled={saving}>Save balances</Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <LoanEditor open={editingLoan !== null} loan={editingLoan} onOpenChange={(open) => { if (!open) setEditingLoan(null); }} onSave={saveLoanChanges} />
    </div>
  );
}
