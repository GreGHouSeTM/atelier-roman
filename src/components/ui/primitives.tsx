"use client";

import Link from "@/components/AppLink";
import { cloneElement, isValidElement, useId } from "react";
import { ArrowLeft, LoaderCircle, Sparkles } from "lucide-react";

/** Spinning loader. Inside a button it replaces the icon while the action runs. */
export function Spinner({ size = 16 }: { size?: number }) {
  return <LoaderCircle size={size} className="spin" aria-hidden="true" />;
}

export type PageHeaderProps = {
  title: string;
  /** One sentence that says what this screen is for. */
  subtitle?: string;
  /** Small label above the title (step of the journey, book title…). */
  eyebrow?: string;
  /** Buttons on the right. One primary action at most. */
  actions?: React.ReactNode;
  /** Optional link shown above the title, e.g. { href: "/", label: "Bibliothèque" }. */
  back?: { href: string; label: string };
};

/** Standard heading of every page. */
export function PageHeader({ title, subtitle, eyebrow, actions, back }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div className="page-header-text">
        {back && <Link href={back.href} className="page-back"><ArrowLeft size={14} />{back.label}</Link>}
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  );
}

export type EmptyStateProps = {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  /** Usually one primary button, optionally a secondary one. */
  actions?: React.ReactNode;
  /** Less padding, for use inside a card or a panel. */
  compact?: boolean;
};

/** What a screen shows when there is nothing yet: says what will appear here and how to start. */
export function EmptyState({ icon, title, description, actions, compact }: EmptyStateProps) {
  return (
    <div className={`empty${compact ? " empty-compact" : ""}`}>
      {icon && <div className="empty-icon" aria-hidden="true">{icon}</div>}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

export type FieldProps = {
  label: string;
  /** Help text under the control. */
  hint?: string;
  error?: string;
  /** Element shown at the right of the label (AI suggestion button, counter…). */
  accessory?: React.ReactNode;
  /** Span the full width of a .form-grid. */
  full?: boolean;
  children: React.ReactNode;
};

/**
 * Label + control + hint. Wrap exactly one input, select or textarea.
 * With an `accessory` (a button), the label is tied to the control by id instead of wrapping it,
 * so that clicking the label text focuses the field and never presses the button.
 */
export function Field({ label, hint, error, accessory, full, children }: FieldProps) {
  const generated = useId();
  const className = `field${full ? " field-full" : ""}${error ? " field-invalid" : ""}`;
  const help = error ? <span className="field-error">{error}</span> : hint ? <span className="field-hint">{hint}</span> : null;
  if (!accessory) {
    return (
      <label className={className}>
        <span className="field-label"><span>{label}</span></span>
        {children}
        {help}
      </label>
    );
  }
  const child = isValidElement<{ id?: string }>(children) ? children : null;
  const id = child?.props.id || `field-${generated}`;
  return (
    <div className={className}>
      <span className="field-label"><label htmlFor={id}>{label}</label>{accessory}</span>
      {child && !child.props.id ? cloneElement(child, { id }) : children}
      {help}
    </div>
  );
}

export type ProgressBarProps = {
  /** 0 to 1. */
  value: number;
  label?: string;
  tone?: "accent" | "ai" | "success";
  size?: "sm" | "md";
};

export function ProgressBar({ value, label, tone = "accent", size = "md" }: ProgressBarProps) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className={`progress progress-${size} progress-${tone}`} role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div style={{ width: `${percent}%` }} />
    </div>
  );
}

export type ProgressRingProps = {
  /** 0 to 1. */
  value: number;
  size?: number;
  stroke?: number;
  /** Content drawn in the centre (number, icon). */
  children?: React.ReactNode;
  label?: string;
};

export function ProgressRing({ value, size = 72, stroke = 7, children, label }: ProgressRingProps) {
  const clamped = Math.max(0, Math.min(1, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className="progress-ring" style={{ width: size, height: size }} role="img" aria-label={label || `${Math.round(clamped * 100)} %`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle className="progress-ring-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className="progress-ring-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {children && <div className="progress-ring-center">{children}</div>}
    </div>
  );
}

export type AIButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  /** Shows a spinner and disables the button. */
  busy?: boolean;
  /** "soft" (default, tinted) for inline helpers, "solid" for the main AI action of a screen. */
  variant?: "soft" | "solid";
  size?: "sm" | "md";
};

/** Every action that calls the AI uses this button, so AI is recognizable at a glance (violet, sparkles). */
export function AIButton({ busy, variant = "soft", size = "md", children, disabled, className, ...props }: AIButtonProps) {
  return (
    <button
      type="button"
      className={`btn ${variant === "solid" ? "btn-ai-solid" : "btn-ai"}${size === "sm" ? " btn-sm" : ""}${className ? ` ${className}` : ""}`}
      disabled={disabled || busy}
      {...props}
    >
      {busy ? <Spinner size={size === "sm" ? 13 : 15} /> : <Sparkles size={size === "sm" ? 13 : 15} aria-hidden="true" />}
      {children}
    </button>
  );
}

export type BannerProps = {
  tone?: "info" | "success" | "warning" | "error" | "ai";
  icon?: React.ReactNode;
  title?: string;
  children?: React.ReactNode;
  /** Buttons or links on the right. */
  actions?: React.ReactNode;
};

/** Inline message attached to a place on the page (errors that need action, tips, states). Use toasts for transient confirmations. */
export function Banner({ tone = "info", icon, title, children, actions }: BannerProps) {
  return (
    <div className={`banner banner-${tone}`} role={tone === "error" ? "alert" : "note"}>
      {icon && <span className="banner-icon" aria-hidden="true">{icon}</span>}
      <div className="banner-body">
        {title && <strong>{title}</strong>}
        {children && <div>{children}</div>}
      </div>
      {actions && <div className="banner-actions">{actions}</div>}
    </div>
  );
}
