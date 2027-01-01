import {
  BarChart3,
  ChevronDown,
  FileCheck2,
  Layers,
  LayoutDashboard,
  LineChart,
  LoaderCircle,
  Menu,
  Moon,
  PanelLeft,
  ReceiptText,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  Target,
  TrendingUp,
  WalletCards,
  X
} from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cloneDocument, formatCurrency } from "../shared/finance";
import { normalizeDefaultBehaviorSettings } from "../shared/behavior-settings";
import { normalizeDefaultRangeSettings } from "../shared/range-settings";
import { categoryLabels, REPORTING_SCOPES, SCOPE_LABELS, scopeOf, travelMode } from "../shared/travel-mode";
import type {
  DataConnection,
  DataConflict,
  DataLoadResult,
  FinanceDocument,
  FinanceTransaction,
  ReportingScope,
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
import { Button } from "./components/ui";
import { DEFAULT_KEYBOARD_NAVIGATION, normalizeKeyboardNavigationSettings, useKeyboardNavigation, type KeyboardNavigationSettings } from "./keyboard-navigation";
import "./ledger-shell.css";

const searchResultLimit = 20;

function LedgerBrand() {
  const gradient = useId();
  return <div className="ledger-brand">
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <defs><linearGradient id={gradient} x2=".2" y2="1"><stop stopColor="#ffab0c" /><stop offset="1" stopColor="#ff7300" /></linearGradient></defs>
      <path fill={`url(#${gradient})`} fillRule="evenodd" d="M20 5C25-2 32 1 32 8C39 8 42 15 35 20C42 25 39 32 32 32C32 39 25 42 20 35C15 42 8 39 8 32C1 32-2 25 5 20C-2 15 1 8 8 8C8 1 15-2 20 5ZM20 10Q19 19 10 20Q19 21 20 30Q21 21 30 20Q21 19 20 10Z" />
    </svg>
    <strong>Finance Tracker</strong>
  </div>;
}

function TransactionSearch({ financeDocument, onEdit }: {
  financeDocument: FinanceDocument;
  onEdit: (type: TransactionType, transaction: FinanceTransaction, returnFocus: HTMLInputElement | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const search = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const resultsPanel = useRef<HTMLDivElement>(null);
  const resultsId = useId();
  const term = query.trim().toLocaleLowerCase();
  const visible = open && term.length > 0;
  const searchIndex = useMemo(() => {
    if (!visible) return [];
    const labels = categoryLabels(financeDocument, "all", ["Expense", "Income"]);
    return (["Expense", "Income"] as const).flatMap((type) =>
      (type === "Expense" ? financeDocument.expenses : financeDocument.incomes)
        .map((transaction) => {
          const activity = scopeOf(transaction);
          const category = labels.label(transaction.category, activity);
          const expense = type === "Expense";
          const signedAmount = expense ? -transaction.amount : transaction.amount;
          const sign = signedAmount < 0 || (expense && signedAmount === 0) ? "−" : "+";
          const amount = sign + formatCurrency(Math.abs(signedAmount));
          const text = [transaction.description, category, SCOPE_LABELS[activity], transaction.date,
            transaction.behavior_date, amount, signedAmount, transaction.amount, type].join(" ").toLocaleLowerCase();
          return { type, transaction, category, activity, amount, signedAmount, text };
        }))
      .sort((first, second) => second.transaction.date.localeCompare(first.transaction.date));
  }, [financeDocument, visible]);
  const results = searchIndex.filter(({ text }) => text.includes(term));

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)
        || event.key.toLowerCase() !== "k" || document.querySelector("[role='dialog']")) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
      setOpen(true);
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !search.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [visible]);

  useEffect(() => {
    if (resultsPanel.current) resultsPanel.current.scrollTop = 0;
  }, [term]);

  return <div className="ledger-search" role="search" aria-label="Transactions" ref={search}
    onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={(event) => {
      if (!visible || event.nativeEvent.isComposing) return;
      if (event.key === "Escape") {
        event.preventDefault();
        input.current?.focus();
        setOpen(false);
      } else if (event.key === "ArrowDown" && event.target === input.current) {
        const first = resultsPanel.current?.querySelector("button");
        if (first) {
          event.preventDefault();
          first.focus();
        }
      }
    }}>
    <label className="ledger-search-field">
      <Search className="ledger-icon" aria-hidden="true" />
      <input ref={input} type="search" aria-label="Search transactions" aria-keyshortcuts="Control+K Meta+K"
        aria-controls={resultsId} autoComplete="off" placeholder="Search transactions..." value={query}
        onFocus={() => setOpen(true)} onClick={() => setOpen(true)}
        onChange={(event) => { setQuery(event.target.value); setOpen(true); }} />
    </label>
    <span className="ledger-shell-sr" aria-live="polite">
      {visible ? `${results.length} matching ${results.length === 1 ? "transaction" : "transactions"}` : ""}
    </span>
    <div id={resultsId} className="ledger-search-results" hidden={!visible} ref={resultsPanel}>
      {visible && (results.length ? <>
        <ul aria-label="Matching transactions">
          {results.slice(0, searchResultLimit).map(({ type, transaction, category, activity, amount, signedAmount }, index) => (
            <li key={`${type}-${activity}-${transaction.id ?? ""}-${index}`}>
              <button type="button" className="ledger-search-result" onClick={() => {
                setOpen(false);
                onEdit(type, transaction, input.current);
              }}>
                <span>
                  <strong>{transaction.description || category}</strong>
                  <small>{category} · {transaction.date} · {SCOPE_LABELS[activity]}
                    {transaction.behavior_date ? ` · Spent ${transaction.behavior_date}` : ""}</small>
                </span>
                <strong data-income={signedAmount > 0}>{amount}</strong>
              </button>
            </li>
          ))}
        </ul>
        {results.length > searchResultLimit ? <p>Showing {searchResultLimit} of {results.length} matches. Refine your search to see others.</p> : null}
      </> : <p>No matching transactions.</p>)}
    </div>
  </div>;
}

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
    {active ? <span className="keyboard-active-indicator ledger-keyboard-status" role="status">Keyboard mode</span> : null}
    {helpOpen ? <aside className="keyboard-help-overlay ledger-keyboard-help" aria-label="Keyboard navigation help">
      <button type="button" className="ledger-shell-icon-button keyboard-help-dismiss" onClick={() => setHelpOpen(false)} aria-label="Dismiss keyboard help"><X className="ledger-icon" aria-hidden="true" /></button>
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
  { page: "reconciliation", label: "Reconciliation", icon: FileCheck2 },
  { page: "settings", label: "Settings", icon: Settings }
];

const narrowNavigation = "(max-width: 1000px)";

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
  const [dashboardScope, setDashboardScope] = useState<ReportingScope | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [theme, setTheme] = useState<Theme>(initialTheme);
  const [reducedMotion, setReducedMotion] = useState(initialReducedMotion);
  const [keyboardSettings, setKeyboardSettings] = useState<KeyboardNavigationSettings>(initialKeyboardNavigation);
  const [collapsed, setCollapsed] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia(narrowNavigation).matches);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerVisible = compact && drawerOpen;
  const railCollapsed = !compact && collapsed;
  const railRef = useRef<HTMLElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const restoreNavFocus = useRef(false);
  const railId = useId();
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

  useEffect(() => {
    const media = window.matchMedia(narrowNavigation);
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches && railRef.current?.contains(document.activeElement)) restoreNavFocus.current = true;
      setCompact(event.matches);
      setDrawerOpen(false);
    };
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);

  useEffect(() => {
    if (drawerVisible) {
      railRef.current?.querySelector<HTMLButtonElement>("[aria-current='page']")?.focus();
    } else if (restoreNavFocus.current) {
      restoreNavFocus.current = false;
      toggleRef.current?.focus();
    }
  }, [compact, drawerVisible]);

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
    setDashboardScope(null);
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
    setDashboardScope(null);
    setLoading(true);
    applyLoadResult(await window.finance.chooseDataFile());
  }

  async function createDataFile() {
    setDashboardScope(null);
    setLoading(true);
    applyLoadResult(await window.finance.createDataFile());
  }

  async function persist(next: FinanceDocument, previous = financeDocument) {
    if (!previous) {
      return false;
    }
    if (previous === financeDocument) setDocument(next);
    setSaving(true);
    try {
      const result = await window.finance.saveDocument(previous, next);
      applyLoadResult(result, "Saved to the shared finance file.");
      return true;
    } catch (error) {
      setDocument((current) => current === next ? previous : current);
      showToast(error instanceof Error ? error.message : "Save failed. Reload the file before trying again.");
      return false;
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
    if (next !== page) setDashboardScope(null);
    setPage(next);
    setDrawerOpen(false);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }

  function openEditor(type: TransactionType, transaction?: FinanceTransaction, returnFocus?: HTMLElement | null) {
    if (!financeDocument) return;
    editorReturnFocus.current = returnFocus ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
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
    {toast || conflicts.length ? <div className="toast ledger-toast" role="status" aria-live="polite">
      {toast ? <div>{toast}</div> : null}
      {conflicts.length ? <button type="button" className="conflict-notice ledger-conflict-notice" disabled={saving} aria-label="Resolve sync conflicts" onClick={() => {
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
    return <main className="ledger-shell ledger-setup">
      <div className="ledger-loading">
        <LedgerBrand />
        <LoaderCircle className="ledger-loading-icon" aria-hidden="true" />
        <p>Loading your finances…</p>
      </div>
    </main>;
  }

  if (!financeDocument) {
    return (
      <main className="ledger-shell ledger-setup">
        <section className="ledger-connect-card ledger-page">
          <LedgerBrand />
          <h1>Connect your shared finance directory</h1>
          <p>Choose a directory containing modern finance data files or a legacy <code>finance_data.json</code> to migrate.</p>
          {connection.message ? <p className="ledger-connect-error">{connection.message}</p> : null}
          <div className="connect-actions ledger-connect-actions">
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
  const activityScope = dashboardScope ?? travelMode(activeDocument.budget_settings).defaultReporting;
  const defaultRanges = normalizeDefaultRangeSettings(activeDocument.budget_settings.default_ranges);
  const defaultBehaviors = normalizeDefaultBehaviorSettings(activeDocument.budget_settings.default_behaviors);
  const connectionName = connection.path?.split(/[\\/]/).filter(Boolean).at(-1) ?? connection.path ?? "No connected file";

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
        return <BudgetScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onSave={persist} />;
      case "category-limits":
        return <CategoryLimitsScreen document={activeDocument} saving={saving} onModeChange={(mode) => updateTravelMode({ recording_mode: mode })} onSave={(next) => void persist(next)} />;
      case "goals":
        return <GoalsScreen document={activeDocument} onSave={(next) => void persist(next)} onExport={(name, text) => void exportText(name, text)} />;
      case "reports":
        return <ReportsScreen document={activeDocument} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onExport={(name, text) => void exportText(name, text)} />;
      case "net-worth":
        return <NetWorthScreen document={activeDocument} defaultBehaviors={defaultBehaviors} defaultNetWorthPeriod={activeDocument.budget_settings.defaultNetWorthPeriod} defaultNetWorthBreakdownPeriod={activeDocument.budget_settings.defaultNetWorthBreakdownPeriod} onSave={persist} onExport={(name, text) => void exportText(name, text)} />;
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
        return <DashboardScreen document={activeDocument} activityScope={activityScope} defaultRanges={defaultRanges} defaultBehaviors={defaultBehaviors} onAddTransaction={openEditor} onNavigate={navigate} />;
    }
  }

  return (
    <div className="app-shell ledger-shell" data-collapsed={railCollapsed}>
      <aside className="ledger-rail" id={railId} ref={railRef} data-keyboard-region="sidebar" aria-label="Finance Tracker"
        hidden={compact && !drawerOpen} role={drawerVisible ? "dialog" : undefined} aria-modal={drawerVisible || undefined}
        onKeyDown={(event) => {
          if (drawerVisible && event.key === "Escape") setDrawerOpen(false);
        }}>
        <div className="ledger-rail-brand">
          <LedgerBrand />
          {drawerVisible ? <button type="button" className="ledger-shell-icon-button" onClick={() => setDrawerOpen(false)} aria-label="Close navigation">
            <X className="ledger-icon" aria-hidden="true" />
          </button> : null}
        </div>
        <nav className="ledger-nav" aria-label="Workspace">
          <p className="ledger-nav-label">Workspace</p>
          {navigation.map((entry) => {
            const Icon = entry.icon;
            return <div key={entry.page}>
              {entry.page === "settings" ? <p className="ledger-nav-label ledger-nav-application">Application</p> : null}
              <button type="button" className="ledger-nav-item" aria-current={page === entry.page ? "page" : undefined}
                aria-label={entry.label} title={railCollapsed ? entry.label : undefined} onClick={() => navigate(entry.page)}>
                <Icon className="ledger-icon" aria-hidden="true" /><span>{entry.label}</span>
              </button>
            </div>;
          })}
        </nav>
        <div className="ledger-connection" title={connection.path ?? "No connected file"}>
          <span className="ledger-connection-dot" data-connected={connection.isConnected} aria-hidden="true" />
          <div className={railCollapsed ? "ledger-shell-sr" : undefined}>
            <strong>{connection.isConnected ? "Connected" : "Not connected"}</strong>
            <small>
              <span aria-hidden="true">{connectionName}</span>
              <span className="ledger-shell-sr">{connection.path ?? "No connected file"}</span>
            </small>
          </div>
        </div>
      </aside>

      {drawerVisible ? <div className="ledger-rail-shade" aria-hidden="true" onClick={() => setDrawerOpen(false)} /> : null}

      <main className="main-panel ledger-main" inert={drawerVisible}>
        <KeyboardNavigationFeedback active={keyboardNavigation.active} />
        <header className="topbar ledger-header" data-keyboard-region="header">
          <div className="ledger-header-nav">
            <button type="button" className="ledger-shell-icon-button" ref={toggleRef}
              aria-controls={railId} aria-expanded={compact ? drawerOpen : !collapsed}
              aria-label={compact ? "Toggle menu" : "Toggle navigation"} title="Toggle navigation" onClick={() => {
                if (compact) {
                  restoreNavFocus.current = true;
                  setDrawerOpen(true);
                } else {
                  setCollapsed((value) => !value);
                }
              }}>
              {compact ? <Menu className="ledger-icon" aria-hidden="true" /> : <PanelLeft className="ledger-icon" aria-hidden="true" />}
            </button>
            {saving ? <span className="ledger-saving" aria-live="polite">Saving…</span> : null}
          </div>
          <TransactionSearch financeDocument={activeDocument} onEdit={openEditor} />
          <div className="ledger-header-actions">
            <button type="button" className="ledger-shell-icon-button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme" aria-pressed={theme === "dark"} title="Toggle theme">
              {theme === "dark" ? <Moon className="ledger-icon" aria-hidden="true" /> : <Sun className="ledger-icon" aria-hidden="true" />}
            </button>
            {page === "dashboard" ? <label className="ledger-shell-scope" title="Dashboard activity scope">
              <Layers className="ledger-icon" aria-hidden="true" />
              <span aria-hidden="true">{activityScope === "all" ? "All activity" : SCOPE_LABELS[activityScope]}</span>
              <ChevronDown className="ledger-icon ledger-scope-chevron" aria-hidden="true" />
              <select aria-label="Dashboard activity scope" value={activityScope} onChange={(event) => setDashboardScope(event.target.value as ReportingScope)}>
                {REPORTING_SCOPES.map((scope) => <option key={scope} value={scope}>{scope === "all" ? "All activity" : SCOPE_LABELS[scope]}</option>)}
              </select>
            </label> : null}
          </div>
        </header>
        {conflictNotice}
        <div className="page-scroll ledger-scroll" ref={scrollRef} data-keyboard-region="main">{content()}</div>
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
