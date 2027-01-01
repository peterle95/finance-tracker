import * as Dialog from "@radix-ui/react-dialog";
import { ArrowDownLeft, Check, CircleHelp, FileCheck2, FileText, FileUp, Info, Plus, ReceiptText, RefreshCw, X } from "lucide-react";
import { useId, useRef, useState } from "react";
import { cloneDocument, makeTransaction } from "../../shared/finance";
import { reconcileBankTransactions } from "../../shared/reconciliation";
import { categoriesFor, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { BankTransaction, CsvImportResult, FinanceDocument, ReconciliationStatus } from "../../shared/types";
import { Button, Card, PageHeader } from "./ui";
import "./ReconciliationScreen.css";

const filters = [
  ["all", "All"], ["matched", "Matched"], ["possible", "Possible"], ["missing", "Missing"]
] as const;
const statusIcons = { matched: Check, possible: CircleHelp, missing: Plus };
const separators: Record<string, string> = { ";": "Semicolon", ",": "Comma", "\t": "Tab" };

function formatBankAmount(amount: number, currency = "EUR") {
  return (amount > 0 ? "+" : "") + amount.toLocaleString("de-DE", { style: "currency", currency });
}

export function ReconciliationScreen({
  document,
  onSave
}: {
  document: FinanceDocument;
  onSave(document: FinanceDocument): void;
}) {
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);
  const [detectedRows, setRows] = useState<BankTransaction[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState<"all" | ReconciliationStatus>("all");
  const [confirmed, setConfirmed] = useState<Map<string, string>>(new Map());
  const [reviewId, setReviewId] = useState<string | null>(null);
  const statementTitleId = useId();
  const selectionSummaryId = useId();
  const statementHeading = useRef<HTMLHeadingElement>(null);
  const reviewTrigger = useRef<HTMLButtonElement>(null);
  const cancelReview = useRef<HTMLButtonElement>(null);
  const mode = travelMode(document.budget_settings).recording;

  async function chooseCsv() {
    const result = await window.finance.chooseBankCsv();
    if (!result) {
      return;
    }
    const reconciled = reconcileBankTransactions(result.transactions, document);
    setImportResult(result);
    setRows(reconciled);
    setSelected(new Set(reconciled.filter((entry) => entry.status === "missing").map((entry) => entry.id)));
    setConfirmed(new Map());
    setReviewId(null);
    setFilter("all");
    setMessage(result.meta.message ?? "");
  }

  function updateCategory(id: string, category: string) {
    setRows((current) => current.map((entry) => entry.id === id ? { ...entry, suggestedCategory: category } : entry));
  }

  function addRows(targets: BankTransaction[]) {
    if (!targets.length) {
      return;
    }
    if (targets.some((bank) => !categoriesFor(document, mode, bank.transactionType).includes(bank.suggestedCategory))) {
      setMessage(`Choose a ${SCOPE_LABELS[mode]} category for every transaction before adding.`);
      return;
    }
    const next = cloneDocument(document);
    targets.forEach((bank) => {
      const transaction = makeTransaction(bank.transactionType, {
        date: bank.date,
        amount: Math.abs(bank.amount),
        category: bank.suggestedCategory,
        ...(mode === "travel" ? { scope: mode } : {}),
        description: bank.payee || bank.purpose || "Imported bank transaction"
      });
      if (bank.transactionType === "Expense") {
        next.expenses.push(transaction);
      } else {
        next.incomes.push(transaction);
      }
    });
    onSave(next);
    setRows((current) => reconcileBankTransactions(current, next));
    setSelected(new Set());
    setMessage(targets.length + " transaction(s) added to the shared finance file.");
  }

  const rows = detectedRows.map((entry) => entry.status === "possible" && entry.matchedTransactionId && confirmed.get(entry.id) === entry.matchedTransactionId
    ? { ...entry, status: "matched" as const }
    : entry);
  const review = reviewId === null ? undefined : rows.find((entry) => entry.id === reviewId && entry.status === "possible");
  const candidate = review?.matchedTransactionId
    ? (review.transactionType === "Income" ? document.incomes : document.expenses).find((entry) => entry.id === review.matchedTransactionId)
    : undefined;

  function confirmMatch() {
    if (!review || !candidate?.id) return;
    const candidateId = candidate.id;
    const current = reconcileBankTransactions(detectedRows, document).find((entry) => entry.id === review.id);
    if (current?.status !== "possible" || current.matchedTransactionId !== candidateId) {
      setMessage("The possible match changed. Re-check matches before confirming.");
    } else {
      setConfirmed((previous) => new Map(previous).set(review.id, candidateId));
      setSelected((previous) => {
        const next = new Set(previous);
        next.delete(review.id);
        return next;
      });
      setMessage("Statement row matched to the existing ledger entry for this import.");
    }
    setReviewId(null);
  }

  const missing = rows.filter((entry) => entry.status === "missing");
  const matched = rows.filter((entry) => entry.status === "matched").length;
  const possible = rows.filter((entry) => entry.status === "possible").length;
  const selectedRows = rows.filter((entry) => selected.has(entry.id) && entry.status !== "matched");
  const visibleRows = filter === "all" ? rows : rows.filter((entry) => entry.status === filter);
  const hiddenSelected = filter === "all" ? 0 : selectedRows.filter((entry) => entry.status !== filter).length;
  const selectedMissing = missing.filter((entry) => selected.has(entry.id)).length;
  const progress = rows.length ? Math.round(100 * matched / rows.length) : 0;
  const progressLabel = `${matched} of ${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
  const separator = importResult ? separators[importResult.meta.separator] ?? importResult.meta.separator : "";
  const metrics = [
    { label: "Imported rows", value: importResult?.meta.totalRows ?? 0, detail: `${separator} separated`, Icon: FileText },
    { label: "Matched", value: matched, detail: "Exact date and amount", Icon: Check, tone: "matched" },
    { label: "Possible matches", value: possible, detail: "Within three days", Icon: CircleHelp },
    { label: "Missing", value: missing.length, detail: "Ready to add", Icon: Plus, tone: "missing" }
  ];

  return (
    <div className="page ledger-page ledger-reconciliation">
      <PageHeader
        eyebrow="Bank imports"
        title="Reconciliation"
        description={`Compare a German bank CSV export to your manual ledger. New records use ${SCOPE_LABELS[mode]} categories.`}
        action={
          <>
            {importResult ? <Button type="button" variant="secondary" onClick={() => setRows((current) => reconcileBankTransactions(current, document))}><RefreshCw className="ledger-icon" aria-hidden="true" /> Re-check matches</Button> : null}
            <Button type="button" onClick={() => void chooseCsv()}><FileUp className="ledger-icon" aria-hidden="true" /> Import CSV</Button>
          </>
        }
      />

      {importResult ? (
        <>
          <section className="ledger-grid ledger-grid-4 ledger-rec-metrics" aria-label="Statement summary">
            {metrics.map(({ label, value, detail, Icon, tone }) => (
              <Card className="ledger-rec-metric" key={label}>
                <div className="ledger-rec-metric-top">
                  <h2 className="ledger-label">{label}</h2>
                  <span className="ledger-rec-badge" data-status={tone}><Icon className="ledger-icon" aria-hidden="true" /></span>
                </div>
                <strong className="ledger-rec-value">{value}</strong>
                <small className="ledger-muted">{detail}</small>
              </Card>
            ))}
          </section>

          <Card className="ledger-rec-board" aria-labelledby={statementTitleId}>
            <div className="ledger-heading ledger-rec-statement">
              <div className="ledger-rec-file">
                <span className="ledger-rec-tile"><FileCheck2 className="ledger-icon" aria-hidden="true" /></span>
                <div>
                  <h2 className="ledger-h2" id={statementTitleId} ref={statementHeading} tabIndex={-1}>Bank statement</h2>
                  <p className="ledger-muted">
                    CSV · {SCOPE_LABELS[mode]} recording{importResult.meta.skippedRows > 0 ? ` · ${importResult.meta.skippedRows} skipped` : ""}
                  </p>
                </div>
              </div>
              <div className="ledger-rec-progress">
                <div><span className="ledger-muted">Reconciled</span><strong>{progressLabel}</strong></div>
                <div className="ledger-rec-track" role="progressbar" aria-label="Statement reconciled" aria-valuenow={progress} aria-valuetext={progressLabel}>
                  <span style={{ width: `${progress}%` }} />
                </div>
              </div>
            </div>

            <div className="ledger-heading ledger-rec-toolbar">
              <div className="ledger-segmented ledger-rec-filters" role="group" aria-label="Filter by match status">
                {filters.map(([value, label]) => (
                  <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
                ))}
              </div>
              <div className="ledger-actions ledger-rec-bulk">
                <Button type="button" variant="secondary" aria-describedby={selectionSummaryId} onClick={() => addRows(selectedRows)}>
                  <Plus className="ledger-icon" aria-hidden="true" /> Add selected
                </Button>
                <Button type="button" onClick={() => addRows(missing)}><Plus className="ledger-icon" aria-hidden="true" /> Add all missing</Button>
                <p id={selectionSummaryId} className="ledger-muted ledger-rec-selection" aria-live="polite" aria-atomic="true">
                  <strong>{selectedRows.length} selected total</strong>
                  {` · ${hiddenSelected} hidden by this filter.`}
                  {hiddenSelected > 0 ? " Add selected includes hidden rows. Choose All to review checked rows." : null}
                </p>
              </div>
            </div>

            {message ? <p className="ledger-rec-message" role="status">{message}</p> : null}

            <div className="ledger-rec-table-wrap" role="region" aria-label="Imported statement rows" tabIndex={0}>
              <table className="ledger-rec-table" aria-label="Statement transactions" role="table">
                <thead role="rowgroup">
                  <tr role="row">
                    <th scope="col" role="columnheader" className="ledger-rec-check">
                      <label className="ledger-rec-check-hit">
                        <input
                          type="checkbox"
                          aria-label="Select all missing transactions"
                          checked={missing.length > 0 && selectedMissing === missing.length}
                          ref={(input) => { if (input) input.indeterminate = selectedMissing > 0 && selectedMissing < missing.length; }}
                          onChange={(event) => setSelected(event.target.checked ? new Set(missing.map((entry) => entry.id)) : new Set())}
                        />
                        <span className="ledger-rec-select-label">Select all missing</span>
                      </label>
                    </th>
                    <th scope="col" role="columnheader">Date</th>
                    <th scope="col" role="columnheader">Payee</th>
                    <th scope="col" role="columnheader" className="ledger-rec-type">Type</th>
                    <th scope="col" role="columnheader">Suggested category</th>
                    <th scope="col" role="columnheader" className="ledger-rec-amount">Amount</th>
                    <th scope="col" role="columnheader">Status</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {visibleRows.map((entry) => {
                    const matched = entry.status === "matched";
                    const rowSelected = !matched && selected.has(entry.id);
                    const income = entry.transactionType === "Income";
                    const amount = formatBankAmount(entry.amount, entry.currency || "EUR");
                    const availableCategories = categoriesFor(document, mode, entry.transactionType);
                    const PayeeIcon = income ? ArrowDownLeft : ReceiptText;
                    const StatusIcon = statusIcons[entry.status];
                    return (
                      <tr key={entry.id} role="row" data-selected={rowSelected}>
                        <td role="cell" className="ledger-rec-check">
                          <label className="ledger-rec-check-hit">
                            <input aria-label={"Select " + entry.payee} type="checkbox" disabled={matched} checked={rowSelected} onChange={(event) => {
                              const checked = event.target.checked;
                              setSelected((current) => {
                                const next = new Set(current);
                                if (checked) next.add(entry.id);
                                else next.delete(entry.id);
                                return next;
                              });
                            }} />
                          </label>
                        </td>
                        <td role="cell" className="ledger-rec-date">
                          <time dateTime={entry.date}>{entry.date}</time><span className="ledger-rec-inline-type"> · {entry.transactionType}</span>
                        </td>
                        <th scope="row" role="rowheader" className="ledger-rec-payee-cell">
                          <div className="ledger-rec-payee">
                            <span className="ledger-rec-tile"><PayeeIcon className="ledger-icon" aria-hidden="true" /></span>
                            <span>{entry.payee || "—"}{entry.purpose ? <small className="ledger-muted">{entry.purpose}</small> : null}</span>
                          </div>
                        </th>
                        <td role="cell" className="ledger-rec-type">{entry.transactionType}</td>
                        <td role="cell" className="ledger-rec-category">
                          <select className="ledger-control" aria-label={"Category for " + (entry.payee || entry.date)} value={availableCategories.includes(entry.suggestedCategory) ? entry.suggestedCategory : ""} disabled={matched} onChange={(event) => updateCategory(entry.id, event.target.value)}>
                            <option value="" disabled>Choose a category</option>
                            {availableCategories.map((category) => <option key={category}>{category}</option>)}
                          </select>
                        </td>
                        <td role="cell" className="ledger-rec-amount" data-income={income}>{amount}</td>
                        <td role="cell" className="ledger-rec-state">
                          {entry.status === "possible" ? (
                            <button type="button" className="ledger-rec-badge ledger-rec-review-trigger" aria-haspopup="dialog" aria-label={`Review possible match for ${entry.payee || entry.purpose || entry.date}`} onClick={(event) => {
                              reviewTrigger.current = event.currentTarget;
                              setReviewId(entry.id);
                            }}>
                              <StatusIcon className="ledger-icon" aria-hidden="true" />{entry.status}
                            </button>
                          ) : (
                            <span className="ledger-rec-badge" data-status={entry.status}><StatusIcon className="ledger-icon" aria-hidden="true" />{entry.status}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!visibleRows.length ? (
                <div className="ledger-rec-empty">
                  <h3 className="ledger-h3">{rows.length ? "No transactions with this status" : "No bank transactions found"}</h3>
                  <p className="ledger-muted">{rows.length ? "Choose another status to see more rows." : "Check the statement or import another CSV."}</p>
                </div>
              ) : null}
            </div>

            <div className="ledger-heading ledger-rec-foot">
              <small className="ledger-muted" aria-live="polite">Showing {visibleRows.length} of {rows.length} {rows.length === 1 ? "row" : "rows"}</small>
              <small className="ledger-muted"><Info className="ledger-icon" aria-hidden="true" /> Only added rows are saved to the shared finance file.</small>
            </div>
          </Card>
        </>
      ) : (
        <Card className="ledger-rec-empty ledger-rec-start">
          <span className="ledger-rec-tile"><FileCheck2 className="ledger-icon" aria-hidden="true" /></span>
          <h2 className="ledger-h2">Import a bank CSV when you are ready</h2>
          <p className="ledger-muted">Sparkasse, DKB, N26-style date and amount columns are detected automatically. Nothing is saved until you choose entries to add.</p>
          <Button type="button" onClick={() => void chooseCsv()}><FileUp className="ledger-icon" aria-hidden="true" /> Choose CSV</Button>
        </Card>
      )}
      <Dialog.Root open={reviewId !== null} onOpenChange={(open) => { if (!open) setReviewId(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
          <Dialog.Content className="dialog-content ledger-dialog ledger-reconciliation ledger-rec-review" onOpenAutoFocus={(event) => {
            event.preventDefault();
            cancelReview.current?.focus();
          }} onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target = reviewTrigger.current?.isConnected ? reviewTrigger.current : statementHeading.current;
            target?.focus();
          }}>
            <div className="ledger-dialog-heading">
              <div>
                <Dialog.Title>Review possible match</Dialog.Title>
                <Dialog.Description className="ledger-description">
                  Compare the statement row with the ledger entry. Confirm only if they are the same transaction. This applies to the current import only and does not change the ledger.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Close review"><X className="ledger-icon" aria-hidden="true" /></Button>
              </Dialog.Close>
            </div>
            {review ? (
              <dl className="ledger-rec-compare">
                <div>
                  <dt>Statement <time className="ledger-muted" dateTime={review.date}>{review.date}</time></dt>
                  <dd>{review.payee || review.purpose || "Bank transaction"} <strong>{formatBankAmount(review.amount, review.currency || "EUR")}</strong></dd>
                </div>
                <div>
                  <dt>Ledger {candidate ? <time className="ledger-muted" dateTime={candidate.date}>{candidate.date}</time> : null}</dt>
                  <dd>{candidate ? (
                    <>{candidate.description || candidate.category} <strong>{formatBankAmount((review.transactionType === "Income" ? 1 : -1) * Math.abs(candidate.amount))}</strong></>
                  ) : review.matchedTransactionId
                    ? "The ledger entry is no longer available. Re-check matches to refresh."
                    : "The ledger entry has no transaction ID and cannot be confirmed."}</dd>
                </div>
              </dl>
            ) : null}
            <div className="ledger-actions ledger-dialog-actions ledger-rec-review-actions">
              <Dialog.Close ref={cancelReview} type="button" className="ledger-btn">Cancel</Dialog.Close>
              <Button type="button" onClick={confirmMatch} disabled={!candidate}><Check className="ledger-icon" aria-hidden="true" /> Confirm match</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
