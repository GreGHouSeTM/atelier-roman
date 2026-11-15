"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { useLocale } from "@/components/Providers";

export type ConfirmOptions = {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Red confirm button for deletions and other irreversible actions. */
  destructive?: boolean;
};

type ConfirmContextValue = { confirm: (options: ConfirmOptions) => Promise<boolean> };
const ConfirmContext = createContext<ConfirmContextValue | null>(null);

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const { tr } = useLocale();
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => new Promise<boolean>((resolve) => {
    resolver.current?.(false);
    resolver.current = resolve;
    setOptions(next);
  }), []);

  const settle = (value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  };

  const value = useMemo(() => ({ confirm }), [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Dialog
        open={Boolean(options)}
        onClose={() => settle(false)}
        title={options?.title || ""}
        description={options?.description}
        size="sm"
        footer={options && (
          <>
            <button type="button" className="btn btn-secondary" onClick={() => settle(false)}>{options.cancelLabel || tr("Annuler", "Cancel", "Отмена")}</button>
            <button type="button" className={`btn ${options.destructive ? "btn-danger" : "btn-primary"}`} onClick={() => settle(true)} autoFocus>{options.confirmLabel}</button>
          </>
        )}
      />
    </ConfirmContext.Provider>
  );
}

/**
 * Replacement for window.confirm:
 * `const { confirm } = useConfirm(); if (await confirm({ title, description, confirmLabel, destructive: true })) …`
 */
export function useConfirm(): ConfirmContextValue {
  const context = useContext(ConfirmContext);
  if (!context) throw new Error("useConfirm must be used inside Providers");
  return context;
}
