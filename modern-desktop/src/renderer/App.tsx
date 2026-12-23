import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  LayoutDashboard,
  LineChart,
  Menu,
  Moon,
  ReceiptText,
  Settings,
  SlidersHorizontal,
  Target,
  TrendingUp,
  WalletCards
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cloneDocument } from "../shared/finance";
import { normalizeDefaultBehaviorSettings } from "../shared/behavior-settings";
import { normalizeDefaultRangeSettings } from "../shared/range-settings";
import type {
  DataConnection,
  DataConflict,
  DataLoadResult,
  FinanceDocument,
  FinanceTransaction,
  TransactionType,
  TravelModeSettings
} from "../shared/types";
import { BudgetScreen } from "./components/BudgetScreen";
import { CategoryLimitsScreen } from "./components/CategoryLimitsScreen";
import { ConflictResolver } from "./components/ConflictResolver";
import { DashboardScreen } from "./components/DashboardScreen";
import { GoalsScreen } from "./components/GoalsScreen";
import { NetWorthScreen } from "./components/NetWorthScreen";
import { ProjectionScreen } from "./components/ProjectionScreen";
import { ReconciliationScreen } from "./components/ReconciliationScreen";
import { ReportsScreen } from "./components/ReportsScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { TransactionEditor } from "./components/TransactionEditor";
import { TransactionsScreen } from "./components/TransactionsScreen";
import { Button, LoadingScreen } from "./components/ui";
import { DEFAULT_KEYBOARD_NAVIGATION, normalizeKeyboardNavigationSettings, useKeyboardNavigation, type KeyboardNavigationSettings } from "./keyboard-navigation";

function KeyboardNavigationFeedback({ active }: { active: boolean }) {
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "?" && active && !(document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement)) {
        event.preventDefault();
        setHelpOpen((open) => !open);
      }
      if (event.key === "Escape") setHelpOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);

  return <>
    {active ? <span className="keyboard-active-indicator" role="status">Keyboard mode</span> : null}
    {helpOpen ? <aside className="keyboard-help-overlay" aria-label="Keyboard navigation help">
      <button type="button" className="icon-button keyboard-help-dismiss" onClick={() => setHelpOpen(false)} aria-label="Dismiss keyboard help">×</button>
      <strong>Keyboard mode</strong>
      <span>Type a hint to activate it. Press ? to hide this help.</span>
    </aside> : null}
  </>;
}

type Page = "dashboard" | "transactions" | "budget" | "category-limits" | "goals" | "reports" | "net-worth" | "projection" | "reconciliation" | "settings";
type Theme = "dark" | "light";

const navigation: Array<{ page: Page; label: string; icon: typeof LayoutDashboard }> = [
  { page: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { page: "transactions", label: "Transactions", icon: ReceiptText },
  { page: "budget", label: "Budget", icon: WalletCards },
  { page: "category-limits", label: "Categories", icon: SlidersHorizontal },
  { page: "goals", label: "Goals", icon: Target },
  { page: "reports", label: "Reports", icon: BarChart3 },
  { page: "net-worth", label: "Net worth", icon: LineChart },
  { page: "projection", label: "Projection", icon: TrendingUp },
  { page: "reconciliation", label: "Reconciliation", icon: FileCheck2 }
];

interface EditorState {
  type: TransactionType;
  transaction?: FinanceTransaction;
  document: FinanceDocument;
}

function initialTheme(): Theme {
  const stored = localStorage.getItem("finance-tracker-theme");
  if (stored === "light" || stored === "dark") {
    return stored;
  }
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

function initialReducedMotion(): boolean {
  return localStorage.getItem("finance-tracker-reduced-motion") === "true";
}

function initialKeyboardNavigation(): KeyboardNavigationSettings {
  try {
    return normalizeKeyboardNavigationSettings(JSON.parse(localStorage.getItem("finance-tracker-keyboard-navigation") ?? "null"));
  } catch {
    return DEFAULT_KEYBOARD_NAVIGATION;
  }
}

export function App() {
  const [financeDocument, setDocument] = useState<FinanceDocument | null>(null);
  const [connection, setConnection] = useState<DataConnection>({ path: null, isConnected: false });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState<Page>("dashboard");
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  const [keyboardSettings, setKeyboardSettings] = useState<KeyboardNavigationSettings>(initialKeyboardNavigation);
  const [collapsed, setCollapsed] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | undefined>(undefined);
  const [conflicts, setConflicts] = useState<DataConflict[]>([]);
  const [conflictFile, setConflictFile] = useState<string | null>(null);
  const editorReturnFocus = useRef<HTMLElement | null>(null);
  const conflictReturnFocus = useRef<HTMLElement | null>(null);
  const effectiveKeyboardSettings = normalizeKeyboardNavigationSettings(keyboardSettings);
  const keyboardNavigation = useKeyboardNavigation({ activationKey: effectiveKeyboardSettings.activationKey, alphabet: effectiveKeyboardSettings.hintAlphabet });

  function updateKeyboardSettings(settings: KeyboardNavigationSettings) {
    setKeyboardSettings(settings);
    localStorage.setItem("finance-tracker-keyboard-navigation", JSON.stringify(settings));
  }

  useEffect(() => {
    window.document.documentElement.dataset.theme = theme;
    localStorage.setItem("finance-tracker-theme", theme);
  }, [theme]);

  useEffect(() => {
    window.document.documentElement.dataset.reducedMotion = String(reducedMotion);
    localStorage.setItem("finance-tracker-reduced-motion", String(reducedMotion));
  }, [reducedMotion]);

  useEffect(() => {
    void loadData();
  }, []);

  function showToast(message: string, transient = false) {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    if (transient) toastTimer.current = window.setTimeout(() => setToast(""), 2000);
  }

  function applyLoadResult(result: DataLoadResult, success = "") {
    setDocument(result.document);
    setConnection(result.connection);
    const nextConflicts = result.conflicts ?? [];
    setConflicts(nextConflicts);
    const conflictWarnings = new Set(nextConflicts.map((conflict) => `Ignored conflict file: ${conflict.fileName}`));
    const warning = result.warnings?.filter((message) => !conflictWarnings.has(message)).join(" ");
    showToast(warning || success, !warning && Boolean(success));
    setLoading(false);
  }

  async function loadData() {
    setLoading(true);
    try {
      applyLoadResult(await window.finance.load());
    } catch {
      applyLoadResult({
        document: null,
        connection: {
          path: null,
          isConnected: false,
          message: "The desktop bridge could not load the finance data."
        }
      });
    }
  }

  async function chooseDataFile() {
    setLoading(true);
    applyLoadResult(await window.finance.chooseDataFile());
  }

  async function createDataFile() {
    setLoading(true);
    applyLoadResult(await window.finance.createDataFile());
  }

  async function persist(next: FinanceDocument, previous = financeDocument) {
    if (!previous) {
      return;
    }
    if (previous === financeDocument) setDocument(next);
    setSaving(true);
    try {
      const result = await window.finance.saveDocument(previous, next);
      applyLoadResult(result, "Saved to the shared finance file.");
    } catch (error) {
      setDocument((current) => current === next ? previous : current);
      showToast(error instanceof Error ? error.message : "Save failed. Reload the file before trying again.");
    } finally {
      setSaving(false);
    }
  }

  function saveTransaction(type: TransactionType, transaction: FinanceTransaction, original?: FinanceTransaction) {
    const previous = editor?.document;
    if (!previous) {
      return;
    }
    const currentSource = type === "Expense" ? previous.expenses : previous.incomes;
    const next = cloneDocument(previous);
    const source = type === "Expense" ? next.expenses : next.incomes;
    const index = transaction.id
      ? source.findIndex((entry) => entry.id === transaction.id)
      : original ? currentSource.indexOf(original) : -1;
    if (original && index < 0) {
      showToast("This transaction changed. Reload the data before editing.");
      return;
    }
    if (index >= 0) {
      source[index] = transaction;
    } else {
      source.push(transaction);
    }
    void persist(next, previous);
  }

  function deleteTransaction(type: TransactionType, transaction: FinanceTransaction) {
    if (!financeDocument || !window.confirm("Delete this transaction from the shared finance file?")) {
      return;
    }
    const next = cloneDocument(financeDocument);
    const source = type === "Expense" ? next.expenses : next.incomes;
    const index = source.findIndex((entry) => entry.id && entry.id === transaction.id);
    if (index >= 0) {
      source.splice(index, 1);
    } else {
      const fallback = source.indexOf(transaction);
      if (fallback >= 0) {
        source.splice(fallback, 1);
      }
    }
    void persist(next);
  }

  async function exportText(defaultName: string, text: string) {
    const filePath = await window.finance.exportText(defaultName, text);
    if (filePath) {
      showToast("Report exported.", true);
    }
  }

  function navigate(next: Page) {
    setPage(next);
  }

  function openEditor(type: TransactionType, transaction?: FinanceTransaction) {
    if (!financeDocument) return;
    editorReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setEditor({ type, transaction, document: financeDocument });
  }

  useEffect(() => {
    if (!editor && editorReturnFocus.current) {
      editorReturnFocus.current.focus();
      editorReturnFocus.current = null;
    }
  }, [editor]);

  useEffect(() => {
    if (!conflictFile && conflictReturnFocus.current) {
      if (conflictReturnFocus.current.isConnected) conflictReturnFocus.current.focus();
      else document.querySelector<HTMLElement>(".conflict-notice, .topbar button, .connect-actions button")?.focus();
      conflictReturnFocus.current = null;
    }
  }, [conflictFile]);

  const conflictNotice = <>
    {toast || conflicts.length ? <div className="toast" role="status" aria-live="polite">
      {toast ? <div>{toast}</div> : null}
      {conflicts.length ? <button className="conflict-notice" disabled={saving} aria-label="Resolve sync conflicts" onClick={() => {
        conflictReturnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setConflictFile(conflicts[0].fileName);
      }}>
        Ignored conflict file: {conflicts[0].fileName}
        <strong>Review and resolve{conflicts.length > 1 ? ` (${conflicts.length} files)` : ""}</strong>
      </button> : null}
    </div> : null}
    {conflictFile ? <ConflictResolver fileName={conflictFile} conflicts={conflicts} onClose={() => setConflictFile(null)} onResolved={(result) => {
      applyLoadResult(result, "Sync conflict resolved.");
      setConflictFile(null);
    }} /> : null}
  </>;

  if (loading) {
    return <LoadingScreen />;
  }

  if (!financeDocument) {
    return (
      <main className="connect-screen">
        <div className="connect-orb" />
        <section className="connect-card">
          <div className="brand-mark">F</div>
          <p className="eyebrow">Finance Tracker Modern</p>
          <h1>Connect your shared finance directory</h1>
          <p>Choose a directory containing modern finance data files or a legacy <code>finance_data.json</code> to migrate.</p>
          {connection.message ? <p className="error-copy">{connection.message}</p> : null}
          <div className="connect-actions">
            <Button onClick={() => void chooseDataFile()}>Choose data directory</Button>
            <Button variant="secondary" onClick={() => void createDataFile()}>Create in directory</Button>
          </div>
          <small>Legacy finance_data.json files are left untouched after migration.</small>
        </section>
        {conflictNotice}
      </main>
    );
  }

  const activeDocument = financeDocument;
  const defaultRanges = normalizeDefaultRangeSettings(activeDocument.budget_settings.default_ranges);
  const defaultBehaviors = normalizeDefaultBehaviorSettings(activeDocument.budget_settings.default_behaviors);

  function updateTravelMode(settings: TravelModeSettings) {
    const updated = cloneDocument(activeDocument);
    updated.budget_settings.travel_mode = { ...updated.budget_settings.travel_mode, ...settings };
    void persist(updated);
  }

  function content() {
    switch (page) {
      case "transactions":
        return <TransactionsScreen document={activeDocument} onAdd={openEditor} onEdit={openEditor} onDelete={deleteTransaction} />;
      case "budget":
        return <BudgetScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onSave={(next) => void persist(next)} />;
      case "category-limits":
        return <CategoryLimitsScreen document={activeDocument} saving={saving} onModeChange={(mode) => updateTravelMode({ recording_mode: mode })} onSave={(next) => void persist(next)} />;
      case "goals":
        return <GoalsScreen document={activeDocument} onSave={(next) => void persist(next)} onExport={(name, text) => void exportText(name, text)} />;
      case "reports":
        return <ReportsScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onExport={(name, text) => void exportText(name, text)} />;
      case "net-worth":
        return <NetWorthScreen document={activeDocument} defaultBehaviors={defaultBehaviors} defaultNetWorthPeriod={activeDocument.budget_settings.defaultNetWorthPeriod} defaultNetWorthBreakdownPeriod={activeDocument.budget_settings.defaultNetWorthBreakdownPeriod} onSave={(next) => void persist(next)} onExport={(name, text) => void exportText(name, text)} />;
      case "projection":
        return <ProjectionScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onExport={(name, text) => void exportText(name, text)} />;
      case "reconciliation":
        return <ReconciliationScreen document={activeDocument} onSave={(next) => void persist(next)} />;
      case "settings":
        return <SettingsScreen document={activeDocument} connection={connection} theme={theme} reducedMotion={reducedMotion} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} saving={saving} onTravelModeChange={updateTravelMode} keyboardNavigation={keyboardSettings} onKeyboardNavigationChange={updateKeyboardSettings} onKeyboardNavigationReset={() => updateKeyboardSettings(DEFAULT_KEYBOARD_NAVIGATION)} onThemeChange={setTheme} onReducedMotionChange={setReducedMotion} onDefaultRangesChange={(next) => {
          const updated = cloneDocument(activeDocument);
          updated.budget_settings.default_ranges = next;
          void persist(updated);
        }} onDefaultBehaviorsChange={(next) => {
          const updated = cloneDocument(activeDocument);
          updated.budget_settings.default_behaviors = next;
          void persist(updated);
        }} onDefaultNetWorthPeriodChange={(value) => { const updated = cloneDocument(activeDocument); updated.budget_settings.defaultNetWorthPeriod = value; void persist(updated); }} onDefaultNetWorthBreakdownPeriodChange={(value) => { const updated = cloneDocument(activeDocument); updated.budget_settings.defaultNetWorthBreakdownPeriod = value; void persist(updated); }} onChooseFile={() => void chooseDataFile()} onCreateFile={() => void createDataFile()} onReload={() => void loadData()} />;
      case "dashboard":
      default:
        return <DashboardScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onAddTransaction={openEditor} onNavigate={(next) => navigate(next as Page)} />;
    }
  }

  return (
    <div className={"app-shell " + (collapsed ? "sidebar-collapsed" : "")}>
      <KeyboardNavigationFeedback active={keyboardNavigation.active} />
      <aside className="sidebar" data-keyboard-region="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark">F</div>
          <div className="brand-copy"><strong>Finance</strong><span>Tracker Modern</span></div>
          <button className="icon-button sidebar-toggle" onClick={() => setCollapsed((value) => !value)} aria-label="Toggle navigation">
            {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
          </button>
        </div>
        <nav>
          <p className="nav-label">Workspace</p>
          {navigation.map((entry) => {
            const Icon = entry.icon;
            return <button key={entry.page} className={page === entry.page ? "active" : ""} onClick={() => navigate(entry.page)}><Icon size={18} /><span>{entry.label}</span></button>;
          })}
          <p className="nav-label nav-lower">Application</p>
          <button className={page === "settings" ? "active" : ""} onClick={() => navigate("settings")}><Settings size={18} /><span>Settings</span></button>
        </nav>
        <div className="sidebar-footer">
          <span className="connection-dot" />
          <div><strong>Connected</strong><span>{connection.path?.split(/[\\/]/).at(-1) ?? "finance_data.json"}</span></div>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar" data-keyboard-region="header">
          <button className="icon-button mobile-menu" onClick={() => setCollapsed((value) => !value)} aria-label="Toggle menu"><Menu size={20} /></button>
          <div className="topbar-path"><span className="connection-dot" />{connection.path ?? "No connected file"}</div>
          <div className="topbar-actions">
            {saving ? <span className="saving-status">Saving…</span> : null}
            <button className="icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label="Toggle theme"><Moon size={18} /></button>
          </div>
        </header>
        {conflictNotice}
        <div className="page-scroll" data-keyboard-region="main">{content()}</div>
      </main>

      {editor ? (
        <TransactionEditor
          open
          document={editor.document}
          type={editor.type}
          transaction={editor.transaction}
          onOpenChange={(open) => { if (!open) setEditor(null); }}
          onSubmit={saveTransaction}
        />
      ) : null}
    </div>
  );
}
