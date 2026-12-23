import { FileCog, Keyboard, Moon, RefreshCw, ShieldAlert, SlidersHorizontal, Sun, Upload } from "lucide-react";
import { useState } from "react";
import type { DefaultBehaviorSettings } from "../../shared/behavior-settings";
import type { DefaultRangeSettings } from "../../shared/range-settings";
import { CATEGORY_SCOPES, travelMode } from "../../shared/travel-mode";
import type { CategoryScope, DataConnection, FinanceDocument, TravelModeSettings } from "../../shared/types";
import { DefaultBehaviorsDialog } from "./DefaultBehaviorsDialog";
import { DefaultRangesDialog } from "./DefaultRangesDialog";
import { Button, Card, PageHeader, ScopeSelect } from "./ui";
import type { KeyboardNavigationSettings } from "../keyboard-navigation";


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

  return (
    <div className="page">
      <PageHeader eyebrow="Application" title="Settings" description="Control where the app reads your data and how the workspace feels." />

      <div className="two-column">
        <Card>
          <div className="card-heading"><div><p className="eyebrow">Data connection</p><h2>Shared finance directory</h2></div><FileCog size={24} /></div>
          <p className="path-copy">{connection.path ?? "No file connected"}</p>
          <p className="muted-copy">Each change updates the JSON files that own it. Keep the whole directory synced with Android.</p>
          <div className="button-group settings-actions">
            <Button onClick={onChooseFile}><Upload size={16} /> Choose file</Button>
            <Button variant="secondary" onClick={onCreateFile}>Create new file</Button>
            <Button variant="ghost" onClick={onReload}><RefreshCw size={16} /> Reload</Button>
          </div>
          {connection.message ? <p className="error-copy">{connection.message}</p> : null}
        </Card>

        <Card>
          <div className="card-heading"><div><p className="eyebrow">Accessibility</p><h2>Keyboard navigation</h2></div><Keyboard size={22} /></div>
          <p className="muted-copy">Configure the keyboard hints used throughout the app.</p>
          <div className="form-grid compact-form">
            <label><span>Activation key</span><input aria-label="Activation key" value={keyboardNavigation.activationKey} maxLength={1} onChange={(event) => onKeyboardNavigationChange({ ...keyboardNavigation, activationKey: event.target.value })} />{activationKeyError ? <small className="error-copy">{activationKeyError}</small> : null}</label>
            <label><span>Hint alphabet</span><input aria-label="Hint alphabet" value={keyboardNavigation.hintAlphabet} onChange={(event) => onKeyboardNavigationChange({ ...keyboardNavigation, hintAlphabet: event.target.value })} />{hintAlphabetError ? <small className="error-copy">{hintAlphabetError}</small> : null}</label>
            <div className="form-actions span-two"><Button variant="ghost" onClick={onKeyboardNavigationReset}>Reset keyboard defaults</Button></div>
          </div>
        </Card>

        <Card>
          <div className="card-heading"><div><p className="eyebrow">Appearance</p><h2>Theme</h2></div>{theme === "dark" ? <Moon size={22} /> : <Sun size={22} />}</div>
          <p className="muted-copy">The modern emerald-and-gold palette is available in both high-contrast dark and light modes.</p>
          <div className="theme-choice">
            <button className={theme === "dark" ? "selected" : ""} onClick={() => onThemeChange("dark")}><Moon size={17} /> Dark emerald</button>
            <button className={theme === "light" ? "selected" : ""} onClick={() => onThemeChange("light")}><Sun size={17} /> Light canvas</button>
          </div>
          <label className="check-row motion-choice">
            <input type="checkbox" checked={reducedMotion} onChange={(event) => onReducedMotionChange(event.target.checked)} />
            <span>Reduce nonessential motion</span>
          </label>
          <p className="muted-copy">Disables springs, autoplay, and decorative transitions while keeping values and feedback visible.</p>
        </Card>

        <Card>
          <div className="card-heading"><div><p className="eyebrow">Workspace behavior</p><h2>Default ranges</h2></div><SlidersHorizontal size={22} /></div>
          <p className="muted-copy">Choose the default periods used by projections, carryover, and reports.</p>
          <Button variant="secondary" onClick={() => setDefaultRangesOpen(true)}><SlidersHorizontal size={16} /> Change default ranges</Button>
        </Card>

        <Card>
          <div className="card-heading"><div><p className="eyebrow">Net worth</p><h2>Default Net Worth</h2></div></div>
          <label><span>Default Net Worth</span><select value={String(document.budget_settings.defaultNetWorthPeriod ?? 12)} onChange={(event) => onDefaultNetWorthPeriodChange(event.target.value === "All" ? "All" : Number(event.target.value))}><option>3</option><option>6</option><option>12</option><option>24</option><option>All</option></select></label>
          <label><span>Default Net Worth Breakdown</span><select value={String(document.budget_settings.defaultNetWorthBreakdownPeriod ?? 12)} onChange={(event) => onDefaultNetWorthBreakdownPeriodChange(event.target.value === "All" ? "All" : Number(event.target.value))}><option>3</option><option>6</option><option>12</option><option>24</option><option>All</option></select></label>
        </Card>

        <Card>
          <div className="card-heading"><div><p className="eyebrow">Workspace behavior</p><h2>Default behaviors</h2></div><SlidersHorizontal size={22} /></div>
          <p className="muted-copy">Choose carryover, projection, net-worth, and report behavior used when screens open.</p>
          <Button variant="secondary" onClick={() => setDefaultBehaviorsOpen(true)}><SlidersHorizontal size={16} /> Change default behaviors</Button>
        </Card>
        <Card>
          <div className="card-heading"><div><p className="eyebrow">Workspace behavior</p><h2>Travel mode defaults</h2></div></div>
          <div className="form-grid compact-form">
            <ScopeSelect<CategoryScope> label="Default recording mode" scopes={CATEGORY_SCOPES} value={mode.defaultRecording} disabled={saving} onChange={(value) => onTravelModeChange({
              default_recording_mode: value,
              ...(!CATEGORY_SCOPES.some((scope) => scope === document.budget_settings.travel_mode?.recording_mode) ? { recording_mode: mode.recording } : {})
            })} />
            <ScopeSelect label="Default reporting scope" value={mode.defaultReporting} disabled={saving} onChange={(value) => onTravelModeChange({ default_reporting_scope: value })} />
            <div className="form-actions span-two"><Button variant="ghost" disabled={saving} onClick={() => onTravelModeChange({ recording_mode: mode.defaultRecording })}>Reset recording mode to default</Button></div>
          </div>
        </Card>
      </div>

      <DefaultRangesDialog open={defaultRangesOpen} settings={defaultRanges} onOpenChange={setDefaultRangesOpen} onSave={onDefaultRangesChange} />
      <DefaultBehaviorsDialog open={defaultBehaviorsOpen} settings={defaultBehaviors} onOpenChange={setDefaultBehaviorsOpen} onSave={onDefaultBehaviorsChange} />

      <Card className="notice-card">
        <ShieldAlert size={22} />
        <div>
          <h2>Syncthing safety</h2>
          <p>Avoid simultaneous edits on desktop and Android. Let the directory finish syncing before switching devices and enable Syncthing versioning for recovery.</p>
        </div>
      </Card>

      <Card>
        <div className="card-heading"><div><p className="eyebrow">Compatibility</p><h2>What this app preserves</h2></div></div>
        <div className="compatibility-grid">
          <span>Expenses: {document.expenses.length}</span>
          <span>Income records: {document.incomes.length}</span>
          <span>Expense categories: {document.categories.Expense.length + (document.travel_categories?.Expense.length ?? 0)}</span>
          <span>Income categories: {document.categories.Income.length + (document.travel_categories?.Income.length ?? 0)}</span>
          <span>AI settings: preserved but unused in v1</span>
          <span>Unknown JSON fields: retained on save</span>
        </div>
      </Card>
    </div>
  );
}
