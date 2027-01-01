import { ChartLine, FileCheck2, FolderOpen, Keyboard, Moon, Plane, Plus, RefreshCw, ShieldAlert, SlidersHorizontal, Sun, Upload, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { DefaultBehaviorSettings } from "../../shared/behavior-settings";
import type { DefaultRangeSettings } from "../../shared/range-settings";
import { CATEGORY_SCOPES, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { CategoryScope, DataConnection, FinanceDocument, TravelModeSettings } from "../../shared/types";
import type { KeyboardNavigationSettings } from "../keyboard-navigation";
import { DefaultBehaviorsDialog } from "./DefaultBehaviorsDialog";
import { DefaultRangesDialog } from "./DefaultRangesDialog";
import { Button, Card, PageHeader, ScopeSelect } from "./ui";
import "./SettingsScreen.css";

interface SettingsScreenProps {
  document: FinanceDocument;
  connection: DataConnection;
  theme: "dark" | "light";
  reducedMotion: boolean;
  defaultRanges: DefaultRangeSettings;
  defaultBehaviors: DefaultBehaviorSettings;
  saving?: boolean;
  onTravelModeChange(settings: TravelModeSettings): void;
  onThemeChange(theme: "dark" | "light"): void;
  onReducedMotionChange(reduced: boolean): void;
  onDefaultRangesChange(settings: DefaultRangeSettings): void;
  onDefaultBehaviorsChange(settings: DefaultBehaviorSettings): void;
  onDefaultNetWorthPeriodChange(value: number | "All"): void;
  onDefaultNetWorthBreakdownPeriodChange(value: number | "All"): void;
  onChooseFile(): void;
  onCreateFile(): void;
  onReload(): void;
  keyboardNavigation: KeyboardNavigationSettings;
  onKeyboardNavigationChange(settings: KeyboardNavigationSettings): void;
  onKeyboardNavigationReset(): void;
}

const reportViewLabels = {
  pie: "Category overview",
  history: "History",
  line: "Category trends",
  heatmap: "Weekday heatmap",
  pace: "Spending pace"
};
const netWorthPeriods = [3, 6, 12, 24, "All"] as const;

function SettingsCard({ id, label, title, icon: Icon, children }: {
  id: string;
  label: string;
  title: string;
  icon: LucideIcon;
  children: ReactNode;
}) {
  return (
    <Card className="ledger-settings-card" aria-labelledby={id}>
      <div className="ledger-heading ledger-settings-heading">
        <div><p className="ledger-label">{label}</p><h2 className="ledger-h2" id={id}>{title}</h2></div>
        <span className="ledger-settings-tile"><Icon className="ledger-icon" aria-hidden="true" /></span>
      </div>
      {children}
    </Card>
  );
}

function NetWorthPeriod({ label, value, onChange }: { label: string; value?: number | "All"; onChange(value: number | "All"): void }) {
  return (
    <label className="ledger-field">
      <span>{label}</span>
      <select className="ledger-control" aria-label={label} value={String(value ?? 12)} onChange={(event) => onChange(event.target.value === "All" ? "All" : Number(event.target.value))}>
        {netWorthPeriods.map((period) => <option key={period} value={period}>{period === "All" ? "All time" : `${period} months`}</option>)}
      </select>
    </label>
  );
}

export function SettingsScreen({
  document,
  connection,
  theme,
  reducedMotion,
  defaultRanges,
  defaultBehaviors,
  saving,
  onTravelModeChange,
  onThemeChange,
  onReducedMotionChange,
  onDefaultRangesChange,
  onDefaultBehaviorsChange,
  onDefaultNetWorthPeriodChange,
  onDefaultNetWorthBreakdownPeriodChange,
  onChooseFile,
  onCreateFile,
  onReload,
  keyboardNavigation,
  onKeyboardNavigationChange,
  onKeyboardNavigationReset
}: SettingsScreenProps) {
  const [defaultRangesOpen, setDefaultRangesOpen] = useState(false);
  const [defaultBehaviorsOpen, setDefaultBehaviorsOpen] = useState(false);
  const mode = travelMode(document.budget_settings);
  const activationKeyError = keyboardNavigation.activationKey.length !== 1 || keyboardNavigation.activationKey !== " " && /\s/.test(keyboardNavigation.activationKey)
    ? "Use one non-space key."
    : null;
  const alphabet = [...keyboardNavigation.hintAlphabet];
  const hintAlphabetError = alphabet.length < 2 || alphabet.some((key) => /\s/.test(key)) || new Set(alphabet).size !== alphabet.length
    ? "Use at least two unique, non-space characters."
    : null;
  const spaceActivation = keyboardNavigation.activationKey === " ";

  return (
    <div className="page ledger-page ledger-settings">
      <PageHeader title="Settings" description="Manage your data connection and workspace preferences."
        action={<Button type="button" variant="secondary" onClick={onReload}><RefreshCw className="ledger-icon" aria-hidden="true" /> Reload</Button>} />

      <div className="ledger-grid ledger-settings-grid">
        <SettingsCard id="settings-data-title" label="Data connection" title="Shared finance directory" icon={FolderOpen}>
          <p className="ledger-muted">To use this data on Android, keep the whole directory synced.</p>
          <div className="ledger-heading ledger-settings-path">
            <code>{connection.path ?? "No file connected"}</code>
            <span className="ledger-settings-status" data-connected={connection.isConnected}>{connection.isConnected ? "Connected" : "Not connected"}</span>
          </div>
          <div className="ledger-actions">
            <Button type="button" onClick={onChooseFile}><Upload className="ledger-icon" aria-hidden="true" /> Choose file</Button>
            <Button type="button" variant="secondary" onClick={onCreateFile}><Plus className="ledger-icon" aria-hidden="true" /> Create new file</Button>
          </div>
          <small className="ledger-muted">Changes update the JSON files that own them.</small>
          {connection.message ? <p className="ledger-settings-error" role="status">{connection.message}</p> : null}
        </SettingsCard>

        <SettingsCard id="settings-theme-title" label="Appearance" title="Theme" icon={theme === "dark" ? Moon : Sun}>
          <p className="ledger-muted">Choose a light or dark canvas.</p>
          <div className="ledger-segmented ledger-settings-themes" role="group" aria-label="Theme">
            <button type="button" aria-pressed={theme === "light"} onClick={() => onThemeChange("light")}><Sun className="ledger-icon" aria-hidden="true" /> Light canvas</button>
            <button type="button" aria-pressed={theme === "dark"} onClick={() => onThemeChange("dark")}><Moon className="ledger-icon" aria-hidden="true" /> Dark emerald</button>
          </div>
          <div className="ledger-settings-motion">
            <label className="ledger-check">
              <input type="checkbox" aria-describedby="settings-motion-help" checked={reducedMotion} onChange={(event) => onReducedMotionChange(event.target.checked)} />
              <span>Reduce nonessential motion</span>
            </label>
            <small className="ledger-muted" id="settings-motion-help">Turns off decorative animations and transitions.</small>
          </div>
        </SettingsCard>

        <SettingsCard id="settings-workspace-title" label="Workspace behavior" title="Workspace defaults" icon={SlidersHorizontal}>
          <div className="ledger-settings-rows">
            <div className="ledger-heading ledger-settings-row">
              <div><h3 className="ledger-h3">Default ranges</h3><small className="ledger-muted">Projection {defaultRanges.projectionMonths} months · Carryover {defaultRanges.carryoverMonths} months</small></div>
              <Button type="button" variant="secondary" onClick={() => setDefaultRangesOpen(true)}>Change default ranges</Button>
            </div>
            <div className="ledger-heading ledger-settings-row">
              <div><h3 className="ledger-h3">Default behaviors</h3><small className="ledger-muted">{defaultBehaviors.projectionMode === "net-worth" ? "Net worth trend" : "Target savings"} · {reportViewLabels[defaultBehaviors.reportView]}</small></div>
              <Button type="button" variant="secondary" onClick={() => setDefaultBehaviorsOpen(true)}>Change default behaviors</Button>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard id="settings-keyboard-title" label="Accessibility" title="Keyboard navigation" icon={Keyboard}>
          <div className="ledger-fields ledger-settings-fields">
            <label className="ledger-field">
              <span>Activation key</span>
              <span className="ledger-settings-key">
                <input className="ledger-control" aria-label="Activation key" aria-describedby="settings-key-help" aria-invalid={Boolean(activationKeyError)} value={keyboardNavigation.activationKey} maxLength={1} onChange={(event) => onKeyboardNavigationChange({ ...keyboardNavigation, activationKey: event.target.value })} />
                {spaceActivation ? <span className="ledger-settings-space" aria-hidden="true">Space</span> : null}
              </span>
              <small id="settings-key-help" className={activationKeyError ? "ledger-settings-error" : "ledger-muted"} aria-live="polite">
                {activationKeyError ?? (spaceActivation ? "Press Space to show hints" : `Press ${keyboardNavigation.activationKey.toUpperCase()} to show hints`)}
              </small>
            </label>
            <label className="ledger-field">
              <span>Hint alphabet</span>
              <input className="ledger-control" aria-label="Hint alphabet" aria-describedby="settings-alphabet-help" aria-invalid={Boolean(hintAlphabetError)} value={keyboardNavigation.hintAlphabet} onChange={(event) => onKeyboardNavigationChange({ ...keyboardNavigation, hintAlphabet: event.target.value })} />
              <small id="settings-alphabet-help" className={hintAlphabetError ? "ledger-settings-error" : "ledger-muted"} aria-live="polite">{hintAlphabetError ?? "Keys printed on hints"}</small>
            </label>
          </div>
          <Button type="button" variant="secondary" onClick={onKeyboardNavigationReset}>Reset keyboard defaults</Button>
        </SettingsCard>

        <SettingsCard id="settings-travel-title" label="Workspace behavior" title="Travel mode defaults" icon={Plane}>
          <div className="ledger-fields ledger-settings-fields">
            <ScopeSelect<CategoryScope> label="Default recording mode" scopes={CATEGORY_SCOPES} value={mode.defaultRecording} disabled={saving} onChange={(value) => onTravelModeChange({
              default_recording_mode: value,
              ...(!CATEGORY_SCOPES.some((scope) => scope === document.budget_settings.travel_mode?.recording_mode) ? { recording_mode: mode.recording } : {})
            })} />
            <ScopeSelect label="Default reporting scope" value={mode.defaultReporting} disabled={saving} onChange={(value) => onTravelModeChange({ default_reporting_scope: value })} />
          </div>
          <div className="ledger-heading ledger-settings-travel">
            <small className="ledger-muted">Recording mode: <strong>{SCOPE_LABELS[mode.recording]}</strong></small>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => onTravelModeChange({ recording_mode: mode.defaultRecording })}>Reset recording mode to default</Button>
          </div>
        </SettingsCard>

        <SettingsCard id="settings-net-worth-title" label="Net worth" title="Default Net Worth" icon={ChartLine}>
          <div className="ledger-fields ledger-settings-fields">
            <NetWorthPeriod label="Default Net Worth" value={document.budget_settings.defaultNetWorthPeriod} onChange={onDefaultNetWorthPeriodChange} />
            <NetWorthPeriod label="Default Net Worth Breakdown" value={document.budget_settings.defaultNetWorthBreakdownPeriod} onChange={onDefaultNetWorthBreakdownPeriodChange} />
          </div>
          <small className="ledger-muted">These periods are used when the net worth charts open.</small>
        </SettingsCard>

        <SettingsCard id="settings-compat-title" label="Compatibility" title="What this app preserves" icon={FileCheck2}>
          <dl className="ledger-settings-counts">
            <div><dt>Expenses</dt><dd>{document.expenses.length}</dd></div>
            <div><dt>Income records</dt><dd>{document.incomes.length}</dd></div>
            <div><dt>Expense categories</dt><dd>{document.categories.Expense.length + (document.travel_categories?.Expense.length ?? 0)}</dd></div>
            <div><dt>Income categories</dt><dd>{document.categories.Income.length + (document.travel_categories?.Income.length ?? 0)}</dd></div>
          </dl>
          <small className="ledger-muted">AI settings are preserved but unused in v1. Unknown JSON fields are retained on save.</small>
        </SettingsCard>

        <SettingsCard id="settings-sync-title" label="Sync" title="Syncthing safety" icon={ShieldAlert}>
          <p className="ledger-muted">Avoid editing on desktop and Android at the same time. Let the directory finish syncing before switching devices.</p>
          <small className="ledger-muted">Enable Syncthing versioning so you can recover earlier copies.</small>
        </SettingsCard>
      </div>

      <DefaultRangesDialog open={defaultRangesOpen} settings={defaultRanges} onOpenChange={setDefaultRangesOpen} onSave={onDefaultRangesChange} />
      <DefaultBehaviorsDialog open={defaultBehaviorsOpen} settings={defaultBehaviors} onOpenChange={setDefaultBehaviorsOpen} onSave={onDefaultBehaviorsChange} />
    </div>
  );
}
