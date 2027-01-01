import * as Dialog from "@radix-ui/react-dialog";
import { Camera, Download, Trash2, TrendingDown, TrendingUp, X } from "lucide-react";
import { useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { CartesianGrid, Line, LineChart, Pie, PieChart, ReferenceDot, ResponsiveContainer, Sector, Tooltip, XAxis, YAxis } from "recharts";
import { DEFAULT_BEHAVIOR_SETTINGS, type DefaultBehaviorSettings } from "../../shared/behavior-settings";
import { assetAllocation, cloneDocument, createSnapshot, formatCurrency, isoToday, netWorth, roundCurrency, snapshotChanges, snapshots } from "../../shared/finance";
import type { SnapshotChangeMode } from "../../shared/finance";
import type { AssetSnapshot, FinanceDocument } from "../../shared/types";
import { Button, Card, EmptyState, PageHeader } from "./ui";
import "./NetWorthScreen.css";

type SnapshotPeriod = number | "All";

const SERIES = [
  { key: "bank_balance", name: "Bank", color: "#f5c451" },
  { key: "wallet_balance", name: "Wallet", color: "#2dd4bf" },
  { key: "savings_balance", name: "Savings", color: "#7dd3fc" },
  { key: "investment_balance", name: "Investments", color: "#8b5cf6" },
  { key: "money_lent_balance", name: "Money Lent", color: "#fb923c" }
] as const;
const PERIODS = [3, 6, 12, 24, "All"] as const;
const ORANGE = "var(--orange)";
const TICK = { fill: "var(--axis)", fontSize: 11 };
const ACTIVE_DOT = { r: 4.5, fill: "var(--paper)", stroke: ORANGE, strokeWidth: 2 };
const CURSOR = { stroke: "var(--edge)", strokeDasharray: "3 3" };
const CHART_MARGIN = { top: 10, right: 12, bottom: 1, left: 0 };
const compactAmount = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat("en", { month: "short" });
const monthYearFormat = new Intl.DateTimeFormat("en", { month: "short", year: "numeric" });
const shortDateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const longDateFormat = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });

function formatSignedCurrency(value: number): string {
  return (value >= 0 ? "+" : "-") + formatCurrency(Math.abs(value));
}

function formatDate(value: string, formatter = longDateFormat): string {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : formatter.format(date);
}

function snapshotTickFormatter(history: readonly AssetSnapshot[]) {
  const onePerMonth = new Set(history.map(({ date }) => date.slice(0, 7))).size === history.length;
  const firstYear = history[0]?.date.slice(0, 4);
  const spansYears = history.some(({ date }) => date.slice(0, 4) !== firstYear);
  const formatter = onePerMonth
    ? (spansYears ? monthYearFormat : monthFormat)
    : (spansYears ? longDateFormat : shortDateFormat);
  return (date: string) => formatDate(date, formatter);
}

function PeriodSelect({ name, value, onChange }: { name: string; value: SnapshotPeriod; onChange(period: SnapshotPeriod): void }) {
  return (
    <select className="ledger-control ledger-nw-period" aria-label={name} value={String(value)} onChange={(event) => onChange(event.target.value === "All" ? "All" : Number(event.target.value))}>
      {PERIODS.map((period) => <option key={period}>{period}</option>)}
    </select>
  );
}

function BreakdownTooltip({ active, payload, label }: {
  active?: boolean;
  payload?: readonly { name?: string | number; value?: unknown; dataKey?: unknown }[];
  label?: string | number;
}) {
  if (!active || !payload?.length) return null;

  return (
    <div className="ledger-nw-tip" role="status">
      <strong>{formatDate(String(label ?? ""))}</strong>
      {[...payload].sort((first, second) => Number(second.value) - Number(first.value)).map((entry) => (
        <div className="ledger-nw-tip-row" key={entry.name}>
          <span>
            <i className="ledger-nw-swatch" style={{ backgroundColor: SERIES.find(({ key }) => key === entry.dataKey)?.color }} />
            {entry.name}
          </span>
          <b>{formatCurrency(Number(entry.value))}</b>
        </div>
      ))}
    </div>
  );
}

function AllocationCard({ allocation }: { allocation: ReturnType<typeof assetAllocation> }) {
  const gradient = useId();
  const [picked, setPicked] = useState<string>();
  const [hovered, setHovered] = useState<string>();
  const assets = useMemo(() => [...allocation.assets].sort((a, b) => b.value - a.value), [allocation.assets]);
  const selected = assets.find((item) => item.name === picked) ?? assets[0];
  const highlighted = assets.find((item) => item.name === hovered) ?? selected;
  const total = roundCurrency(assets.reduce((sum, item) => sum + item.value, 0));

  return (
    <Card className="ledger-nw-chart-card">
      <div className="ledger-heading"><h2 className="ledger-h2">Where your money sits</h2></div>
      {highlighted ? (
        <div className="ledger-nw-allocation" onMouseLeave={() => setHovered(undefined)}>
          <div className="ledger-nw-donut" style={{ "--nw-sector-active": `url(#${gradient})` } as CSSProperties}>
            <ResponsiveContainer className="ledger-nw-chart-surface" width="100%" height="100%">
              <PieChart margin={{ top: 1, right: 1, bottom: 1, left: 1 }} aria-label="Asset allocation chart">
                <defs>
                  <linearGradient id={gradient} x2="14%" y2="100%"><stop stopColor="#ff9b08" /><stop offset="100%" stopColor="#ff7100" /></linearGradient>
                </defs>
                <Pie
                  data={assets}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="68%"
                  outerRadius="99%"
                  startAngle={0}
                  endAngle={-360}
                  stroke="none"
                  isAnimationActive={false}
                  onMouseEnter={(_, index) => setHovered(assets[index]?.name)}
                  onClick={(_, index) => setPicked(assets[index]?.name)}
                  shape={({ cx, cy, innerRadius, outerRadius, startAngle, endAngle, index, isActive }) => (
                    <Sector
                      cx={cx}
                      cy={cy}
                      innerRadius={innerRadius}
                      outerRadius={outerRadius}
                      startAngle={startAngle}
                      endAngle={endAngle}
                      className={`${isActive ? "ledger-nw-active-sector" : ""} ${assets[index]?.name === highlighted.name ? "ledger-nw-picked-sector" : ""}`}
                      fill={`var(--nw-gray-${index + 1})`}
                    />
                  )}
                />
                <Tooltip
                  isAnimationActive={false}
                  cursor={false}
                  content={({ active, payload }) => {
                    if (hovered || !active || !payload.length) return null;
                    const value = Number(payload[0].value);
                    return (
                      <div className="ledger-nw-tip ledger-nw-keyboard-tip" role="status">
                        <strong>{formatCurrency(value)}</strong>
                        <div>{payload[0].name} · {Math.round(value / total * 100)}%</div>
                      </div>
                    );
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="ledger-nw-donut-center"><small>Total assets</small><strong>{formatCurrency(total)}</strong></div>
            <div className="ledger-nw-tip ledger-nw-asset-tip" aria-hidden="true">
              <strong>{formatCurrency(highlighted.value)}</strong>
              <div>{highlighted.name} · {Math.round(highlighted.value / total * 100)}%</div>
            </div>
          </div>
          <div className="ledger-nw-allocation-legend" role="group" aria-label="Asset allocation">
            {assets.map((item, index) => (
              <button
                type="button"
                key={item.name}
                className="ledger-nw-allocation-key"
                aria-pressed={item === selected}
                aria-label={`${item.name}: ${formatCurrency(item.value)}, ${Math.round(item.value / total * 100)}%`}
                onMouseEnter={() => setHovered(item.name)}
                onFocus={() => setHovered(item.name)}
                onBlur={() => setHovered(undefined)}
                onClick={() => setPicked(item.name)}
              >
                <span><i className="ledger-nw-swatch" style={{ backgroundColor: item === highlighted ? ORANGE : `var(--nw-gray-${index + 1})` }} />{item.name}</span>
                <strong>{formatCurrency(item.value)}</strong>
              </button>
            ))}
          </div>
        </div>
      ) : <EmptyState title="Add account balances" detail="Balance entries from Budget will appear here." />}
      {allocation.liabilities.length ? (
        <div className="ledger-nw-liabilities">
          {allocation.liabilities.map((item) => (
            <div className="ledger-nw-liability" key={item.name}>
              <div>{item.name}<small>Shown in net worth as a liability, not as an asset slice.</small></div>
              <strong>{formatCurrency(item.value)}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </Card>
  );
}

function NetWorthMetric({ name, value, detail, previous, comparisonDate }: {
  name: string;
  value: number;
  detail: string;
  previous?: number;
  comparisonDate?: string;
}) {
  const comparison = previous !== undefined && previous !== 0 && comparisonDate && Number.isFinite(value)
    ? { change: (value - previous) / Math.abs(previous) * 100, label: `Compared with ${formatDate(comparisonDate)}: ${formatCurrency(previous)}` }
    : undefined;
  const change = comparison?.change;
  const Trend = change !== undefined && change < 0 ? TrendingDown : TrendingUp;
  return (
    <Card className="ledger-nw-metric">
      <div className="ledger-nw-metric-top">
        <h2 className="ledger-label">{name}</h2>
        {change !== undefined ? (
          <span className="ledger-nw-trend" data-negative={change < 0} title={comparison?.label}>
            <Trend className="ledger-icon" aria-hidden="true" />{change > 0 ? "+" : ""}{change.toFixed(1)}%
          </span>
        ) : null}
      </div>
      <div>
        <strong className="ledger-nw-value" data-negative={value < 0}>{formatCurrency(value)}</strong>
        <small className="ledger-nw-metric-detail">{detail}</small>
      </div>
    </Card>
  );
}

export function NetWorthScreen({
  document,
  defaultBehaviors = DEFAULT_BEHAVIOR_SETTINGS,
  defaultNetWorthPeriod,
  defaultNetWorthBreakdownPeriod,
  onSave,
  onExport
}: {
  document: FinanceDocument;
  defaultBehaviors?: DefaultBehaviorSettings;
  defaultNetWorthPeriod?: number | "All";
  defaultNetWorthBreakdownPeriod?: number | "All";
  onSave(document: FinanceDocument): void | boolean | Promise<void | boolean>;
  onExport(name: string, text: string): void;
}) {
  const today = isoToday();
  const [date, setDate] = useState(today);
  const [recordOpen, setRecordOpen] = useState(false);
  const [recordSaving, setRecordSaving] = useState(false);
  const [recordFailed, setRecordFailed] = useState(false);
  const recordPending = useRef(false);
  const [changeMode, setChangeMode] = useState<SnapshotChangeMode>(defaultBehaviors.netWorthChangeMode);
  const [historyPeriod, setHistoryPeriod] = useState<SnapshotPeriod>(defaultNetWorthPeriod ?? 12);
  const [breakdownPeriod, setBreakdownPeriod] = useState<SnapshotPeriod>(defaultNetWorthBreakdownPeriod ?? 12);
  const [highlightedSeries, setHighlightedSeries] = useState<(typeof SERIES)[number]["key"]>("investment_balance");
  const dateId = useId();
  const snapshotDateRef = useRef<HTMLInputElement>(null);
  const snapshotsHeadingRef = useRef<HTMLHeadingElement>(null);
  const valueId = useId();
  const replacementId = useId();
  const allHistory = useMemo(() => snapshots(document), [document]);
  const history = historyPeriod === "All" ? allHistory : allHistory.slice(-historyPeriod);
  const breakdown = breakdownPeriod === "All" ? allHistory : allHistory.slice(-breakdownPeriod);
  const changeRows = snapshotChanges(history, changeMode);
  const changeByDate = new Map(changeRows.map((row) => [row.date, row.change]));
  const allocation = useMemo(() => assetAllocation(document), [document]);
  const currentNetWorth = netWorth(document);
  const moneyLent = roundCurrency(Number(document.budget_settings.money_lent_balance ?? 0));
  const comparison = [...allHistory].reverse().find((snapshot) => snapshot.date.slice(0, 7) < today.slice(0, 7));
  const latestBreakdown = breakdown.at(-1);
  const replaces = !recordSaving && allHistory.some((snapshot) => snapshot.date === date);

  async function recordSnapshot(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (recordPending.current) return;
    recordPending.current = true;
    setRecordSaving(true);
    setRecordFailed(false);
    try {
      const next = cloneDocument(document);
      const snapshot = createSnapshot(document, date);
      const existing = snapshots(next).filter((entry) => entry.date !== date);
      next.budget_settings.asset_snapshots = [...existing, snapshot].sort((first, second) => first.date.localeCompare(second.date));
      if ((await onSave(next)) === false) setRecordFailed(true);
      else setRecordOpen(false);
    } catch {
      setRecordFailed(true);
    } finally {
      recordPending.current = false;
      setRecordSaving(false);
    }
  }

  function removeSnapshot(snapshotDate: string, trigger: HTMLButtonElement) {
    const row = trigger.closest(".ledger-nw-row");
    const focusTarget = row?.nextElementSibling?.querySelector<HTMLButtonElement>(".ledger-nw-delete")
      ?? row?.previousElementSibling?.querySelector<HTMLButtonElement>(".ledger-nw-delete")
      ?? snapshotsHeadingRef.current;
    focusTarget?.focus();
    const next = cloneDocument(document);
    next.budget_settings.asset_snapshots = snapshots(next).filter((entry) => entry.date !== snapshotDate);
    onSave(next);
  }

  function exportReport() {
    const report = [
      "NET WORTH REPORT",
      "",
      "Current net worth: " + formatCurrency(currentNetWorth),
      "",
      ...allHistory.map((snapshot) => snapshot.date + ": " + formatCurrency(snapshot.net_worth))
    ].join("\n");
    onExport("net_worth_report_" + today + ".txt", report);
  }

  return (
    <div className="page ledger-page ledger-net-worth">
      <PageHeader
        title="Net worth"
        description="Track the full balance of your accounts, savings, investments, lending, and amounts owed."
        action={
          <>
            <Button type="button" variant="secondary" onClick={exportReport}><Download className="ledger-icon" aria-hidden="true" />Export report</Button>
            <Dialog.Root open={recordOpen} onOpenChange={(open) => {
              if (recordPending.current) return;
              setRecordFailed(false);
              setRecordOpen(open);
            }}>
              <Dialog.Trigger asChild><Button type="button"><Camera className="ledger-icon" aria-hidden="true" />Record snapshot</Button></Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
                <Dialog.Content
                  className="dialog-content ledger-dialog ledger-net-worth ledger-nw-editor"
                  aria-describedby={replaces ? replacementId : undefined}
                  onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    snapshotDateRef.current?.focus();
                  }}
                >
                  <div className="dialog-heading ledger-dialog-heading">
                    <Dialog.Title>Record a snapshot</Dialog.Title>
                    <Dialog.Close asChild><button type="button" className="icon-button ledger-icon-btn" aria-label="Close snapshot editor" disabled={recordSaving}><X className="ledger-icon" aria-hidden="true" /></button></Dialog.Close>
                  </div>
                  <form className="ledger-form" onSubmit={recordSnapshot}>
                    <div className="ledger-fields">
                      <label className="ledger-field" htmlFor={dateId}>
                        <span>Date</span>
                        <input ref={snapshotDateRef} className="ledger-control" id={dateId} type="date" value={date} min="0001-01-01" max="9999-12-31" required readOnly={recordSaving} aria-describedby={replaces ? replacementId : undefined} onChange={(event) => {
                          setRecordFailed(false);
                          setDate(event.target.value);
                        }} />
                      </label>
                      <label className="ledger-field" htmlFor={valueId}>
                        <span>Current value</span>
                        <input className="ledger-control" id={valueId} value={formatCurrency(currentNetWorth)} readOnly />
                      </label>
                    </div>
                    {replaces ? <Dialog.Description className="ledger-muted" id={replacementId}>Recording on this date replaces the saved snapshot.</Dialog.Description> : null}
                    {recordFailed ? <p className="ledger-nw-save-error" role="alert">Could not save the snapshot. Try again.</p> : null}
                    <div className="ledger-actions ledger-dialog-actions">
                      <Dialog.Close asChild><Button type="button" variant="secondary" disabled={recordSaving}>Cancel</Button></Dialog.Close>
                      <Button type="submit" loading={recordSaving} aria-busy={recordSaving}>Record snapshot</Button>
                    </div>
                  </form>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        }
      />

      <section className="ledger-grid ledger-grid-4 ledger-nw-metrics" aria-label="Net worth summary">
        <NetWorthMetric name="Net worth" value={currentNetWorth} detail="Live account total" previous={comparison?.net_worth} comparisonDate={comparison?.date} />
        <NetWorthMetric name="Savings" value={Number(document.budget_settings.savings_balance ?? 0)} detail="Allocated to goals separately" previous={comparison?.savings_balance} comparisonDate={comparison?.date} />
        <NetWorthMetric name="Investments" value={Number(document.budget_settings.investment_balance ?? 0)} detail="Current entered balance" previous={comparison?.investment_balance} comparisonDate={comparison?.date} />
        <NetWorthMetric name={moneyLent < 0 ? "Money owed" : "Money lent"} value={moneyLent} detail={`${history.length} historical snapshot(s)`} previous={comparison?.money_lent_balance} comparisonDate={comparison?.date} />
      </section>

      <div className="ledger-grid ledger-nw-charts">
        <Card className="ledger-nw-chart-card">
          <div className="ledger-heading">
            <h2 className="ledger-h2">Assets over time</h2>
            <PeriodSelect name="Default Net Worth Breakdown" value={breakdownPeriod} onChange={setBreakdownPeriod} />
          </div>
          {breakdown.length > 1 ? (
            <>
              <div className="ledger-nw-plot">
                <ResponsiveContainer className="ledger-nw-chart-surface" width="100%" height="100%">
                  <LineChart data={breakdown} margin={CHART_MARGIN} aria-label="Assets over time">
                    <CartesianGrid vertical={false} stroke="var(--line)" />
                    <XAxis dataKey="date" tickLine={false} axisLine={false} tick={TICK} tickFormatter={snapshotTickFormatter(breakdown)} minTickGap={15} padding={{ left: 10, right: 10 }} />
                    <YAxis tickLine={false} axisLine={false} tick={TICK} tickCount={5} width={47} domain={["auto", "auto"]} tickFormatter={(value: number) => compactAmount.format(value)} />
                    <Tooltip content={<BreakdownTooltip />} cursor={CURSOR} isAnimationActive={false} />
                    {SERIES.map(({ key, name, color }, index) => (
                      <Line
                        key={key}
                        dataKey={key}
                        name={name}
                        stroke={key === highlightedSeries ? ORANGE : `color-mix(in srgb, ${color} 24%, var(--nw-gray-${index + 1}))`}
                        strokeWidth={key === highlightedSeries ? 2.65 : 1.65}
                        zIndex={key === highlightedSeries ? 410 : 400}
                        dot={false}
                        activeDot={key === highlightedSeries ? ACTIVE_DOT : false}
                        isAnimationActive={false}
                      />
                    ))}
                    {latestBreakdown ? <ReferenceDot x={latestBreakdown.date} y={latestBreakdown[highlightedSeries]} r={4.5} fill="var(--paper)" stroke={ORANGE} strokeWidth={2} /> : null}
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="ledger-nw-series-legend" role="group" aria-label="Highlight an account">
                {SERIES.map(({ key, name, color }) => (
                  <button type="button" className="ledger-nw-series-key" key={key} aria-pressed={key === highlightedSeries} onClick={() => setHighlightedSeries(key)}>
                    <i className="ledger-nw-swatch" style={{ backgroundColor: key === highlightedSeries ? ORANGE : color }} />{name}
                  </button>
                ))}
              </div>
            </>
          ) : <EmptyState title="Record two snapshots to see breakdown" detail="Snapshots retain each asset balance." />}
        </Card>
        <AllocationCard allocation={allocation} />
      </div>

      <div className="ledger-grid ledger-grid-2 ledger-nw-lower">
        <Card>
          <div className="ledger-heading">
            <h2 className="ledger-h2" ref={snapshotsHeadingRef} tabIndex={-1}>Record and review snapshots</h2>
            <span className="ledger-nw-count">{allHistory.length} {allHistory.length === 1 ? "snapshot" : "snapshots"}</span>
          </div>
          <div className="snapshot-history-list ledger-nw-history" role="region" aria-label="Snapshots">
            {allHistory.length ? [...allHistory].reverse().map((snapshot) => {
              const start = snapshot.date === history[0]?.date;
              const change = changeByDate.get(snapshot.date) ?? 0;
              const prefix = changeMode === "month-by-month" ? "Since previous: " : "Since beginning: ";
              return (
                <div className="ledger-nw-row" key={snapshot.date}>
                  <span className="ledger-nw-tile"><Camera className="ledger-icon" aria-hidden="true" /></span>
                  <div className="ledger-nw-row-meta">
                    <time dateTime={snapshot.date}>{formatDate(snapshot.date)}</time>
                    <small data-tone={start ? undefined : change >= 0 ? "up" : "down"}>{start ? "Starting point" : prefix + formatSignedCurrency(change)}</small>
                  </div>
                  <strong className="ledger-nw-row-amount">{formatCurrency(snapshot.net_worth)}</strong>
                  <button type="button" className="icon-button ledger-icon-btn ledger-nw-delete" onClick={(event) => removeSnapshot(snapshot.date, event.currentTarget)} aria-label="Delete snapshot" aria-description={formatDate(snapshot.date)} title={`Delete snapshot for ${formatDate(snapshot.date)}`}><Trash2 className="ledger-icon" aria-hidden="true" /></button>
                </div>
              );
            }) : <p className="ledger-nw-history-empty">No snapshots recorded yet.</p>}
          </div>
        </Card>
        <Card className="ledger-nw-chart-card ledger-nw-changes">
          <div className="ledger-heading">
            <h2 className="ledger-h2">Changes over time</h2>
            <PeriodSelect name="Default Net Worth" value={historyPeriod} onChange={setHistoryPeriod} />
          </div>
          <div className="ledger-segmented ledger-nw-mode" role="group" aria-label="Snapshot change mode">
            <button type="button" aria-pressed={changeMode === "month-by-month"} onClick={() => setChangeMode("month-by-month")}>Month-by-month</button>
            <button type="button" aria-pressed={changeMode === "from-beginning"} onClick={() => setChangeMode("from-beginning")}>Since beginning</button>
          </div>
          {history.length > 1 ? (
            <div className="ledger-nw-plot">
              <ResponsiveContainer className="ledger-nw-chart-surface" width="100%" height="100%">
                <LineChart data={changeRows} margin={CHART_MARGIN} aria-label="Net worth changes by snapshot">
                  <CartesianGrid vertical={false} stroke="var(--line)" />
                  <XAxis dataKey="date" tickLine={false} axisLine={false} tick={TICK} tickFormatter={snapshotTickFormatter(history)} minTickGap={15} padding={{ left: 10, right: 10 }} />
                  <YAxis tickLine={false} axisLine={false} tick={TICK} width={47} tickCount={5} tickFormatter={(value: number) => (value > 0 ? "+" : "") + compactAmount.format(value)} />
                  <Tooltip
                    defaultIndex={history.length - 1}
                    cursor={CURSOR}
                    isAnimationActive={false}
                    content={({ active, payload, label }) => active && payload.length ? (
                      <div className="ledger-nw-tip" role="status">
                        <strong>{formatSignedCurrency(Number(payload[0].value))}</strong>
                        <div>{formatDate(String(label ?? ""))}</div>
                      </div>
                    ) : null}
                  />
                  <Line type="monotone" dataKey="change" name={changeMode === "month-by-month" ? "Change from previous snapshot" : "Change since beginning"} stroke={ORANGE} strokeWidth={2.65} dot={{ r: 2, fill: ORANGE }} activeDot={ACTIVE_DOT} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <EmptyState title="Record two snapshots to see changes" detail="Snapshots retain your balance on the chosen day." />}
        </Card>
      </div>
    </div>
  );
}
