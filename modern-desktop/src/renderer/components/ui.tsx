import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { LoaderCircle } from "lucide-react";
import { REPORTING_SCOPES, SCOPE_LABELS } from "../../shared/travel-mode";
import type { ReportingScope } from "../../shared/types";

export function ScopeSelect<T extends ReportingScope = ReportingScope>({ label, ariaLabel, scopes, value, disabled, onChange }: {
  label?: string;
  ariaLabel?: string;
  scopes?: readonly T[];
  value: T;
  disabled?: boolean;
  onChange(scope: T): void;
}) {
  return <label className="control-label ledger-field">{label ? <span>{label}</span> : null}<select className="ledger-control" aria-label={ariaLabel} value={value} disabled={disabled} onChange={(event) => onChange(event.target.value as T)}>
    {(scopes ?? REPORTING_SCOPES).map((scope) => <option key={scope} value={scope}>{SCOPE_LABELS[scope]}</option>)}
  </select></label>;
}

export function Card({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <section className={"card ledger-card " + className} {...props} />;
}

export function Button({
  className = "",
  variant = "primary",
  loading = false,
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  loading?: boolean;
}) {
  return (
    <button
      className={`button button-${variant} ledger-btn ledger-btn-${variant} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <LoaderCircle size={16} className="spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow?: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <header className="page-header ledger-intro">
      <div>
        {eyebrow ? <p className="eyebrow ledger-label">{eyebrow}</p> : null}
        <h1 className="ledger-title">{title}</h1>
        <p className="page-description ledger-description">{description}</p>
      </div>
      {action ? <div className="page-action ledger-actions">{action}</div> : null}
    </header>
  );
}

export function Metric({
  label,
  value,
  detail,
  tone = "default"
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "default" | "positive" | "warning";
}) {
  return (
    <Card className={"metric metric-" + tone}>
      <p>{label}</p>
      <strong>{value}</strong>
      {detail ? <span>{detail}</span> : null}
    </Card>
  );
}

export function EmptyState({
  title,
  detail,
  action
}: {
  title: string;
  detail: string;
  action?: ReactNode;
}) {
  return (
    <Card className="empty-state">
      <h2 className="ledger-h2">{title}</h2>
      <p>{detail}</p>
      {action ? <div>{action}</div> : null}
    </Card>
  );
}

export function LoadingScreen() {
  return (
    <main className="loading-screen">
      <div className="brand-mark">F</div>
      <LoaderCircle className="spin" size={28} />
      <p>Loading your finances…</p>
    </main>
  );
}
