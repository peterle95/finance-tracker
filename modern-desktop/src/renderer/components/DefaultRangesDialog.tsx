import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  DEFAULT_RANGE_SETTINGS,
  normalizeDefaultRangeSettings,
  RANGE_SETTING_LIMITS,
  type DefaultRangeSettings
} from "../../shared/range-settings";
import { Button } from "./ui";

interface DefaultRangesDialogProps {
  open: boolean;
  settings: DefaultRangeSettings;
  onOpenChange(open: boolean): void;
  onSave(settings: DefaultRangeSettings): void;
}

const rangeFields = [
  ["projectionMonths", "Projection months"],
  ["projectionHistoryMonths", "Projection history months"],
  ["carryoverMonths", "Budget carryover months"],
  ["reportHistoryMonths", "Report history months"],
  ["reportLineMonths", "Report line range months"]
] as const;

export function DefaultRangesDialog({ open, settings, onOpenChange, onSave }: DefaultRangesDialogProps) {
  const [draft, setDraft] = useState(settings);

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  function updateNumber(key: keyof typeof RANGE_SETTING_LIMITS, value: string) {
    setDraft((current) => ({ ...current, [key]: value === "" ? 0 : Number(value) }));
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(normalizeDefaultRangeSettings(draft));
    onOpenChange(false);
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay ledger-dialog-overlay" />
        <Dialog.Content className="dialog-content ledger-dialog ledger-settings-dialog">
          <div className="ledger-dialog-heading">
            <div>
              <p className="ledger-label">Application defaults</p>
              <Dialog.Title className="ledger-title">Default ranges</Dialog.Title>
              <Dialog.Description className="ledger-description">
                Choose the period each feature opens with. Allowed ranges keep calculations practical.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="ledger-icon-btn" aria-label="Close default ranges">
                <X className="ledger-icon" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <form className="ledger-form" onSubmit={save}>
            <div className="ledger-fields">
              {rangeFields.map(([key, label]) => {
                const { min, max } = RANGE_SETTING_LIMITS[key];
                const hintId = `settings-range-${key}`;
                return (
                  <label className="ledger-field" key={key}>
                    <span>{label}</span>
                    <input className="ledger-control" aria-label={label} aria-describedby={hintId} type="number" min={min} max={max} value={draft[key] || ""} onChange={(event) => updateNumber(key, event.target.value)} required />
                    <small className="ledger-muted" id={hintId}>{min}–{max} months</small>
                  </label>
                );
              })}
            </div>
            <div className="ledger-actions ledger-dialog-actions">
              <Button type="button" variant="secondary" className="ledger-settings-reset" onClick={() => setDraft(DEFAULT_RANGE_SETTINGS)}>Reset defaults</Button>
              <Dialog.Close asChild><Button type="button" variant="secondary">Cancel</Button></Dialog.Close>
              <Button type="submit">Save ranges</Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
