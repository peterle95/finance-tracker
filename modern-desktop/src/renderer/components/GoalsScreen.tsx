import { Archive, Download, Flag, PiggyBank, Plus, Sparkles, Target, Trash2, WalletCards } from "lucide-react";
import { useId, useRef, useState } from "react";
import {
  autoDistributeGoals,
  cloneDocument,
  formatCurrency,
  getGoals,
  goalSummary,
  isoToday,
  monthDays,
  monthlyGoalAllocation,
  roundCurrency,
  setMonthlyGoalAllocation
} from "../../shared/finance";
import type { FinanceDocument, SavingsGoal } from "../../shared/types";
import { Button, Card, PageHeader } from "./ui";
import "./GoalsScreen.css";

interface GoalsScreenProps {
  document: FinanceDocument;
  onSave(document: FinanceDocument): void;
  onExport(defaultName: string, text: string): void;
}

const newGoal = (): SavingsGoal => ({
  name: "",
  target_amount: 0,
  allocated_amount: 0,
  priority: "Medium",
  description: "",
  target_date: ""
});

const goalFilters = ["All", "Active", "Completed"] as const;

function goalsReport(document: FinanceDocument): string {
  const goals = getGoals(document);
  const summary = goalSummary(document);
  const rows = [
    "SAVINGS GOALS REPORT",
    "",
    "Total savings: " + formatCurrency(summary.totalSavings),
    "Allocated: " + formatCurrency(summary.allocated),
    "Unallocated: " + formatCurrency(summary.unallocated),
    "",
    ...goals.map((goal) => {
      const progress = goal.target_amount ? Math.min((goal.allocated_amount / goal.target_amount) * 100, 100) : 0;
      return goal.name + ": " + formatCurrency(goal.allocated_amount) + " / "
        + formatCurrency(goal.target_amount) + " (" + progress.toFixed(1) + "%)";
    })
  ];
  return rows.join("\n");
}

export function GoalsScreen({ document, onSave, onExport }: GoalsScreenProps) {
  const goals = getGoals(document);
  const summary = goalSummary(document);
  const [draft, setDraft] = useState<SavingsGoal>(newGoal);
  const [filter, setFilter] = useState<typeof goalFilters[number]>("All");
  const [editingGoal, setEditingGoal] = useState<string | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const now = new Date();
  const month = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  const monthlyPlan = roundCurrency((document.budget_settings.daily_savings_goal ?? 0) * monthDays(month));
  const goalRows = goals.map((goal, index) => ({
    goal,
    index,
    key: `${index}-${goal.name}`,
    complete: goal.allocated_amount >= goal.target_amount,
    monthly: monthlyGoalAllocation(goal, now)
  })).sort((first, second) => Number(second.goal.priority === "High") - Number(first.goal.priority === "High"));
  const visibleGoals = goalRows.filter(({ complete, key }) => filter === "All" || key === editingGoal || complete === (filter === "Completed"));
  const monthlyAllocated = roundCurrency(goalRows.reduce((total, { monthly }) => total + (monthly.isComplete ? monthly.amount ?? 0 : 0), 0));
  const monthlyDifference = roundCurrency(monthlyPlan - monthlyAllocated);
  const planProgress = monthlyPlan > 0 ? Math.round((monthlyAllocated / monthlyPlan) * 100) : 0;
  const metrics = [
    { label: "Total savings", value: formatCurrency(summary.totalSavings), detail: "Managed in Budget", Icon: WalletCards },
    { label: "Allocated", value: formatCurrency(summary.allocated), detail: summary.completedGoals + " complete goal(s)", Icon: Target },
    { label: "Still available", value: formatCurrency(summary.unallocated), detail: "Ready to allocate", Icon: PiggyBank },
    { label: "Active goals", value: summary.activeGoals, detail: summary.totalGoals + " total", Icon: Flag }
  ];

  function saveGoals(nextGoals: SavingsGoal[]) {
    const next = cloneDocument(document);
    next.budget_settings.savings_goals = nextGoals;
    onSave(next);
  }

  function addGoal(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.name.trim() || draft.target_amount <= 0) {
      return;
    }
    saveGoals([...goals, { ...draft, name: draft.name.trim() }]);
    setDraft(newGoal());
    if (filter === "Completed") setFilter("Active");
  }

  function updateGoal(index: number, update: (goal: SavingsGoal) => SavingsGoal) {
    saveGoals(goals.map((goal, row) => row === index ? update(goal) : goal));
  }

  function archiveGoal(index: number) {
    const goal = goals[index];
    if (!window.confirm(`Archive “${goal.name}”? This removes the goal. No copy is saved, and it can’t be restored.`)) {
      return;
    }
    const next = cloneDocument(document);
    next.budget_settings.savings_goals = goals.filter((_goal, row) => row !== index);
    const archived = Array.isArray(next.budget_settings.archived_savings_goals)
      ? next.budget_settings.archived_savings_goals
      : [];
    next.budget_settings.archived_savings_goals = [...archived, { ...goal, archived_at: isoToday() }];
    setEditingGoal(null);
    onSave(next);
  }

  function deleteGoal(index: number) {
    setEditingGoal(null);
    saveGoals(goals.filter((_goal, row) => row !== index));
  }

  return (
    <div className="page ledger-page ledger-goals">
      <PageHeader
        title="Savings goals"
        description="Allocate the savings balance you already own toward the things that matter most."
        action={
          <>
            <Button type="button" variant="secondary" onClick={() => onExport("savings_goals_report_" + isoToday() + ".txt", goalsReport(document))}>
              <Download className="ledger-icon" aria-hidden="true" /> Export report
            </Button>
            <Button type="button" onClick={() => nameInput.current?.focus()}><Plus className="ledger-icon" aria-hidden="true" /> New goal</Button>
          </>
        }
      />

      <section className="ledger-grid ledger-grid-4 ledger-goal-metrics" aria-label="Savings summary">
        {metrics.map(({ label, value, detail, Icon }) => (
          <Card className="ledger-goal-metric" key={label}>
            <div className="ledger-goal-metric-top">
              <h2 className="ledger-label">{label}</h2>
              <span className="ledger-goal-metric-icon"><Icon className="ledger-icon" aria-hidden="true" /></span>
            </div>
            <div className="ledger-goal-metric-copy">
              <strong className="ledger-goal-value">{value}</strong>
              <small className="ledger-muted">{detail}</small>
            </div>
          </Card>
        ))}
      </section>

      <div className="ledger-grid ledger-goal-layout">
        <Card aria-labelledby={headingId + "-list"}>
          <div className="ledger-heading">
            <h2 id={headingId + "-list"} className="ledger-h2">Goal progress</h2>
            <div className="ledger-segmented ledger-goal-filters" role="group" aria-label="Filter savings goals">
              {goalFilters.map((status) => (
                <button key={status} type="button" aria-pressed={status === filter} aria-controls={headingId + "-rows"} onClick={() => {
                  setEditingGoal(null);
                  setFilter(status);
                }}>
                  {status}
                </button>
              ))}
            </div>
          </div>
          <div className="ledger-goal-list" id={headingId + "-rows"}>
            {visibleGoals.length ? visibleGoals.map(({ goal, index, key, complete, monthly }) => {
              const progress = goal.target_amount > 0 ? Math.max(0, Math.min((goal.allocated_amount / goal.target_amount) * 100, 100)) : 0;
              const canAllocateThisMonth = monthly.amount !== null && roundCurrency(monthly.amount) <= roundCurrency(summary.unallocated);
              const goalId = headingId + "-goal-" + index;
              return (
                <article className="ledger-goal-item" key={key} aria-labelledby={goalId} onBlur={(event) => {
                  if (editingGoal === key && !event.currentTarget.contains(event.relatedTarget)) setEditingGoal(null);
                }}>
                  <div className="ledger-heading ledger-goal-item-heading">
                    <div className="ledger-goal-identity">
                      <span className="ledger-goal-tile"><Target className="ledger-icon" aria-hidden="true" /></span>
                      <div>
                        <h3 id={goalId} className="ledger-h3">{goal.name}</h3>
                        <small className="ledger-muted">{goal.target_date || "No target date"}</small>
                      </div>
                    </div>
                    <div className="ledger-actions ledger-goal-item-actions">
                      <button type="button" className="ledger-icon-btn" onClick={() => archiveGoal(index)} aria-label="Archive goal" title="Archive goal (removes it without a saved copy)"><Archive className="ledger-icon" aria-hidden="true" /></button>
                      <button type="button" className="ledger-icon-btn ledger-goal-delete" onClick={() => deleteGoal(index)} aria-label="Delete goal" title="Delete goal"><Trash2 className="ledger-icon" aria-hidden="true" /></button>
                    </div>
                  </div>
                  {goal.description ? <p className="ledger-muted">{goal.description}</p> : null}
                  <div className="ledger-heading ledger-goal-progress-label">
                    <div><strong>{formatCurrency(goal.allocated_amount)}</strong> <span className="ledger-muted">of {formatCurrency(goal.target_amount)}</span></div>
                    <div className="ledger-goal-badges">
                      <span className="ledger-goal-chip">{goal.priority ?? "Medium"} priority</span>
                      {complete ? <span className="ledger-goal-chip ledger-goal-complete">Completed</span> : monthly.isOverdue ? <span className="ledger-goal-chip ledger-goal-overdue">Overdue</span> : null}
                    </div>
                  </div>
                  <div className="ledger-goal-track" role="progressbar" aria-label={`${goal.name} progress`} aria-valuenow={progress}>
                    <span style={{ width: progress + "%" }} />
                  </div>
                  <small className="ledger-muted">{progress.toFixed(0)}% complete</small>
                  <div className="ledger-goal-controls" onFocus={() => setEditingGoal(key)}>
                    <label className="ledger-field"><span>Allocated</span><input className="ledger-control" type="number" step="0.01" inputMode="decimal" value={goal.allocated_amount} onChange={(event) => updateGoal(index, (current) => ({ ...current, allocated_amount: Number(event.target.value), monthly_allocation: undefined }))} /></label>
                    <label className="ledger-field"><span>Target</span><input className="ledger-control" type="number" step="0.01" inputMode="decimal" value={goal.target_amount} onChange={(event) => updateGoal(index, (current) => ({ ...current, target_amount: Number(event.target.value) }))} /></label>
                    <label className="ledger-field"><span>Target date</span><input className="ledger-control" type="date" value={goal.target_date ?? ""} onChange={(event) => updateGoal(index, (current) => ({ ...current, target_date: event.target.value }))} /></label>
                  </div>
                  <div className="ledger-heading ledger-goal-monthly">
                    <div className="ledger-goal-monthly-copy">
                      <p className="ledger-label">This month</p>
                      <strong>{monthly.isComplete
                        ? "Monthly allocation complete"
                        : monthly.isOverdue
                          ? "Overdue: " + formatCurrency(Math.max(goal.target_amount - goal.allocated_amount, 0)) + " remaining"
                          : monthly.amount !== null
                            ? "Allocate " + formatCurrency(monthly.amount)
                            : complete
                              ? "Goal fully allocated"
                              : "Set a target date for monthly advice"}</strong>
                      {monthly.isComplete
                        ? <small className="ledger-muted">{formatCurrency(monthly.amount ?? 0)} allocated for {monthly.month}</small>
                        : monthly.amount !== null && !canAllocateThisMonth
                          ? <small className="ledger-muted">Only {formatCurrency(summary.unallocated)} is unallocated</small>
                          : null}
                    </div>
                    {monthly.isComplete ? (
                      <Button type="button" variant="secondary" onClick={() => updateGoal(index, (current) => setMonthlyGoalAllocation(current, monthly, false))}>Undo</Button>
                    ) : monthly.amount !== null ? (
                      <Button type="button" variant="secondary" disabled={!canAllocateThisMonth} onClick={() => updateGoal(index, (current) => setMonthlyGoalAllocation(current, monthly, true))}>
                        Allocate {formatCurrency(monthly.amount)}
                      </Button>
                    ) : null}
                  </div>
                </article>
              );
            }) : (
              <div className="ledger-goal-empty">
                <span className="ledger-goal-tile"><Target className="ledger-icon" aria-hidden="true" /></span>
                <h3 className="ledger-h3">{filter === "Active" ? "No active goals" : filter === "Completed" ? "No completed goals" : "Give your savings a purpose"}</h3>
                <p className="ledger-muted">{filter === "Completed" ? "Fully funded goals will appear here." : "Create a goal, then allocate part of the savings balance to it."}</p>
              </div>
            )}
          </div>
        </Card>

        <div className="ledger-grid ledger-goal-side">
          <Card aria-labelledby={headingId + "-plan"}>
            <div className="ledger-heading">
              <h2 id={headingId + "-plan"} className="ledger-h2">Monthly savings plan</h2>
              <span className="ledger-goal-chip">{now.toLocaleDateString("en-US", { month: "short", year: "numeric" })}</span>
            </div>
            <div className="ledger-goal-plan">
              <h3 className="ledger-h3">Allocated this month</h3>
              <div className="ledger-heading ledger-goal-plan-value">
                <strong className="ledger-goal-value">{formatCurrency(monthlyAllocated)}</strong>
                {monthlyPlan > 0 && <span>{planProgress}% of plan</span>}
              </div>
              {monthlyPlan > 0 && (
                <div className="ledger-goal-track" role="progressbar" aria-label="Monthly savings plan progress" aria-valuenow={Math.min(100, Math.max(0, planProgress))}>
                  <span style={{ width: Math.min(100, Math.max(0, planProgress)) + "%" }} />
                </div>
              )}
              <p className="ledger-muted">Only recorded monthly allocations count toward this plan.</p>
            </div>
            <dl className="ledger-goal-plan-rows">
              <div><dt>Planned savings</dt><dd>{monthlyPlan > 0 ? formatCurrency(monthlyPlan) : "Not set"}</dd></div>
              {monthlyPlan > 0 && <div><dt>{monthlyDifference < 0 ? "Above plan" : "Left to allocate this month"}</dt><dd>{formatCurrency(Math.abs(monthlyDifference))}</dd></div>}
            </dl>
            <div className="ledger-goal-distribute">
              <h3 className="ledger-h3">Unallocated savings</h3>
              <p className="ledger-muted">Put available savings toward your highest-priority goals first.</p>
              <Button type="button" variant="secondary" onClick={() => saveGoals(autoDistributeGoals(document))}><Sparkles className="ledger-icon" aria-hidden="true" /> Auto-distribute</Button>
            </div>
          </Card>

          <Card className="ledger-goal-create" aria-labelledby={headingId + "-create"}>
            <div className="ledger-goal-create-heading">
              <p className="ledger-label">New goal</p>
              <h2 id={headingId + "-create"} className="ledger-h2">What are you saving for?</h2>
            </div>
            <form className="ledger-form" onSubmit={addGoal} aria-labelledby={headingId + "-create"}>
              <label className="ledger-field"><span>Name</span><input ref={nameInput} className="ledger-control" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Emergency fund" /></label>
              <div className="ledger-fields">
                <label className="ledger-field"><span>Target amount</span><input className="ledger-control" type="number" step="0.01" min="0" inputMode="decimal" value={draft.target_amount || ""} onChange={(event) => setDraft({ ...draft, target_amount: Number(event.target.value) })} /></label>
                <label className="ledger-field"><span>Priority</span><select className="ledger-control" value={draft.priority} onChange={(event) => setDraft({ ...draft, priority: event.target.value as SavingsGoal["priority"] })}><option>High</option><option>Medium</option><option>Low</option></select></label>
              </div>
              <label className="ledger-field"><span>Target date</span><input className="ledger-control" type="date" value={draft.target_date ?? ""} onChange={(event) => setDraft({ ...draft, target_date: event.target.value })} /></label>
              <label className="ledger-field"><span>Note</span><textarea className="ledger-control" value={draft.description ?? ""} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="Why this matters" rows={4} /></label>
              <div className="ledger-actions ledger-goal-form-actions"><Button type="submit"><Plus className="ledger-icon" aria-hidden="true" /> Create goal</Button></div>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
}
