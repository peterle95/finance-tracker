import * as Dialog from "@radix-ui/react-dialog";
import { CalendarDays, X } from "lucide-react";
import { useEffect, useState } from "react";
import { isoToday, makeTransaction, nextMonthFirst } from "../../shared/finance";
import { categoriesFor, scopeOf, SCOPE_LABELS, travelMode } from "../../shared/travel-mode";
import type { CategoryScope, FinanceDocument, FinanceTransaction, TransactionType } from "../../shared/types";
import { Button } from "./ui";

interface TransactionEditorProps {
  open: boolean;
  document: FinanceDocument;
  type: TransactionType;
  transaction?: FinanceTransaction;
  onOpenChange(open: boolean): void;
  onSubmit(type: TransactionType, transaction: FinanceTransaction, original?: FinanceTransaction): void;
}

export function TransactionEditor({
  open,
  document,
  type,
  transaction,
  onOpenChange,
  onSubmit
}: TransactionEditorProps) {
  const originalDate = transaction?.behavior_date ?? transaction?.date ?? isoToday();
  const originalScope = transaction ? scopeOf(transaction) : travelMode(document.budget_settings).recording;
  const [date, setDate] = useState(originalDate);
  const [amount, setAmount] = useState(String(transaction?.amount ?? ""));
  const [scope, setScope] = useState(originalScope);
  const [category, setCategory] = useState(transaction?.category ?? "");
  const [description, setDescription] = useState(transaction?.description ?? "");
  const [bnpl, setBnpl] = useState(type === "Expense" && !transaction ? true : Boolean(transaction?.behavior_date));
  const categories = categoriesFor(document, scope, type);
  const correctingScope = Boolean(transaction && scope !== originalScope);

  useEffect(() => {
    if (open) {
      const nextDate = transaction?.behavior_date ?? transaction?.date ?? isoToday();
      setDate(nextDate);
      setAmount(String(transaction?.amount ?? ""));
      setScope(originalScope);
      setCategory(transaction?.category ?? "");
      setDescription(transaction?.description ?? "");
      setBnpl(type === "Expense" && !transaction ? true : Boolean(transaction?.behavior_date));
    }
  }, [open, transaction, type, originalScope]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!categories.includes(category) || (!correctingScope && (!Number.isFinite(numericAmount) || numericAmount <= 0 || !date))) {
      return;
    }
    const values = {
      date,
      amount: numericAmount,
      category,
      description,
      ...(scope === "travel" ? { scope } : {})
    };
    const datesChanged = date !== originalDate || bnpl !== Boolean(transaction?.behavior_date);
    if (transaction) {
      const saved = correctingScope
        ? { ...transaction, category, scope: scope === "travel" ? scope : undefined }
        : {
          ...transaction,
          ...values,
          date: datesChanged ? (bnpl ? nextMonthFirst(date) : date) : transaction.date,
          behavior_date: datesChanged ? (bnpl ? date : undefined) : transaction.behavior_date
        };
      onSubmit(type, saved, transaction);
    } else {
      onSubmit(type, makeTransaction(type, values, bnpl));
    }
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog-content" aria-describedby="transaction-editor-description">
          <div className="dialog-heading">
            <div>
              <p className="eyebrow">{transaction ? "Edit entry" : "New entry"}</p>
              <Dialog.Title>{type === "Expense" ? "Expense" : "Income"} transaction</Dialog.Title>
              <Dialog.Description id="transaction-editor-description">
                {transaction ? "Choose a destination category to correct its scope." : `Recording in ${SCOPE_LABELS[scope]}.`}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close transaction editor">
                <X size={18} />
              </button>
            </Dialog.Close>
          </div>
          <form className="form-grid" onSubmit={submit}>
            <label>
              <span>Date</span>
              <input
                aria-label="Date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                required
                disabled={correctingScope}
              />
            </label>
            <label>
              <span>Amount</span>
              <input
                aria-label="Amount"
                type="number"
                min="0.01"
                step="0.01"
                inputMode="decimal"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="0.00"
                required
                disabled={correctingScope}
              />
            </label>
            {transaction ? <label className="span-two"><span>Transaction scope</span>
              <select value={scope} onChange={(event) => {
                const next = event.target.value as CategoryScope;
                setScope(next);
                setCategory(next === originalScope ? transaction.category : "");
              }}><option value="home">Home</option><option value="travel">Travel</option></select>
            </label> : null}
            <label className="span-two">
              <span>Category</span>
              <select name="category" required value={categories.includes(category) ? category : ""} onChange={(event) => setCategory(event.target.value)}>
                <option value="" disabled>Choose a category</option>
                {categories.map((entry) => (
                  <option key={entry} value={entry}>{entry}</option>
                ))}
              </select>
              {!categories.length ? <small>Add a {SCOPE_LABELS[scope]} {type.toLowerCase()} category in Categories first.</small> : null}
            </label>
            <label className="span-two">
              <span>Description</span>
              <input
                aria-label="Description"
                value={description}
                disabled={correctingScope}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What was this for?"
              />
            </label>
            {type === "Expense" ? (
              <label className="check-row span-two">
                <input
                  type="checkbox"
                  checked={bnpl}
                  disabled={correctingScope}
                  onChange={(event) => setBnpl(event.target.checked)}
                />
                <span>
                  <CalendarDays size={16} />
                  Pay next month (book on the first, keep this as the spend date)
                </span>
              </label>
            ) : null}
            <div className="dialog-actions span-two">
              <Dialog.Close asChild>
                <Button type="button" variant="ghost">Cancel</Button>
              </Dialog.Close>
              <Button type="submit">{transaction ? "Save changes" : "Add transaction"}</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
