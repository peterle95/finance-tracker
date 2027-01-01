import { useId } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { dailyBudgetDevelopment, formatCurrency, monthDays } from "../../shared/finance";
import type { FinanceDocument } from "../../shared/types";
import { Card } from "./ui";

const axisNumber = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const monthName = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function BudgetTooltip({
  active,
  payload,
  label
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; value?: string | number }>;
  label?: string | number;
}) {
  if (!active || !payload?.length) {
    return null;
  }

  const dailyTarget = payload.find((entry) => entry.dataKey === "dailyTarget")?.value ?? 0;
  const remainingBudget = payload.find((entry) => entry.dataKey === "remainingBudget")?.value ?? 0;
  return (
    <div className="ledger-budget-tooltip" role="status" aria-atomic="true">
      <strong><span className="ledger-budget-sr-only">Remaining budget: </span>{formatCurrency(Number(remainingBudget))}</strong>
      <span>Day {label} · Daily target: {formatCurrency(Number(dailyTarget))}</span>
    </div>
  );
}

export function BudgetDepletionChart({
  document,
  month,
  includeNegativeCarryover = false,
  carryoverMonths = 1,
  now: today = new Date()
}: {
  document: FinanceDocument;
  month: string;
  includeNegativeCarryover?: boolean;
  carryoverMonths?: number;
  now?: Date;
}) {
  const chartId = useId();
  const todayMonth = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  const todayDay = today.getDate();
  const isCurrent = month === todayMonth;
  const days = monthDays(month);
  const [year, monthNumber] = month.split("-").map(Number);
  const monthDate = new Date(Date.UTC(year, monthNumber - 1, 15));
  const points = dailyBudgetDevelopment(document, month, includeNegativeCarryover, today, carryoverMonths);
  const chartData = points.map((point) => ({
    ...point,
    positiveBalance: Math.max(point.remainingBudget, 0),
    negativeBalance: Math.min(point.remainingBudget, 0)
  }));

  return (
    <Card className="ledger-budget-chart" aria-labelledby={`${chartId}-heading`}>
      <div className="ledger-heading">
        <h2 className="ledger-h2" id={`${chartId}-heading`}>Budget depletion</h2>
        <span className="ledger-budget-pill">{isCurrent ? `Today · ${monthDay.format(today)}` : Number.isFinite(monthDate.getTime()) ? monthName.format(monthDate) : month}</span>
      </div>
      {chartData.length ? <>
        <div className="ledger-budget-plot">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart accessibilityLayer data={chartData} margin={{ top: 12, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={`${chartId}-positive`} x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--orange)" stopOpacity={0.19} /><stop offset="1" stopColor="var(--orange)" stopOpacity={0.025} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis type="number" dataKey="day" domain={[1, days]} ticks={[1, 5, 10, 15, 20, 25, days]} allowDecimals={false}
                tick={{ fill: "var(--axis)", fontSize: "0.86em" }} tickLine={false} axisLine={false} tickMargin={7}
                label={{ value: "Day of month", position: "insideBottom", fill: "var(--axis)", fontSize: "0.82em" }} height={42} />
              <YAxis tickFormatter={(value) => axisNumber.format(Number(value))} tick={{ fill: "var(--axis)", fontSize: "0.86em" }}
                tickLine={false} axisLine={false} width={37} />
              <Tooltip content={<BudgetTooltip />} defaultIndex={isCurrent ? todayDay - 1 : month < todayMonth ? days - 1 : 0}
                cursor={{ stroke: "var(--edge)", strokeDasharray: "3 3" }} isAnimationActive={false} />
              <ReferenceLine y={0} stroke="var(--edge)" />
              {isCurrent ? <ReferenceLine x={todayDay} stroke="var(--orange)" strokeDasharray="4 4"
                label={{ value: "Today", position: "insideTop", fill: "var(--axis)", fontSize: "0.82em" }} /> : null}
              <Area type="monotone" dataKey="positiveBalance" name="Positive balance" stroke="none" fill={`url(#${chartId}-positive)`}
                fillOpacity={1} baseValue={0} isAnimationActive={false} />
              <Area type="monotone" dataKey="negativeBalance" name="Negative balance" stroke="none" fill="var(--red)"
                fillOpacity={0.16} baseValue={0} isAnimationActive={false} />
              <Line type="monotone" dataKey="remainingBudget" name="Remaining budget" stroke="var(--orange)" strokeWidth={2.5} dot={false}
                activeDot={{ stroke: "var(--orange)", fill: "var(--paper)", strokeWidth: 2, r: 4 }} isAnimationActive={false} />
              <Line type="monotone" dataKey="dailyTarget" name="Daily target" stroke="var(--axis)" strokeWidth={1.5} strokeDasharray="4 5"
                dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
        <ul className="ledger-budget-keys" aria-label="Chart legend">
          <li data-series="balance">Flexible balance</li>
          <li data-series="target">Daily target</li>
          {chartData.some((point) => point.negativeBalance < 0) ? <li data-series="deficit">Negative balance</li> : null}
        </ul>
      </> : <p className="ledger-budget-empty">No data for this month yet.</p>}
    </Card>
  );
}
