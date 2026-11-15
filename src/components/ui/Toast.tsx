"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

export type ToastTone = "neutral" | "success" | "error";
export type ToastOptions = {
  tone?: ToastTone;
  /** Optional secondary line. */
  description?: string;
  /** Optional action button, e.g. { label: "Annuler", onClick: undo }. */
  action?: { label: string; onClick: () => void };
  /** Milliseconds before the toast disappears. Default 4000 (7000 with an action). */
  duration?: number;
};

type ToastItem = ToastOptions & { id: number; message: string };
type ToastContextValue = { toast: (message: string, options?: ToastOptions) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counter = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback((message: string, options: ToastOptions = {}) => {
    counter.current += 1;
    const id = counter.current;
    setItems((current) => [...current.slice(-2), { ...options, id, message }]);
    window.setTimeout(() => dismiss(id), options.duration ?? (options.action ? 7000 : 4000));
  }, [dismiss]);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" role="status" aria-live="polite">
        {items.map((item) => (
          <div key={item.id} className={`toast toast-${item.tone || "neutral"}`}>
            <span className="toast-icon" aria-hidden="true">
              {item.tone === "success" ? <CheckCircle2 size={17} /> : item.tone === "error" ? <AlertCircle size={17} /> : <Info size={17} />}
            </span>
            <div className="toast-body">
              <strong>{item.message}</strong>
              {item.description && <span>{item.description}</span>}
            </div>
            {item.action && (
              <button type="button" className="toast-action" onClick={() => { item.action?.onClick(); dismiss(item.id); }}>
                {item.action.label}
              </button>
            )}
            <button type="button" className="toast-close" onClick={() => dismiss(item.id)} aria-label="×"><X size={14} /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/** `const { toast } = useToast(); toast("Chapitre supprimé", { action: { label: "Annuler", onClick: undo } })` */
export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside Providers");
  return context;
}
