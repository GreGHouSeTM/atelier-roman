"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useLocale } from "@/components/Providers";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Short explanation under the title. */
  description?: string;
  /** "sm" 420px (confirmations), "md" 560px (forms), "lg" 760px, "xl" 980px (comparisons). */
  size?: "sm" | "md" | "lg" | "xl";
  children?: React.ReactNode;
  /** Buttons, right-aligned. Put the primary action last. */
  footer?: React.ReactNode;
  /** Prevent closing with Escape / backdrop while something is running. */
  locked?: boolean;
  className?: string;
};

/**
 * Modal sheet built on the native <dialog>: focus is trapped, Escape closes, the page behind is inert.
 * Render it unconditionally and drive it with `open`.
 */
export function Dialog({ open, onClose, title, description, size = "md", children, footer, locked, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { tr } = useLocale();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className={`dialog dialog-${size}${className ? ` ${className}` : ""}`}
      aria-label={title}
      onCancel={(event) => { event.preventDefault(); if (!locked) onClose(); }}
      onClose={() => { if (open) onClose(); }}
      onMouseDown={(event) => { if (event.target === ref.current && !locked) onClose(); }}
    >
      {open && (
        <div className="dialog-panel">
          <header className="dialog-header">
            <div>
              <h2>{title}</h2>
              {description && <p>{description}</p>}
            </div>
            {!locked && <button type="button" className="btn btn-icon btn-ghost" onClick={onClose} aria-label={tr("Fermer", "Close", "Закрыть")}><X size={18} /></button>}
          </header>
          {children && <div className="dialog-body">{children}</div>}
          {footer && <footer className="dialog-footer">{footer}</footer>}
        </div>
      )}
    </dialog>
  );
}
