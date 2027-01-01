import { ArrowDownRight, ArrowUpRight, Briefcase, Plus, ShoppingBag, ShoppingCart, TrainFront, TrendingDown, TrendingUp, Utensils } from "lucide-react";
import { useId, useState, type CSSProperties, type KeyboardEvent } from "react";
import { DEFAULT_BEHAVIOR_SETTINGS, type DefaultBehaviorSettings } from "../../shared/behavior-settings";
import {
  categoryTotals,
  computeNetAvailableForSpending,
  currentMonth,
  dailyBudgetOverview,
  formatCurrency,
  isoToday,
  monthDays,
  monthOffset,
  monthTransactions,
  netWorth,
  snapshots
} from "../../shared/finance";
import { DEFAULT_RANGE_SETTINGS, type DefaultRangeSettings } from "../../shared/range-settings";
import { categoryLabels, inScope, reportingDocument, scopeOf, travelMode } from "../../shared/travel-mode";
import type { FinanceDocument, ReportingScope, TransactionType } from "../../shared/types";
import { Button, Card, EmptyState, ScopeSelect } from "./ui";
import "./DashboardScreen.css";

const periods = [12, 6, 3, 1] as const;
type Period = (typeof periods)[number];
const periodLabel = { 12: "1Y", 6: "6M", 3: "3M", 1: "1M" };
const longDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const yearDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const shortMonth = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const longMonth = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const axisNumber = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 2 });
const percentage = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" });
const utcDate = (date: string) => new Date(`${date}T12:00:00Z`);
function activityDate(date: string, today: string) {
  const parsed = utcDate(date);
  if (!Number.isFinite(parsed.getTime()) || isoToday(parsed) !== date) return date;
  return (date.slice(0, 4) === today.slice(0, 4) ? shortDate : yearDate).format(parsed);
}

function PeriodPicker({ label, value, onChange }: { label: string; value: Period; onChange(period: Period): void }) {
  return (
    <div className="ledger-segmented ledger-dash-periods" role="group" aria-label={label}>
      {periods.map((period) => (
        <button key={period} type="button" aria-pressed={value === period} title={period === 1 ? "This month" : `Last ${period} months, including this month`}
          onClick={() => onChange(period)}>{periodLabel[period]}</button>
      ))}
    </div>
  );
}

function DashboardMetric({ label, value, detail, previous, comparison }: {
  label: string;
  value: number;
  detail: string;
  previous?: number;
  comparison: string;
}) {
  const delta = previous ? (value - previous) / Math.abs(previous) : 0;
  const Trend = delta < 0 ? TrendingDown : TrendingUp;
  return (
    <Card className="ledger-dash-metric" aria-label={label} title={detail}>
      <div className="ledger-dash-metric-top">
        <h2 className="ledger-label">{label}</h2>
        {Boolean(previous) && (
          <span className="ledger-dash-trend" data-direction={delta < 0 ? "down" : delta > 0 ? "up" : "flat"}
            title={`Compared with ${comparison}: ${formatCurrency(previous ?? 0)}`}>
            {delta !== 0 && <Trend className="ledger-icon" aria-hidden="true" />}
            {percentage.format(delta)}<span className="ledger-dash-sr"> compared with {comparison}</span>
          </span>
        )}
      </div>
      <strong className="ledger-dash-value">{formatCurrency(value)}</strong>
      <span className="ledger-dash-sr">{detail}</span>
    </Card>
  );
}

function chartGroups(document: FinanceDocument, month: string, period: Period) {
  const groups = Array.from({ length: period }, (_, i) => {
    const key = monthOffset(month, i + 1 - period);
    const date = utcDate(`${key}-01`);
    const expenses = monthTransactions(document, "Expense", key);
    const values = Array<number>(period === 12 ? 1 : 4).fill(0);
    for (const { date, amount } of expenses) {
      const week = period === 12 ? 0 : Math.max(0, Math.min(3, Math.floor((Number(date.slice(8, 10)) - 1) / 7)));
      values[week] += amount;
    }
    return {
      label: shortMonth.format(date),
      count: expenses.length,
      bars: values.map((value, week) => {
        const monthLabel = longMonth.format(date);
        const bucket = week === 3 ? "Days 22–end" : `Week ${week + 1}`;
        return {
          value,
          label: period === 12 ? monthLabel : `${monthLabel} · ${bucket}`,
          tooltip: period === 12 ? monthLabel : bucket
        };
      })
    };
  });
  return period === 1
    ? groups[0].bars.map((bar) => ({ label: bar.tooltip, count: groups[0].count, bars: [bar] }))
    : groups;
}

function SpendingBars({ document, month, period }: { document: FinanceDocument; month: string; period: Period }) {
  const [picked, setPicked] = useState<number>();
  const [hovered, setHovered] = useState<number>();
  const [focused, setFocused] = useState<number>();
  const groups = chartGroups(document, month, period);
  if (!groups.some(({ count }) => count)) return <p className="ledger-dash-empty">No spending in this period.</p>;

  const bars = groups.flatMap((group) => group.bars);
  const columns = groups[0].bars.length;
  const totals = groups.map((group) => Math.abs(group.bars.reduce((sum, bar) => sum + bar.value, 0)));
  const largest = totals.indexOf(Math.max(...totals)) * columns;
  const initial = largest + bars.slice(largest, largest + columns).reduce((last, { value }, index) => value !== 0 ? index : last, 0);
  const selected = picked ?? initial;
  const active = hovered ?? focused ?? selected;
  const selectedGroup = Math.floor(active / columns);
  const values = bars.map(({ value }) => value);
  const min = Math.min(0, ...values);
  const max = Math.max(0, ...values);
  const interval = (max - min || 1) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(interval));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor >= interval / magnitude) ?? 10) * magnitude;
  const first = Math.floor(min / step);
  const last = Math.max(first + 4, Math.ceil(max / step));
  const position = (value: number) => (value / step - first) / (last - first) * 100;
  const zero = position(0);
  const tipsLeft = active >= bars.length / 2;
  const tipPosition = (active + (tipsLeft ? 0.1 : 0.9)) / bars.length * 100;

  function navigateBars(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
    const index = buttons.findIndex((button) => button === event.target);
    if (index < 0) return;
    event.preventDefault();
    setHovered(undefined);
    buttons[(index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length]?.focus();
  }

  const plot = (
    <div className="ledger-dash-scroll-plot">
      <div className="ledger-dash-canvas" data-dense={period === 6} style={{ "--dash-columns": bars.length } as CSSProperties}>
        <div className="ledger-dash-plot" role="group" aria-label="Expenses by period, by transaction date"
          onKeyDown={navigateBars} onPointerLeave={() => setHovered(undefined)}>
          {Array.from({ length: last - first + 1 }, (_, index) => {
            const value = (first + index) * step;
            return (
              <div className="ledger-dash-axis-line" data-zero={first + index === 0} key={index} aria-hidden="true" style={{ bottom: `${position(value)}%` }}>
                <span>{Math.abs(value) >= 1_000 ? `${axisNumber.format(value / 1_000)}k` : axisNumber.format(value)}</span>
              </div>
            );
          })}
          {groups.map(({ label, bars }, group) => (
            <div className="ledger-dash-bar-group" data-highlight={group === selectedGroup} key={group}>
              {bars.map(({ value, label }, index) => {
                const id = group * columns + index;
                const endpoint = position(value);
                return (
                  <button type="button" className="ledger-dash-bar" aria-label={`${label}: ${formatCurrency(value)}`}
                    aria-pressed={selected === id} data-active={active === id} key={label}
                    style={{ "--dash-low": `${Math.min(endpoint, zero)}%`, "--dash-height": `${Math.abs(endpoint - zero)}%`, "--dash-end": `${endpoint}%` } as CSSProperties}
                    onPointerEnter={(event) => { if (event.pointerType !== "touch") setHovered(id); }}
                    onFocus={() => setFocused(id)} onBlur={() => setFocused(undefined)} onClick={() => setPicked(id)}>
                    <span className="ledger-dash-bar-fill" aria-hidden="true" />
                  </button>
                );
              })}
              <span className="ledger-dash-axis-label" data-alternate={period === 12 && group % 2 !== 0} aria-hidden="true">{label}</span>
            </div>
          ))}
          <div className="ledger-dash-tip ledger-dash-bar-tip" aria-hidden="true" data-flip={tipsLeft}
            style={{ left: `${tipPosition}%`, bottom: `${Math.min(72, Math.max(6, position(bars[active].value) - 9))}%` }}>
            {formatCurrency(bars[active].value)}<span>{bars[active].tooltip}</span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {period === 6 && (
        <select className="ledger-control ledger-dash-bar-picker" aria-label="Inspect spending bar" value={selected}
          onChange={(event) => setPicked(Number(event.target.value))}>
          {bars.map(({ label, value }, index) => <option key={label} value={index}>{label}: {formatCurrency(value)}</option>)}
        </select>
      )}
      {plot}
    </>
  );
}

function SpendingRing({ categories }: { categories: ReturnType<typeof categoryTotals> }) {
  const [picked, setPicked] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const gradient = useId();
  if (!categories.length) {
    return <div className="ledger-dash-empty"><h3 className="ledger-h3">No expenses yet</h3><p>Expense categories will appear here after your first entry.</p></div>;
  }

  const ranked = categories.slice(0, 5);
  const total = categories.reduce((sum, { value }) => sum + Math.max(0, value), 0);
  const rest = categories.slice(5).reduce((sum, { value }) => sum + Math.max(0, value), 0);
  const selected = ranked.some(({ name }) => name === picked) ? picked : ranked[0].name;
  const current = ranked.find(({ name }) => name === (hovered ?? focused ?? selected)) ?? ranked[0];
  const active = ranked.indexOf(current);
  const shade = (index: number) => index === active ? 0 : index === 0 ? active : index;
  let start = 0;

  return (
    <div className="ledger-dash-breakdown">
      <div className="ledger-dash-donut" aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <defs>
            <linearGradient id={gradient} x2=".14" y2="1"><stop stopColor="#ff9b0b" /><stop offset="1" stopColor="#ff7100" /></linearGradient>
          </defs>
          <circle className="ledger-dash-donut-base" cx="100" cy="100" r="84" strokeWidth="31" />
          {ranked.map(({ name, value }, i) => {
            const length = total ? Math.max(0, value) / total * 100 : 0;
            const offset = -start;
            start += length;
            return length > 0 && (
              <circle cx="100" cy="100" r="84" strokeWidth="31" pathLength="100" key={name}
                data-shade={shade(i)} stroke={i === active ? `url(#${gradient})` : undefined}
                strokeDasharray={`${length} 100`} strokeDashoffset={offset} />
            );
          })}
        </svg>
        <div className="ledger-dash-tip ledger-dash-ring-tip">{formatCurrency(current.value)}<span>{current.name}</span></div>
      </div>
      <ul className="ledger-dash-legend" role="list" aria-label="Top expense categories" onPointerLeave={() => setHovered(undefined)}>
        {ranked.map(({ name, value }, i) => (
          <li key={name}>
            <button type="button" aria-pressed={selected === name} data-shade={shade(i)}
              onPointerEnter={(event) => { if (event.pointerType !== "touch") setHovered(name); }}
              onFocus={() => setFocused(name)} onBlur={() => setFocused(undefined)} onClick={() => setPicked(name)}>
              <span>{name}</span><strong>{formatCurrency(value)}</strong>
            </button>
          </li>
        ))}
        {rest > 0 && <li className="ledger-dash-rest">Other categories: {formatCurrency(rest)}</li>}
      </ul>
      {categories.some(({ value }) => value < 0) && <p className="ledger-dash-ring-note">The ring shows positive category totals only.</p>}
    </div>
  );
}

const activityIcons: Record<string, typeof ArrowDownRight> = {
  groceries: ShoppingCart,
  dining: Utensils,
  transport: TrainFront,
  transportation: TrainFront,
  shopping: ShoppingBag,
  salary: Briefcase,
  freelance: Briefcase
};

export function DashboardScreen({
  document,
  defaultBehaviors = DEFAULT_BEHAVIOR_SETTINGS,
  defaultRanges = DEFAULT_RANGE_SETTINGS,
  activityScope,
  onAddTransaction,
  onNavigate
}: {
  document: FinanceDocument;
  defaultBehaviors?: DefaultBehaviorSettings;
  defaultRanges?: DefaultRangeSettings;
  activityScope?: ReportingScope;
  onAddTransaction(type: TransactionType): void;
  onNavigate?: (screen: "transactions" | "budget") => void;
}) {
  const now = new Date();
  const month = currentMonth(now);
  const today = isoToday(now);
  const [localScope, setScope] = useState<ReportingScope>(() => travelMode(document.budget_settings).defaultReporting);
  const [barPeriod, setBarPeriod] = useState<Period>(6);
  const [ringPeriod, setRingPeriod] = useState<Period>(1);
  const scope = activityScope ?? localScope;
  const scoped = reportingDocument(document, scope);
  const categories = categoryTotals(scoped, "Expense", monthOffset(month, 1 - ringPeriod), month, false);
  const labels = categoryLabels(document, scope, ["Expense", "Income"]);
  const recent = [...document.expenses, ...document.incomes]
    .filter((transaction) => inScope(transaction, scope))
    .sort((first, second) => second.date.localeCompare(first.date))
    .slice(0, 6);

  const available = computeNetAvailableForSpending(document, month);
  const includeCarryover = defaultBehaviors.includeNegativeCarryover;
  const daily = dailyBudgetOverview(document, month, includeCarryover, now, "transaction", defaultRanges.carryoverMonths);
  const previousMonth = monthOffset(month, -1);
  const previousThroughDay = Math.min(Number(today.slice(8, 10)), monthDays(previousMonth));
  const previousDate = `${previousMonth}-${String(previousThroughDay).padStart(2, "0")}`;
  const previous = dailyBudgetOverview(document, previousMonth, includeCarryover, utcDate(previousDate), "transaction", defaultRanges.carryoverMonths);
  const previousSnapshot = snapshots(document).filter((snapshot) => snapshot.date < `${month}-01`).at(-1);
  const currentNetWorth = netWorth(document);
  const remaining = Math.max(0, Math.min(100, available > 0 ? Math.round(daily.remainingBudget / available * 100) : 0));
  const comparisonMonth = longMonth.format(utcDate(`${previousMonth}-01`));
  const comparisonDate = activityDate(previousDate, today);
  const pace = [
    ["Flexible budget", formatCurrency(available)],
    ["Spent this month", formatCurrency(daily.spent)],
    ["Days remaining", daily.daysRemaining]
  ];

  return (
    <div className="page ledger-page ledger-dashboard">
      <header className="ledger-intro">
        <div>
          <h1 className="ledger-title" aria-label="Your money, clearly">Dashboard</h1>
          <p className="ledger-description"><time dateTime={today}>{longDate.format(now)}</time></p>
          <p className="ledger-dash-sr">A live view of the shared finance file and this month’s room to spend.</p>
        </div>
        <div className="ledger-actions">
          <Button type="button" variant="secondary" onClick={() => onAddTransaction("Income")}>
            <ArrowUpRight className="ledger-icon" aria-hidden="true" /> Add income
          </Button>
          <Button type="button" onClick={() => onAddTransaction("Expense")}>
            <Plus className="ledger-icon" aria-hidden="true" /> Add expense
          </Button>
        </div>
      </header>

      <section className="ledger-grid ledger-grid-4 ledger-dash-metrics" aria-label="Monthly financial summary">
        <DashboardMetric label="Net worth" value={currentNetWorth} detail="Across all tracked balances"
          previous={previousSnapshot?.net_worth} comparison={previousSnapshot ? activityDate(previousSnapshot.date, today) : ""} />
        <DashboardMetric label="Flexible budget" value={available} detail="After recurring costs and savings"
          previous={computeNetAvailableForSpending(document, previousMonth)} comparison={comparisonMonth} />
        <DashboardMetric label="Today's Target" value={daily.dailyTarget} detail={`${daily.daysRemaining} days remaining`}
          previous={previous.dailyTarget} comparison={comparisonDate} />
        <DashboardMetric label="Flexible balance" value={daily.remainingBudget}
          detail={includeCarryover ? "After fixed costs, savings, and carryover" : "After fixed costs and savings"}
          previous={previous.remainingBudget} comparison={comparisonDate} />
      </section>

      <div className="ledger-grid ledger-dash-charts">
        <Card className="ledger-dash-chart-card ledger-dash-spending-card">
          <div className="ledger-heading">
            <h2 className="ledger-h2">Spending overview</h2>
            <PeriodPicker label="Spending period" value={barPeriod} onChange={setBarPeriod} />
          </div>
          <SpendingBars key={`${scope}-${barPeriod}`} document={scoped} month={month} period={barPeriod} />
        </Card>
        <Card className="ledger-dash-chart-card">
          <div className="ledger-heading">
            <h2 className="ledger-h2">Top spending</h2>
            <PeriodPicker label="Category period" value={ringPeriod} onChange={setRingPeriod} />
          </div>
          {activityScope === undefined && (
            <div className="ledger-dash-fallback-scope"><ScopeSelect label="Dashboard activity scope" value={scope} onChange={setScope} /></div>
          )}
          <SpendingRing key={`${scope}-${ringPeriod}`} categories={categories} />
        </Card>
      </div>

      <div className="ledger-grid ledger-grid-2 ledger-dash-lower">
        <Card>
          <div className="ledger-heading">
            <h2 className="ledger-h2">Recent transactions</h2>
            <span className="ledger-dash-sr">Latest activity</span>
            {onNavigate && <Button type="button" variant="secondary" className="ledger-dash-small" onClick={() => onNavigate("transactions")}>View all</Button>}
          </div>
          {recent.length ? (
            <ol className="ledger-dash-list" role="list">
              {recent.map((transaction, index) => {
                const expense = document.expenses.includes(transaction);
                const category = scopeOf(transaction);
                const label = labels.label(transaction.category, category);
                const Icon = (Object.hasOwn(activityIcons, transaction.category.toLowerCase()) && activityIcons[transaction.category.toLowerCase()]) || (expense ? ArrowDownRight : ArrowUpRight);
                const signedAmount = expense ? -transaction.amount : transaction.amount;
                return (
                  <li className="ledger-dash-entry" key={`${expense}-${category}-${transaction.id ?? index}-${transaction.date}`}>
                    <span className="ledger-dash-tile"><Icon className="ledger-icon" aria-hidden="true" /></span>
                    <div className="ledger-dash-entry-description">
                      <strong>{transaction.description || label}</strong>
                      <small>
                        {label} · <time dateTime={transaction.date} title={transaction.date}>{activityDate(transaction.date, today)}</time>
                        {category === "travel" && label === transaction.category && label !== "Travel" ? " · Travel" : null}
                        {transaction.behavior_date && transaction.behavior_date !== transaction.date && (
                          <> · Spent <time dateTime={transaction.behavior_date} title={transaction.behavior_date}>{activityDate(transaction.behavior_date, today)}</time></>
                        )}
                      </small>
                    </div>
                    <strong className="ledger-dash-entry-amount" data-income={signedAmount > 0}>
                      {signedAmount < 0 || (expense && signedAmount === 0) ? "−" : "+"}{formatCurrency(Math.abs(signedAmount))}
                    </strong>
                  </li>
                );
              })}
            </ol>
          ) : (
            <EmptyState
              title="Start with your first transaction"
              detail="Income and expenses added here are immediately saved into the selected JSON file."
              action={<Button type="button" onClick={() => onAddTransaction("Expense")}>Add an expense</Button>}
            />
          )}
        </Card>
        <Card>
          <div className="ledger-heading">
            <h2 className="ledger-h2">Spending pace</h2>
            {onNavigate && <Button type="button" variant="secondary" className="ledger-dash-small" onClick={() => onNavigate("budget")}>View budget</Button>}
          </div>
          <div className="ledger-dash-pace">
            <h3 className="ledger-h3">{daily.remainingBudget > 0 ? "You are in control" : "Time to reset the pace"}</h3>
            <div className="ledger-dash-pace-amount">
              <strong>{formatCurrency(Math.abs(daily.remainingBudget))} {daily.remainingBudget < 0 ? "over" : "left"}</strong>
              <span>{remaining}% remaining</span>
            </div>
            <div className="ledger-dash-track" role="progressbar" aria-label="Budget remaining" aria-valuenow={remaining}>
              <span style={{ width: `${remaining}%` }} />
            </div>
            <p className="ledger-muted">
              {daily.remainingBudget > 0
                ? `You can spend up to ${formatCurrency(daily.dailyTarget)} each remaining day, including today.`
                : "Your flexible budget is depleted. Keep upcoming spending at zero to avoid widening the deficit."}
            </p>
          </div>
          <dl className="ledger-dash-pace-rows">
            {pace.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
          </dl>
        </Card>
      </div>
    </div>
  );
}
