import { Download, TrendingDown, TrendingUp } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { currentMonth, formatCurrency, isoToday, netWorth, netWorthTrendProjection, projection } from "../../shared/finance";
import { DEFAULT_BEHAVIOR_SETTINGS, type DefaultBehaviorSettings } from "../../shared/behavior-settings";
import { DEFAULT_RANGE_SETTINGS, RANGE_SETTING_LIMITS, type DefaultRangeSettings } from "../../shared/range-settings";
import type { FinanceDocument } from "../../shared/types";
import { Button, Card, PageHeader } from "./ui";
import "./ProjectionScreen.css";

type ProjectionMode = "target" | "net-worth";
type ForecastRow = ReturnType<typeof projection>[number] | NonNullable<ReturnType<typeof netWorthTrendProjection>>["rows"][number];

const horizonLimits = RANGE_SETTING_LIMITS.projectionMonths;
const historyLimits = RANGE_SETTING_LIMITS.projectionHistoryMonths;
const dateLabel = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthLabel = new Intl.DateTimeFormat("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const monthShort = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const compactCurrency = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 2
});

function formatSignedCurrency(value: number): string {
  return (value >= 0 ? "+" : "−") + formatCurrency(Math.abs(value));
}

function changeTone(value: number): string {
  return value < 0 ? " ledger-proj-negative" : value > 0 ? " ledger-proj-positive" : "";
}

function monthDate(month: string): Date {
  return new Date(`${month}-01T00:00:00Z`);
}

function formatShortDate(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? date : dateLabel.format(parsed);
}

function ForecastChart({ rows, startingBalance }: { rows: ForecastRow[]; startingBalance: number }) {
  const fillId = useId();
  const [picked, setPicked] = useState(rows.length - 1);
  const [hovered, setHovered] = useState<number | null>(null);
  const [showTooltip, setShowTooltip] = useState(true);
  const selected = Math.min(picked, rows.length - 1);
  const active = Math.min(hovered ?? selected, rows.length - 1);
  const point = rows[active];
  const balances = rows.map((row) => row.balance);
  const low = Math.min(startingBalance, ...balances);
  const high = Math.max(startingBalance, ...balances);
  const roughStep = Math.max((high - low) / 4, 250);
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= roughStep) ?? 10) * magnitude;
  const bottom = (Math.floor(low / step) - (low === high ? 1 : 0)) * step;
  const top = Math.max(bottom + step * 4, Math.ceil(high / step) * step);
  const span = top - bottom;
  const last = rows.length - 1;
  const x = (index: number) => index / Math.max(1, last) * 100;
  const y = (balance: number) => (top - balance) / span * 100;
  const points = rows.map((row, index) => `${x(index)},${y(row.balance)}`).join(" ");
  const pickAt = (element: HTMLDivElement, clientX: number) => {
    const bounds = element.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round((clientX - bounds.left) / Math.max(1, bounds.width) * last)));
  };
  const ticks = (fractions: number[]) => Array.from(new Set(fractions.map((fraction) => Math.round(fraction * last)))).map((index) => {
    const month = rows[index].month;
    return <span key={month} style={{ left: `${x(index)}%` }}>
      {monthShort.format(monthDate(month))}{rows.length > 12 ? ` ’${month.slice(2, 4)}` : ""}
    </span>;
  });

  return (
    <div
      className="ledger-proj-plot"
      tabIndex={0}
      role="application"
      aria-label="Monthly forecast. Use Left and Right arrows to explore forecast months."
      style={{ "--proj-x": `${x(active)}%`, "--proj-y": `${y(point.balance)}%` } as CSSProperties}
      onPointerMove={(event) => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") {
          setHovered(pickAt(event.currentTarget, event.clientX));
        }
      }}
      onPointerLeave={() => setHovered(null)}
      onClick={(event) => {
        if (event.detail === 0) return;
        setPicked(pickAt(event.currentTarget, event.clientX));
        setShowTooltip(true);
      }}
      onKeyDown={(event) => {
        let next: number;
        switch (event.key) {
          case "ArrowLeft": next = selected - 1; break;
          case "ArrowRight": next = selected + 1; break;
          case "Home": next = 0; break;
          case "End": next = last; break;
          case "Enter":
            event.preventDefault();
            setHovered(null);
            setShowTooltip((visible) => !visible);
            return;
          default: return;
        }
        event.preventDefault();
        setHovered(null);
        setShowTooltip(true);
        setPicked(Math.max(0, Math.min(last, next)));
      }}
    >
      <div aria-hidden="true">
        {Array.from({ length: Math.round(span / step) + 1 }, (_, index) => (
          <div className="ledger-proj-gridline" key={index} style={{ bottom: `${index * step / span * 100}%` }}>
            <span>{compactCurrency.format(bottom + index * step)}</span>
          </div>
        ))}
        <svg className="ledger-proj-series" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={fillId} x2="0%" y2="100%">
              <stop stopColor="var(--orange)" stopOpacity={0.21} />
              <stop offset="100%" stopColor="var(--orange)" stopOpacity={0.018} />
            </linearGradient>
          </defs>
          <polygon points={`0,100 ${points} 100,100`} fill={`url(#${fillId})`} />
          <polyline points={points} fill="none" stroke="var(--orange)" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div className="ledger-proj-ticks">{ticks([0, .2, .4, .6, .8, 1])}</div>
        <div className="ledger-proj-ticks ledger-proj-ticks-compact">{ticks([0, .5, 1])}</div>
        {showTooltip || hovered !== null ? <>
          <div className="ledger-proj-guide" />
          <div className="ledger-proj-marker" />
          <div className={"ledger-proj-tip" + (y(point.balance) < 36 ? " ledger-proj-tip-below" : "")}>
            {formatCurrency(point.balance)}<span>{monthLabel.format(monthDate(point.month))}</span>
          </div>
        </> : null}
      </div>
      <span className="sr-only" role="status">
        {monthLabel.format(monthDate(rows[selected].month))}: {formatCurrency(rows[selected].balance)}
      </span>
    </div>
  );
}

export function ProjectionScreen({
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
  const [months, setMonths] = useState(defaultRanges.projectionMonths);
  const [mode, setMode] = useState<ProjectionMode>(defaultBehaviors.projectionMode);
  const [historyMonths, setHistoryMonths] = useState(defaultRanges.projectionHistoryMonths);
  const id = useId();
  const today = isoToday();
  const startMonth = currentMonth();
  const targetRows = projection(document, months, startMonth);
  const trend = netWorthTrendProjection(document, months, historyMonths, startMonth);
  const target = mode === "target";
  const rows: ForecastRow[] = target ? targetRows : trend?.rows ?? [];
  const first = rows[0];
  const last = rows.at(-1);
  const start = target ? netWorth(document) : trend?.latestSnapshot.net_worth;
  const startDate = target ? today : trend?.latestSnapshot.date;
  const gain = last && start !== undefined ? last.balance - start : undefined;
  const percent = gain !== undefined && start ? gain / Math.abs(start) * 100 : undefined;
  const Direction = percent !== undefined && percent < 0 ? TrendingDown : TrendingUp;
  const report = target
    ? [
      "TARGET SAVINGS PROJECTION",
      "",
      ...targetRows.map((row) => row.month + ": " + formatCurrency(row.balance) + " (" + formatCurrency(row.change) + " target)")
    ].join("\n")
    : [
      "NET WORTH TREND PROJECTION",
      "",
      ...(trend ? [
        "Latest snapshot: " + trend.latestSnapshot.date + " " + formatCurrency(trend.latestSnapshot.net_worth),
        "Average month-by-month change: " + formatSignedCurrency(trend.averageMonthlyChange),
        "Intervals used: " + trend.intervals.length + " of " + trend.availableIntervals,
        "",
        ...trend.rows.map((row) => row.month + ": " + formatCurrency(row.balance) + " (" + formatSignedCurrency(row.change) + ")")
      ] : ["Record at least two net worth snapshots to calculate a trend."])
    ].join("\n");

  return (
    <div className="page ledger-page ledger-projection">
      <PageHeader
        eyebrow="Forward view"
        title="Projection"
        description="Project target savings or continue the average month-by-month trend from your net worth snapshots."
        action={<Button type="button" variant="secondary" onClick={() => onExport("financial_projection_" + (target ? "target_savings_" : "net_worth_trend_") + isoToday() + ".txt", report)}><Download className="ledger-icon" aria-hidden="true" /> Export projection</Button>}
      />

      <section className="ledger-grid ledger-grid-4 ledger-proj-metrics" aria-label="Projection summary">
        <Card className="ledger-proj-metric">
          <div className="ledger-proj-line">
            <h2 className="ledger-label">{target ? "Starting net worth" : "Latest snapshot"}</h2>
            {startDate ? <time className="ledger-proj-tag" dateTime={startDate}>{formatShortDate(startDate)}</time> : null}
          </div>
          <strong className="ledger-proj-amount">{start === undefined ? "—" : formatCurrency(start)}</strong>
        </Card>
        <Card className="ledger-proj-metric">
          <div className="ledger-proj-line">
            <h2 className="ledger-label">{target ? "Planned savings" : "Avg. monthly change"}</h2>
            {first ? <span className="ledger-proj-tag">{target ? monthShort.format(monthDate(first.month)) : "Trend"}</span> : null}
          </div>
          <strong className="ledger-proj-amount">{first ? target ? formatCurrency(first.change) : formatSignedCurrency(first.change) : "—"}</strong>
        </Card>
        <Card className="ledger-proj-metric">
          <div className="ledger-proj-line">
            <h2 className="ledger-label">Projected change</h2>
            {percent !== undefined ? <span className={"ledger-proj-tag ledger-proj-trend" + changeTone(percent)}>
              <Direction className="ledger-icon" aria-hidden="true" />{percent < 0 ? "−" : "+"}{Math.abs(percent).toFixed(1)}%
            </span> : null}
          </div>
          <strong className="ledger-proj-amount">{gain === undefined ? "—" : formatSignedCurrency(gain)}</strong>
        </Card>
        <Card className="ledger-proj-metric">
          <div className="ledger-proj-line">
            <h2 className="ledger-label">Projected balance</h2>
            {last ? <time className="ledger-proj-tag" dateTime={last.month}>{monthLabel.format(monthDate(last.month))}</time> : null}
          </div>
          <strong className="ledger-proj-amount">{last ? formatCurrency(last.balance) : "—"}</strong>
        </Card>
      </section>

      <div className="ledger-grid ledger-proj-overview">
        <Card className="ledger-proj-forecast" aria-labelledby={`${id}-forecast`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${id}-forecast`}>Net worth forecast</h2>
            <div className="ledger-segmented" role="group" aria-label="Projection mode">
              <button type="button" aria-pressed={target} onClick={() => setMode("target")}>Target savings</button>
              <button type="button" aria-pressed={!target} onClick={() => setMode("net-worth")}>Net worth trend</button>
            </div>
          </div>
          {rows.length ? <ForecastChart key={`${mode}-${months}-${target ? "" : historyMonths}`} rows={rows} startingBalance={start ?? 0} />
            : <p className="ledger-muted ledger-proj-empty">Record at least two net worth snapshots to calculate a month-by-month trend.</p>}
        </Card>
        <Card className="ledger-proj-assumptions" aria-labelledby={`${id}-assumptions`}>
          <div className="ledger-heading"><h2 className="ledger-h2" id={`${id}-assumptions`}>Assumptions</h2></div>
          <div className="ledger-proj-controls">
            <div>
              <div className="ledger-proj-line">
                <label htmlFor={`${id}-months`}>Months to project</label>
                <output htmlFor={`${id}-months`}>{months} months</output>
              </div>
              <input
                className="ledger-proj-range"
                id={`${id}-months`}
                type="range"
                min={horizonLimits.min}
                max={horizonLimits.max}
                step="1"
                value={months}
                aria-valuetext={`${months} months`}
                style={{ "--proj-progress": `${(months - horizonLimits.min) / (horizonLimits.max - horizonLimits.min) * 100}%` } as CSSProperties}
                onChange={(event) => setMonths(Number(event.target.value))}
              />
              <div className="ledger-proj-line ledger-proj-limits" aria-hidden="true">
                <span>{horizonLimits.min} months</span><span>{horizonLimits.max} months</span>
              </div>
            </div>
            <div className="ledger-proj-method">
              <h3 className="ledger-h3">{target ? "Steady progress, month by month" : "Continue your recorded trajectory"}</h3>
              {target ? <>
                <div className="ledger-proj-line ledger-proj-goal"><span>Daily savings goal</span><strong>{formatCurrency(document.budget_settings.daily_savings_goal ?? 0)} / day</strong></div>
                <small className="ledger-muted">Each month adds the daily savings goal for its full calendar days to the forecast.</small>
              </> : <>
                <label className="ledger-field">
                  <span>Months to analyze</span>
                  <input className="ledger-control" type="number" min={historyLimits.min} max={historyLimits.max} value={historyMonths} aria-describedby={`${id}-method-note`} onChange={(event) => {
                    const value = Number(event.target.value);
                    setHistoryMonths(Number.isFinite(value) ? Math.max(historyLimits.min, Math.floor(value)) : historyLimits.min);
                  }} />
                </label>
                <small className="ledger-muted" id={`${id}-method-note`}>
                  {trend ? `${trend.intervals.length} of ${trend.availableIntervals} available changes analyzed. Average ${formatSignedCurrency(trend.averageMonthlyChange)} per month.`
                    : "Uses the average change from recent snapshots, starting at the latest recorded balance."}
                </small>
              </>}
            </div>
          </div>
        </Card>
      </div>

      <div className={"ledger-grid ledger-proj-details" + (!target && trend ? " ledger-proj-split" : "")}>
        <Card aria-labelledby={`${id}-schedule`}>
          <div className="ledger-heading">
            <h2 className="ledger-h2" id={`${id}-schedule`}>Projection details</h2>
            {first && last ? <span className="ledger-proj-tag">{monthLabel.format(monthDate(first.month))} – {monthLabel.format(monthDate(last.month))}</span> : null}
          </div>
          <table className="ledger-proj-table" aria-labelledby={`${id}-schedule`}>
            <thead><tr><th scope="col">Month</th><th scope="col">{target ? "Savings target" : "Projected change"}</th><th scope="col">Projected balance</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.month}>
              <td><time dateTime={row.month}>{monthLabel.format(monthDate(row.month))}</time></td>
              <td className={changeTone(row.change).trim()}>{target && "savingsTarget" in row ? formatCurrency(row.savingsTarget) : formatSignedCurrency(row.change)}</td>
              <td>{formatCurrency(row.balance)}</td>
            </tr>)}</tbody>
          </table>
        </Card>
        {!target && trend ? (
          <Card aria-labelledby={`${id}-intervals`}>
            <div className="ledger-heading"><h2 className="ledger-h2" id={`${id}-intervals`}>Snapshot intervals used</h2></div>
            <ul className="ledger-proj-intervals">
              {trend.intervals.map((interval, index) => (
                <li className="ledger-proj-line" key={`${interval.fromDate}-${interval.toDate}-${index}`}>
                  <span>{interval.fromDate} → {interval.toDate}</span>
                  <strong className={changeTone(interval.change).trim()}>{formatSignedCurrency(interval.change)}</strong>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
