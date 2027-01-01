import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatCurrency, isoToday, roundCurrency } from "../../shared/finance";
import type { Loan } from "../../shared/types";
import { Button } from "./ui";

interface LoanEditorProps {
  open: boolean;
  loan: Loan | null;
  onOpenChange(open: boolean): void;
  onSave(loan: Loan): void;
}

interface LoanDraft {
  borrower: string;
  amount: string;
  description: string;
  notes: string;
  date: string;
}

function draftFromLoan(loan: Loan | null): LoanDraft {
  return {
    borrower: loan?.borrower ?? "",
    amount: loan ? String(loan.amount) : "",
    description: loan?.description ?? "",
    notes: loan?.notes ?? "",
    date: loan?.date ?? isoToday()
  };
}

function signedCurrency(value: number): string {
  return (value >= 0 ? "+" : "−") + formatCurrency(Math.abs(value));
}

export function LoanEditor({ open, loan, onOpenChange, onSave }: LoanEditorProps) {
  const [draft, setDraft] = useState<LoanDraft>(() => draftFromLoan(loan));
  const [pendingLoan, setPendingLoan] = useState<Loan | null>(null);
  const trigger = useRef<HTMLElement>(null);
  const borrowerField = useRef<HTMLInputElement>(null);
  const amountField = useRef<HTMLInputElement>(null);
  const confirmationActions = useRef<HTMLDivElement>(null);
  const restoreAmountFocus = useRef(false);

  useEffect(() => {
    if (open) {
      setDraft(draftFromLoan(loan));
      setPendingLoan(null);
    }
  }, [open, loan]);

  useEffect(() => {
    if (pendingLoan) confirmationActions.current?.querySelector("button")?.focus();
    else if (restoreAmountFocus.current) {
      restoreAmountFocus.current = false;
      amountField.current?.focus();
    }
  }, [pendingLoan]);

  function updateDraft(update: Partial<LoanDraft>) {
    setDraft((current) => ({ ...current, ...update }));
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!loan || !draft.borrower.trim() || !draft.date) {
      return;
    }
    const amount = roundCurrency(Number(draft.amount));
    if (!Number.isFinite(amount) || amount === 0) {
      return;
    }
    const nextLoan: Loan = {
      ...loan,
      borrower: draft.borrower.trim(),
      amount,
      description: draft.description.trim(),
      notes: draft.notes.trim(),
      date: draft.date
    };
    if (amount !== roundCurrency(loan.amount)) {
      setPendingLoan(nextLoan);
      return;
    }
    onSave(nextLoan);
    onOpenChange(false);
  }

  function confirmSave() {
    if (!pendingLoan) {
      return;
    }
    onSave(pendingLoan);
    onOpenChange(false);
  }

  const amountDifference = pendingLoan && loan ? pendingLoan.amount - loan.amount : 0;

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
        <Dialog.Content className="dialog-content ledger-dialog ledger-budget" onOpenAutoFocus={(event) => {
          trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
          if (borrowerField.current) {
            event.preventDefault();
            borrowerField.current.focus();
          }
        }} onCloseAutoFocus={(event) => {
          if (trigger.current?.isConnected) {
            event.preventDefault();
            trigger.current.focus();
          }
        }}>
          <div className="ledger-dialog-heading">
            <div>
              <p className="ledger-label">Lending</p>
              <Dialog.Title>Modify loan</Dialog.Title>
              <Dialog.Description className="ledger-description">
                Update every loan detail, including notes.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <Button type="button" variant="ghost" className="ledger-icon-btn" aria-label="Close loan editor">
                <X className="ledger-icon" aria-hidden />
              </Button>
            </Dialog.Close>
          </div>

          {pendingLoan && loan ? (
            <div className="ledger-form">
              <div>
                <p className="ledger-label">Amount change</p>
                <h2 className="ledger-h2">Confirm the new amount</h2>
              </div>
              <p className="ledger-muted">
                The amount changes from {formatCurrency(loan.amount)} to {formatCurrency(pendingLoan.amount)}.
              </p>
              <strong>Difference: {signedCurrency(amountDifference)}</strong>
              <div ref={confirmationActions} className="ledger-actions ledger-dialog-actions">
                <Button type="button" variant="secondary" onClick={() => {
                  restoreAmountFocus.current = true;
                  setPendingLoan(null);
                }}>Back</Button>
                <Button type="button" onClick={confirmSave}>Confirm and save</Button>
              </div>
            </div>
          ) : (
            <form className="ledger-form" onSubmit={submit}>
              <div className="ledger-fields">
                <label className="ledger-field">
                  <span>Borrower</span>
                  <input ref={borrowerField} className="ledger-control" aria-label="Borrower" value={draft.borrower} onChange={(event) => updateDraft({ borrower: event.target.value })} required />
                </label>
                <label className="ledger-field">
                  <span>Amount</span>
                  <input ref={amountField} className="ledger-control" aria-label="Amount" type="number" step="0.01" inputMode="decimal" value={draft.amount} onChange={(event) => updateDraft({ amount: event.target.value })} required />
                </label>
                <label className="ledger-field">
                  <span>Date</span>
                  <input className="ledger-control" aria-label="Date" type="date" value={draft.date} onChange={(event) => updateDraft({ date: event.target.value })} required />
                </label>
                <label className="ledger-field">
                  <span>Description</span>
                  <input className="ledger-control" aria-label="Description" value={draft.description} onChange={(event) => updateDraft({ description: event.target.value })} />
                </label>
              </div>
              <label className="ledger-field">
                <span>Notes</span>
                <textarea className="ledger-control" aria-label="Notes" rows={4} value={draft.notes} onChange={(event) => updateDraft({ notes: event.target.value })} placeholder="Add context, repayment details, or reminders" />
              </label>
              <div className="ledger-actions ledger-dialog-actions">
                <Dialog.Close asChild>
                  <Button type="button" variant="secondary">Cancel</Button>
                </Dialog.Close>
                <Button type="submit">Done</Button>
              </div>
            </form>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
