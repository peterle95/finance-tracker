import {
  ArrowUpRight, Briefcase, CalendarDays, ChevronLeft, ChevronRight, Download, PieChart as PieChartIcon,
  Plane, ReceiptText, ShoppingBag, ShoppingCart, TrainFront, TrendingDown, TrendingUp, Utensils, WalletCards,
  type LucideIcon
} from "lucide-react";
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { DEFAULT_BEHAVIOR_SETTINGS, type DefaultBehaviorSettings } from "../../shared/behavior-settings";
import {
  categoryTotals,
  currentMonth,
  dayOfWeekHeatmap,
  formatCurrency,
  historicalBreakdown,
  historicalTotals,
  monthOffset,
  monthTransactions,
  spendingPace
} from "../../shared/finance";
import { DEFAULT_RANGE_SETTINGS, type DefaultRangeSettings } from "../../shared/range-settings";
import { reportingDocument, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { HistoricalBreakdownMode, TransactionDateBasis } from "../../shared/finance";
import type { FinanceDocument, ReportingScope, TransactionType } from "../../shared/types";
import { tooltipStyle, tooltipTextStyle } from "./chartStyles";
import { Button, Card, PageHeader, ScopeSelect } from "./ui";
import "./ReportsScreen.css";

const COLORS = ["var(--orange)", "var(--axis)", "#b98053", "#7d9084", "#a48098", "#8191a9", "#bd9676"];
const DONUT_COLORS = ["var(--bar-end)", "var(--bar)", "var(--edge)", "var(--line)", "var(--active)", "var(--chip)"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const VIEWS = [
  ["pie", "Breakdown"],
  ["history", "History"],
  ["line", "Categories"],
  ["heatmap", "Weekdays"],
  ["pace", "Pace"]
] as const;
const CATEGORY_ICONS = new Map<string, LucideIcon>([
  ["groceries", ShoppingCart], ["dining", Utensils], ["transport", TrainFront], ["shopping", ShoppingBag],
  ["travel", Plane], ["base income", Briefcase], ["fixed costs", WalletCards]
]);
const PERCENT = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1 });
const MONTH_LABEL = new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" });
const COMPACT_EURO = new Intl.NumberFormat("en", { style: "currency", currency: "EUR", notation: "compact" });

type ChartKind = (typeof VIEWS)[number][0];
type HistoryMode = "total" | HistoricalBreakdownMode;
type HistoryDisplay = "value" | "percentage";
type Series = { name: string; color: string };
type ChartRow = Record<string, string | number> & { month: string };

function monthLabel(month: string) {
  const date = new Date(month + "-01T00:00:00Z");
  return Number.isNaN(date.getTime()) ? month : MONTH_LABEL.format(date);
}

function ReportHeading({ title, detail, end }: { title: string; detail: string; end?: ReactNode }) {
  return <div className="ledger-heading">
    <div><h2 className="ledger-h2">{title}</h2><p className="ledger-report-sub">{detail}</p></div>
    {end}
  </div>;
}

function ReportMetric({ label, value, icon: Icon }: { label: string; value: string; icon: LucideIcon }) {
  return <Card className="ledger-report-metric">
    <div className="ledger-report-metric-top"><h2 className="ledger-label">{label}</h2><Icon className="ledger-icon" aria-hidden /></div>
    <strong className="ledger-report-value">{value}</strong>
  </Card>;
}

function BreakdownReport({
  data, type, transactionCount
}: {
  data: { name: string; value: number }[];
  type: TransactionType;
  transactionCount: number;
}) {
  const gradient = useId();
  const [picked, setPicked] = useState<string>();
  const [preview, setPreview] = useState<string>();
  const active = data.find((entry) => entry.name === (preview ?? picked)) ?? data[0];
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  const ringTotal = data.reduce((sum, entry) => sum + Math.max(0, entry.value), 0);
  const label = type === "Expense" ? "Total expenses" : "Total income";
  const share = (value: number) => total ? value / total : 0;
  let offset = 0;

  if (!active) {
    return <Card>
      <ReportHeading title={`${type} by category`} detail="Share of the selected total" />
      <p className="ledger-report-empty">No data for this range.</p>
    </Card>;
  }

  return <>
    <section className="ledger-grid ledger-report-metrics" aria-label="Period summary">
      <ReportMetric label={label} value={formatCurrency(total)} icon={type === "Expense" ? WalletCards : ArrowUpRight} />
      <ReportMetric label="Largest category" value={formatCurrency(data[0].value)} icon={PieChartIcon} />
      <ReportMetric label="Transactions" value={String(transactionCount)} icon={ReceiptText} />
    </section>
    <div className="ledger-grid ledger-report-pair" onMouseLeave={() => setPreview(undefined)}>
      <Card>
        <ReportHeading title={`${type} by category`} detail="Share of the selected total"
          end={<span className="ledger-report-chip">{data.length} {data.length === 1 ? "category" : "categories"}</span>} />
        <div className="ledger-report-donut">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <defs><linearGradient id={gradient} x2=".15" y2="1"><stop stopColor="#ff9b0b" /><stop offset="1" stopColor="#ff7100" /></linearGradient></defs>
            <circle cx="100" cy="100" r="82" stroke="var(--chip)" strokeWidth="26" fill="none" />
            {data.map(({ name, value }, index) => {
              const length = ringTotal ? Math.max(0, value) / ringTotal * 100 : 0;
              const start = offset;
              offset += length;
              return length > 0 ? <circle key={name}
                cx="100" cy="100" r="82" fill="none" strokeWidth="26" pathLength="100"
                stroke={name === active.name ? `url(#${gradient})` : DONUT_COLORS[index % DONUT_COLORS.length]}
                strokeDasharray={`${length} 100`} strokeDashoffset={-start} pointerEvents="visibleStroke"
                onMouseEnter={() => setPreview(name)} onClick={() => setPicked(name)} /> : null;
            })}
          </svg>
          <div className="ledger-report-donut-center"><span className="ledger-label">{label}</span><strong className="ledger-report-value">{formatCurrency(total)}</strong></div>
        </div>
        <p className="ledger-report-detail">{active.name} · <strong>{formatCurrency(active.value)}</strong> · {PERCENT.format(share(active.value))} of total</p>
      </Card>
      <Card>
        <ReportHeading title="Category totals" detail="Select a category to highlight its share." />
        <div className="ledger-report-ranking" role="group" aria-label="Category totals">
          <div className="ledger-report-rank-header ledger-label" aria-hidden="true">
            <span>Category</span><span>Amount</span><span>Share</span>
          </div>
          {data.map(({ name, value }, index) => {
            const Icon = CATEGORY_ICONS.get(name.replace(/ \((Home|Travel)\)$/, "").toLowerCase()) ?? ReceiptText;
            const highlighted = active.name === name;
            return <button key={name} type="button" className="ledger-report-rank" aria-pressed={highlighted}
              onMouseEnter={() => setPreview(name)} onMouseLeave={() => setPreview(undefined)}
              onFocus={() => setPreview(name)} onBlur={() => setPreview(undefined)} onClick={() => setPicked(name)}
            >
              <span className="ledger-report-tile"><Icon className="ledger-icon" aria-hidden /></span>
              {name}
              <strong>{formatCurrency(value)}</strong>
              <span className="ledger-report-share">{PERCENT.format(share(value))}</span>
              <span className="ledger-report-rank-track" aria-hidden="true"><i style={{
                inlineSize: `${Math.min(100, Math.max(0, share(value) * 100))}%`,
                background: highlighted ? "var(--ledger-accent)" : DONUT_COLORS[index % DONUT_COLORS.length]
              }} /></span>
            </button>;
          })}
        </div>
      </Card>
    </div>
  </>;
}

function ReportSeriesChart({
  title, detail, data, series, line = false, stack = false, trend = false,
  isPercent = false, showLabels = false, signColor
}: {
  title: string;
  detail: string;
  data: ChartRow[];
  series: Series[];
  line?: boolean;
  stack?: boolean;
  trend?: boolean;
  isPercent?: boolean;
  showLabels?: boolean;
  signColor?(value: number): string;
}) {
  const [picked, setPicked] = useState<string>();
  const [preview, setPreview] = useState<string>();
  const active = data.find((row) => row.month === (preview ?? picked)) ?? data.at(-1);
  const trendShown = trend && data.length > 1;
  const spansYears = data[0]?.month.slice(0, 4) !== data.at(-1)?.month.slice(0, 4);
  const valueLabel = (value: unknown) => isPercent ? Number(value).toFixed(1) + "%" : formatCurrency(Number(value));
  const axisLabel = (value: unknown) => isPercent ? Math.round(Number(value)) + "%" : COMPACT_EURO.format(Number(value));
  const barLabel = (value: unknown) => isPercent ? Math.round(Number(value)) + "%" : "€" + Math.round(Number(value));
  const minChartWidth = data.length * (showLabels ? Math.max(58, stack ? 58 : series.length * 52) : 34) + 52;
  return (
    <Card>
      <ReportHeading title={title} detail={detail}
        end={<span className="ledger-report-chip">{data.length} {data.length === 1 ? "month" : "months"}</span>} />
      {active && series.length ? <>
        <div className="ledger-report-keys" aria-label="Chart legend">
          {series.map((item) => <span key={item.name}><i style={{ background: item.color }} />{item.name}</span>)}
          {trendShown ? <span><i className="ledger-report-trend-key" />Trend</span> : null}
        </div>
        <div className="ledger-report-chart-scroll">
          <div className="ledger-report-chart" style={{ minInlineSize: minChartWidth }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: showLabels ? 18 : 8, right: 4, left: 0, bottom: 1 }}
                aria-label={title} accessibilityLayer
                onMouseMove={({ activeLabel }) => setPreview(typeof activeLabel === "string" ? activeLabel : undefined)}
                onMouseLeave={() => setPreview(undefined)}
                onClick={({ activeLabel }) => { if (typeof activeLabel === "string") setPicked(activeLabel); }}
              >
                <CartesianGrid vertical={false} stroke="var(--line)" />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "var(--axis)" }}
                  tickFormatter={(value: string) => spansYears ? monthLabel(value) : monthLabel(value).split(" ")[0]} />
                <YAxis width={48} tickLine={false} axisLine={false} tick={{ fill: "var(--axis)" }} tickFormatter={axisLabel} />
                <Tooltip
                  contentStyle={tooltipStyle} itemStyle={tooltipTextStyle} labelStyle={tooltipTextStyle}
                  cursor={{ fill: "var(--chip)", stroke: "var(--line)" }}
                  labelFormatter={(value) => monthLabel(String(value))}
                  formatter={valueLabel} isAnimationActive={false}
                />
                {signColor && !isPercent ? <ReferenceLine y={0} stroke="var(--axis)" /> : null}
                {series.map((item, index) => line ? (
                  <Line key={item.name} name={item.name} dataKey={"series" + index} type="monotone" stroke={item.color}
                    strokeWidth={2.5} dot={{ r: 3, fill: "var(--paper)" }} activeDot={{ r: 5 }} isAnimationActive={false} />
                ) : (
                  <Bar key={item.name} name={item.name} dataKey={"series" + index} stackId={stack ? "categories" : undefined}
                    radius={stack ? 0 : [5, 5, 2, 2]} fill={item.color} maxBarSize={36} isAnimationActive={false}>
                    {trend || signColor ? data.map((row) => <Cell key={row.month}
                      fill={signColor ? signColor(Number(row["series" + index])) : active.month === row.month ? "var(--orange)" : item.color} />) : null}
                    {showLabels ? <LabelList dataKey={"series" + index} position="top" fill="var(--soft)" formatter={barLabel} /> : null}
                  </Bar>
                ))}
                {trend ? <Line type="monotone" dataKey="Trend" stroke="var(--orange)" strokeWidth={2} strokeDasharray="5 5" dot={false} isAnimationActive={false} /> : null}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="ledger-report-detail-box">
          <b>{monthLabel(active.month)}</b>
          {series.map((item, index) => <span key={item.name}>{item.name} <strong>{valueLabel(active["series" + index])}</strong></span>)}
        </div>
        <details className="ledger-report-data">
          <summary tabIndex={0}>View chart data</summary>
          <div className="ledger-report-table" tabIndex={0} role="region" aria-label={`${title} chart data`}>
            <table aria-label={`${title} by month`}>
              <thead><tr><th scope="col">Month</th>{series.map((item) => <th key={item.name} scope="col">{item.name}</th>)}</tr></thead>
              <tbody>{data.map((row) => <tr key={row.month}><th scope="row">{monthLabel(row.month)}</th>
                {series.map((item, index) => <td key={item.name}>{valueLabel(row["series" + index])}</td>)}
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </> : <p className="ledger-report-empty">{line ? "No category trends for this range. Select categories and a valid period." : "No history data for this view."}</p>}
    </Card>
  );
}

function WeekdayReport({ data }: { data: { day: number; value: number }[] }) {
  const [picked, setPicked] = useState<number>();
  const [preview, setPreview] = useState<number>();
  const highest = data.reduce((max, entry) => entry.value > max.value ? entry : max, data[0]);
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  const active = data[preview ?? picked ?? highest.day];
  return <Card>
    <ReportHeading title="Spending by weekday" detail="More saturated tiles show higher total spending."
      end={<span className="ledger-report-chip">{formatCurrency(total)} total</span>} />
    <div className="ledger-report-week">
      {data.map(({ day, value }) => <button key={day} type="button" className="ledger-report-day"
        style={{ "--report-heat": `${Math.max(0, value) / Math.max(highest.value, 1) * 24}%` } as CSSProperties}
        aria-pressed={day === active.day}
        onFocus={() => setPreview(day)} onBlur={() => setPreview(undefined)}
        onMouseEnter={() => setPreview(day)} onMouseLeave={() => setPreview(undefined)} onClick={() => setPicked(day)}
      >
        <span>{DAYS[day]}</span><strong>{formatCurrency(value)}</strong>
      </button>)}
    </div>
    <div className="ledger-report-detail-box"><b>{DAYS[active.day]}</b><span><strong>{PERCENT.format(total ? active.value / total : 0)}</strong> of total spending</span></div>
  </Card>;
}

function trendValues(values: number[]): number[] {
  if (values.length < 2) {
    return values;
  }
  const averageX = (values.length - 1) / 2;
  const averageY = values.reduce((total, value) => total + value, 0) / values.length;
  const numerator = values.reduce((total, value, index) => total + (index - averageX) * (value - averageY), 0);
  const denominator = values.reduce((total, _value, index) => total + (index - averageX) ** 2, 0);
  const slope = denominator ? numerator / denominator : 0;
  return values.map((_value, index) => averageY + slope * (index - averageX));
}

function lineRows(
  document: FinanceDocument,
  start: string,
  end: string,
  categories: string[],
  dateBasis: TransactionDateBasis
) {
  const rows: ChartRow[] = [];
  let month = start;
  while (month <= end) {
    const row: ChartRow = { month };
    categories.forEach((category, index) => {
      row["series" + index] = monthTransactions(document, "Expense", month, dateBasis)
        .filter((transaction) => transaction.category === category)
        .reduce((total, transaction) => total + transaction.amount, 0);
    });
    rows.push(row);
    month = monthOffset(month, 1);
  }
  return rows;
}

export function ReportsScreen({
  document,
  defaultRanges = DEFAULT_RANGE_SETTINGS,
  defaultBehaviors = DEFAULT_BEHAVIOR_SETTINGS,
  onExport
}: {
  document: FinanceDocument;
  defaultRanges?: DefaultRangeSettings;
  defaultBehaviors?: DefaultBehaviorSettings;
  onExport(name: string, text: string): void;
}) {
  const [kind, setKind] = useState<ChartKind>(defaultBehaviors.reportView);
  const [scope, setScope] = useState<ReportingScope>(() => travelMode(document.budget_settings).defaultReporting);
  const [historyMode, setHistoryMode] = useState<HistoryMode>(defaultBehaviors.reportHistoryMode);
  const [includeRecurring, setIncludeRecurring] = useState(defaultBehaviors.reportIncludeRecurring);
  const labelRecurring = includeRecurring && (kind === "pie" || (kind === "history" && historyMode === "categories"));
  const scoped = useMemo(() => reportingDocument(document, scope, labelRecurring), [document, scope, labelRecurring]);
  const [type, setType] = useState<TransactionType>(defaultBehaviors.reportType);
  const [dateFilterMode, setDateFilterMode] = useState<"month" | "range">("month");
  const [month, setMonth] = useState(currentMonth());
  const [startMonth, setStartMonth] = useState(monthOffset(currentMonth(), -(defaultRanges.reportLineMonths - 1)));
  const [endMonth, setEndMonth] = useState(currentMonth());
  const [categorySelection, setCategorySelection] = useState<string[] | null>(null);
  const selectedCategories = categorySelection === null
    ? scoped.categories.Expense.slice(0, 3)
    : categorySelection.filter((category) => scoped.categories.Expense.includes(category));
  const rangeStart = dateFilterMode === "month" ? month : startMonth;
  const rangeEnd = dateFilterMode === "month" ? month : endMonth;
  const validRange = Boolean(rangeStart && rangeEnd && rangeStart <= rangeEnd);
  const historyMonths = !validRange ? 0 : dateFilterMode === "month" ? 1
    : (Number(rangeEnd.slice(0, 4)) - Number(rangeStart.slice(0, 4))) * 12 + Number(rangeEnd.slice(5)) - Number(rangeStart.slice(5)) + 1;
  const [dateBasis, setDateBasis] = useState<TransactionDateBasis>(defaultBehaviors.reportDateBasis);
  const [historyDisplay, setHistoryDisplay] = useState<HistoryDisplay>(defaultBehaviors.reportHistoryDisplay);
  const [showHistoryLabels, setShowHistoryLabels] = useState(defaultBehaviors.reportShowHistoryLabels);
  const pieData = validRange ? categoryTotals(scoped, type, rangeStart, rangeEnd, includeRecurring, dateBasis) : [];
  const historyData = historicalTotals(scoped, type, historyMonths, rangeEnd, dateBasis, includeRecurring);
  const historyMonthLabels = historyData.map((entry) => entry.month);
  const rawHistorySeries = historyMode === "total"
    ? [{ name: type === "Expense" ? "Expenses" : "Income", values: historyData.map((entry) => entry.value) }]
    : historicalBreakdown(scoped, type, historyMonthLabels, historyMode, includeRecurring, dateBasis);
  const historySeries = historyDisplay === "percentage" && historyMode === "categories"
    ? rawHistorySeries.map((series) => ({
      ...series,
      values: series.values.map((value, index) => {
        const total = rawHistorySeries.reduce((sum, entry) => sum + entry.values[index], 0);
        return total ? value / total * 100 : 0;
      })
    }))
    : historyDisplay === "percentage" && historyMode === "flexible"
      ? [{
        name: "Flexible Costs % of Income",
        values: rawHistorySeries[1]?.values.map((cost, index) => {
          const income = rawHistorySeries[0]?.values[index] ?? 0;
          return income > 0 ? cost / income * 100 : cost > 0 ? 100 : 0;
        }) ?? []
      }]
      : historyDisplay === "percentage" && historyMode === "over-under"
        ? [{
          name: "Net Result",
          values: rawHistorySeries[0]?.values.map((income, index) => income - (rawHistorySeries[1]?.values[index] ?? 0)) ?? []
        }]
        : rawHistorySeries;
  const historyTrend = historyMode === "total" ? trendValues(historyData.map((entry) => entry.value)) : [];
  const historyChartData = historyMonthLabels.map((historyMonth, index) => {
    const row: ChartRow = { month: historyMonth };
    historySeries.forEach((series, seriesIndex) => {
      row["series" + seriesIndex] = series.values[index] ?? 0;
    });
    if (historyMode === "total") {
      row.Trend = historyTrend[index] ?? 0;
    }
    return row;
  });
  const historyUsesPercent = historyDisplay === "percentage" && (historyMode === "categories" || historyMode === "flexible");
  const categoryLine = kind === "line" && validRange ? lineRows(scoped, rangeStart, rangeEnd, selectedCategories, dateBasis) : [];
  const heatmap = dayOfWeekHeatmap(scoped, historyMonths, rangeEnd, dateBasis);
  const pace = spendingPace(scoped, month, dateBasis);
  const reportPeriod = kind === "history"
    ? "Last " + historyMonths + " months"
    : kind === "pie" ? rangeStart + " to " + rangeEnd : kind === "pace" ? month : rangeStart + " to " + rangeEnd;
  const reportValues = kind === "history"
    ? historyChartData.map((row) => row.month + ": " + historySeries
      .map((series, index) => series.name + " " + (historyUsesPercent ? Number(row["series" + index]).toFixed(1) + "%" : formatCurrency(Number(row["series" + index]))))
      .join(", "))
    : kind === "line"
      ? categoryLine.map((row) => row.month + ": " + selectedCategories.map((name, index) => `${name} ${formatCurrency(Number(row["series" + index]))}`).join(", "))
      : kind === "heatmap" ? heatmap.map((entry) => DAYS[entry.day] + ": " + formatCurrency(entry.value))
        : kind === "pace" ? ["Spent to date: " + formatCurrency(pace.spent),
          ...(scope === "travel" ? [] : ["Remaining flexible budget: " + formatCurrency(pace.remainingBudget), "Target per day: " + formatCurrency(pace.dailyTarget)])]
          : pieData.map((entry) => entry.name + ": " + formatCurrency(entry.value));
  const report = [
    "FINANCE REPORT",
    "",
    "View: " + kind,
    "Scope: " + SCOPE_LABELS[scope],
    "Date basis: " + (dateBasis === "behavior" ? "Spend date (metadata)" : "Transaction date"),
    ...(kind === "history" ? ["History mode: " + historyMode, "Display: " + historyDisplay] : []),
    "Period: " + reportPeriod,
    "",
    ...reportValues
  ].join("\n");

  function toggleCategory(category: string) {
    setCategorySelection(selectedCategories.includes(category)
      ? selectedCategories.filter((entry) => entry !== category)
      : [...selectedCategories, category]);
  }

  const transactionCount = kind === "pie" && validRange
    ? historyMonthLabels.reduce((sum, entry) => sum + monthTransactions(scoped, type, entry, dateBasis).length, 0)
    : 0;
  const periodLabel = kind === "pace" || dateFilterMode === "month"
    ? monthLabel(month)
    : !validRange ? "Invalid period" : `${rangeStart} to ${rangeEnd}`;
  const historyTitle = historyMode === "total" ? type + " history"
    : historyMode === "categories" ? type + " category history"
      : historyMode === "flexible" ? "Flexible income vs costs"
        : historyDisplay === "percentage" ? "Monthly net result" : "Total income vs expenses";
  const historyDetail = historyMode === "total"
    ? historyMonths > 1 ? "Monthly totals with a trend line across the period." : "Select a range to compare monthly totals."
    : historyMode === "categories" ? historyUsesPercent ? "Each category’s share of the monthly total." : "Monthly totals, grouped by category."
      : historyMode === "flexible" ? historyUsesPercent ? "Flexible costs as a percentage of flexible income." : "Excludes base income and fixed costs."
        : historyDisplay === "percentage" ? "Total income minus total expenses." : "Includes base income and fixed costs where applicable.";
  const remainingPercent = pace.flexibleBudget > 0
    ? Math.max(0, Math.min(100, Math.round(pace.remainingBudget / pace.flexibleBudget * 100)))
    : 0;

  return (
    <div className="page ledger-page ledger-reports">
      <PageHeader
        eyebrow="Visual analysis"
        title="Reports"
        description="Explore your spending, income, and budget pace."
        action={<Button type="button" variant="secondary" onClick={() => onExport("finance_report_" + month + ".txt", report)}><Download className="ledger-icon" aria-hidden /> Export report</Button>}
      />

      <Card className="ledger-report-controls" aria-label="Report filters">
        <div className="ledger-heading ledger-report-view">
          <div className="ledger-segmented ledger-report-views" role="group" aria-label="Chart type">
            {VIEWS.map(([value, label]) => (
              <button key={value} type="button" aria-pressed={kind === value} onClick={() => setKind(value)}>{label}</button>
            ))}
          </div>
          <div className="ledger-report-context">
            <ScopeSelect label="Report scope" value={scope} onChange={(value) => { setScope(value); setCategorySelection(null); }} />
            <span className="ledger-report-period"><CalendarDays className="ledger-icon" aria-hidden />{periodLabel}</span>
          </div>
        </div>
        <div className="ledger-report-filters">
          <select className="ledger-control"
            aria-label="Report date basis"
            value={dateBasis}
            onChange={(event) => setDateBasis(event.target.value as TransactionDateBasis)}
          >
            <option value="transaction">Transaction date</option>
            <option value="behavior">Spend date (metadata)</option>
          </select>
          <div className="ledger-segmented ledger-report-date-mode" role="group" aria-label="Report date filter">
            <button type="button" aria-pressed={dateFilterMode === "month"} onClick={() => setDateFilterMode("month")}>Month</button>
            <button type="button" aria-pressed={dateFilterMode === "range"} onClick={() => setDateFilterMode("range")}>Range</button>
          </div>
          {dateFilterMode === "month" ? <div className="ledger-report-month" role="group" aria-label="Report month navigation">
            <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Previous report month" onClick={() => setMonth(monthOffset(month, -1))}><ChevronLeft className="ledger-icon" aria-hidden /></Button>
            <input className="ledger-control" aria-label="Report month" type="month" value={month} onChange={(event) => event.target.value && setMonth(event.target.value)} />
            <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Next report month" onClick={() => setMonth(monthOffset(month, 1))}><ChevronRight className="ledger-icon" aria-hidden /></Button>
          </div> : <div className="ledger-report-range">
            <input className="ledger-control" aria-label="Report from month" aria-invalid={!validRange} type="month" value={startMonth} onChange={(event) => setStartMonth(event.target.value)} />
            <span aria-hidden="true">to</span>
            <input className="ledger-control" aria-label="Report to month" aria-invalid={!validRange} type="month" value={endMonth} onChange={(event) => setEndMonth(event.target.value)} />
          </div>}
          {(kind === "pie" || kind === "history") ? (
            <select className="ledger-control" aria-label="Transaction type" value={type} onChange={(event) => setType(event.target.value as TransactionType)}>
              <option value="Expense">Expenses</option>
              <option value="Income">Income</option>
            </select>
          ) : null}
          {kind === "history" ? (
            <>
              <select className="ledger-control" aria-label="History breakdown" value={historyMode} onChange={(event) => setHistoryMode(event.target.value as HistoryMode)}>
                <option value="total">Monthly totals</option>
                <option value="categories">Categories</option>
                <option value="flexible">Flexible income vs costs</option>
                <option value="over-under">Total income vs expenses</option>
              </select>
              {historyMode !== "total" ? (
                <select className="ledger-control" aria-label="History display" value={historyDisplay} onChange={(event) => setHistoryDisplay(event.target.value as HistoryDisplay)}>
                  <option value="value">Values</option>
                  <option value="percentage">{historyMode === "over-under" ? "Net result" : "Percentage"}</option>
                </select>
              ) : null}
              {scope !== "travel" && (historyMode === "total" || historyMode === "categories") ? (
                <label className="ledger-check">
                  <input type="checkbox" checked={includeRecurring} onChange={(event) => setIncludeRecurring(event.target.checked)} />
                  <span>{type === "Expense" ? "Include fixed costs" : "Include base income"}</span>
                </label>
              ) : null}
              <label className="ledger-check">
                <input type="checkbox" checked={showHistoryLabels} onChange={(event) => setShowHistoryLabels(event.target.checked)} />
                <span>Show labels</span>
              </label>
            </>
          ) : null}
          {kind === "pie" && scope !== "travel" ? (
            <label className="ledger-check">
              <input type="checkbox" checked={includeRecurring} onChange={(event) => setIncludeRecurring(event.target.checked)} />
              <span>{type === "Expense" ? "Include fixed costs" : "Include base income"}</span>
            </label>
          ) : null}
          {!validRange ? <p className="ledger-report-error" role="status">Choose a start month on or before the end month.</p> : null}
        </div>
      </Card>

      {kind === "pie" ? (
        <BreakdownReport key={`${scope}:${type}:${rangeStart}:${rangeEnd}:${dateBasis}:${includeRecurring}`}
          data={pieData} type={type} transactionCount={transactionCount} />
      ) : null}

      {kind === "history" ? (
        <ReportSeriesChart key="history"
          title={historyTitle} detail={historyDetail} data={historyChartData}
          series={historySeries.map(({ name }, index) => ({
            name, color: historyMode === "total" ? "var(--bar-end)" : COLORS[index % COLORS.length]
          }))}
          trend={historyMode === "total"} stack={historyMode === "categories"}
          showLabels={showHistoryLabels} isPercent={historyUsesPercent}
          signColor={historyDisplay === "percentage" && (historyMode === "flexible" || historyMode === "over-under")
            ? (value) => (historyMode === "flexible" ? value <= 100 : value >= 0) ? "var(--green)" : "var(--red)"
            : undefined}
        />
      ) : null}

      {kind === "line" ? <>
        <Card className="ledger-report-category-panel">
          <span className="ledger-label">Expense categories</span>
          <div className="ledger-report-category-filters" role="group" aria-label="Expense categories">
            {scoped.categories.Expense.map((category, index) => (
              <button key={category} type="button" aria-pressed={selectedCategories.includes(category)} onClick={() => toggleCategory(category)}>
                <i aria-hidden="true" style={{ background: selectedCategories.includes(category) ? COLORS[index % COLORS.length] : "var(--edge)" }} />
                {category}
              </button>
            ))}
          </div>
        </Card>
        <ReportSeriesChart key="line"
          line title="Expense trends" detail="Monthly spending for the selected categories." data={categoryLine}
          series={selectedCategories.map((name) => ({ name, color: COLORS[scoped.categories.Expense.indexOf(name) % COLORS.length] }))}
        />
      </> : null}

      {kind === "heatmap" ? <WeekdayReport data={heatmap} /> : null}

      {kind === "pace" && scope === "travel" ? <Card className="ledger-report-metric">
        <div className="ledger-report-metric-top"><h2 className="ledger-h2">Travel spending</h2><Plane className="ledger-icon" aria-hidden /></div>
        <p className="ledger-report-sub">Spent to date</p>
        <strong className="ledger-report-value">{formatCurrency(pace.spent)}</strong>
      </Card> : kind === "pace" ? (
        <div className="ledger-grid ledger-report-pair">
          <Card>
            <ReportHeading title="Spending pace" detail={monthLabel(month)} end={
              <h2 className="ledger-report-status" data-depleted={pace.remainingBudget <= 0}>
                {pace.remainingBudget <= 0 ? <TrendingDown className="ledger-icon" aria-hidden /> : <TrendingUp className="ledger-icon" aria-hidden />}
                {pace.status}
              </h2>
            } />
            <div className="ledger-report-pace">
              <h3 className="ledger-h3">Remaining flexible budget</h3>
              <div className="ledger-heading ledger-report-pace-value">
                <strong className="ledger-report-value">{formatCurrency(pace.remainingBudget)}</strong><span>{remainingPercent}% remaining</span>
              </div>
              <div className="ledger-report-progress" role="progressbar" aria-label="Flexible budget remaining" aria-valuenow={remainingPercent}>
                <i style={{ inlineSize: `${remainingPercent}%` }} />
              </div>
              <p className="ledger-report-sub">Spend at most {formatCurrency(pace.dailyTarget)} each remaining day to stay within the current flexible plan.</p>
            </div>
          </Card>
          <Card>
            <ReportHeading title="Budget summary" detail="Flexible activity after fixed costs and savings." />
            <dl className="ledger-report-summary">
              <div><dt>Flexible budget</dt><dd>{formatCurrency(pace.flexibleBudget)}</dd></div>
              <div><dt>Spent to date</dt><dd>{formatCurrency(pace.spent)}</dd></div>
              <div><dt>Days remaining</dt><dd>{pace.daysRemaining}</dd></div>
              <div><dt>Target per day</dt><dd>{formatCurrency(pace.dailyTarget)}</dd></div>
            </dl>
          </Card>
        </div>
      ) : null}
      {dateBasis === "behavior" ? <p className="ledger-report-foot">Spend date uses the original purchase date when a payment is booked later.</p> : null}
    </div>
  );
}
