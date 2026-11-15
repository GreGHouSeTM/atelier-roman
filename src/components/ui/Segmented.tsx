"use client";

export type SegmentedOption<T extends string> = { value: T; label: string; icon?: React.ReactNode; badge?: number };

export type SegmentedProps<T extends string> = {
  value: T;
  onChange: (value: T) => void;
  options: Array<SegmentedOption<T>>;
  /** Accessible name of the group. */
  label: string;
  size?: "sm" | "md";
  disabled?: boolean;
};

/** Segmented control (iOS/macOS style) to switch between 2–5 views of the same content. */
export function Segmented<T extends string>({ value, onChange, options, label, size = "md", disabled }: SegmentedProps<T>) {
  return (
    <div className={`segmented segmented-${size}`} role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="tab"
          aria-selected={option.value === value}
          className={option.value === value ? "active" : ""}
          disabled={disabled}
          onClick={() => onChange(option.value)}
        >
          {option.icon}
          <span>{option.label}</span>
          {typeof option.badge === "number" && option.badge > 0 && <span className="segmented-badge">{option.badge}</span>}
        </button>
      ))}
    </div>
  );
}
