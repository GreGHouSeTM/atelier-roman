"use client";

import { useEffect, useRef, useState } from "react";

export type MenuItem =
  | {
      label: string;
      icon?: React.ReactNode;
      onSelect: () => void;
      destructive?: boolean;
      disabled?: boolean;
      /** Small text on the right (shortcut, state). */
      hint?: string;
      checked?: boolean;
    }
  | "separator";

export type MenuProps = {
  /** Content of the trigger button. */
  trigger: React.ReactNode;
  /** Accessible name of the trigger when it only shows an icon. */
  label: string;
  items: MenuItem[];
  /** Class of the trigger button. Default "btn btn-icon btn-ghost". */
  triggerClassName?: string;
  align?: "start" | "end";
  disabled?: boolean;
};

/** Dropdown menu for secondary actions ("…" buttons). Closes on outside click, Escape or selection. */
export function Menu({ trigger, label, items, triggerClassName = "btn btn-icon btn-ghost", align = "end", disabled }: MenuProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const buttons = [...(root.current?.querySelectorAll<HTMLButtonElement>(".menu-item:not(:disabled)") || [])];
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "ArrowDown" ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
        buttons[next].focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={root}>
      <button type="button" className={triggerClassName} aria-haspopup="menu" aria-expanded={open} aria-label={label} title={label} disabled={disabled} onClick={() => setOpen((value) => !value)}>
        {trigger}
      </button>
      {open && (
        <div className={`menu-popover menu-${align}`} role="menu">
          {items.map((item, index) => item === "separator" ? (
            <div key={index} className="menu-separator" role="separator" />
          ) : (
            <button
              key={index}
              type="button"
              role="menuitem"
              className={`menu-item${item.destructive ? " menu-item-danger" : ""}`}
              disabled={item.disabled}
              onClick={() => { setOpen(false); item.onSelect(); }}
            >
              {item.icon && <span className="menu-item-icon" aria-hidden="true">{item.icon}</span>}
              <span className="menu-item-label">{item.label}</span>
              {item.checked && <span className="menu-item-hint" aria-hidden="true">✓</span>}
              {item.hint && <span className="menu-item-hint">{item.hint}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
