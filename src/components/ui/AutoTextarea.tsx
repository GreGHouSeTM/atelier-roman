"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useRef } from "react";

export type AutoTextareaProps = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  /** Minimum number of visible lines. Default 2. */
  minRows?: number;
  /** Maximum height in pixels before the field scrolls. Default: unlimited. */
  maxHeight?: number;
};

/** A <textarea> that grows with its content. Use with className="textarea" (forms) or your own class. */
export const AutoTextarea = forwardRef<HTMLTextAreaElement, AutoTextareaProps>(function AutoTextarea(
  { minRows = 2, maxHeight, value, className = "textarea", style, ...props },
  forwarded,
) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(forwarded, () => ref.current as HTMLTextAreaElement);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    const next = maxHeight ? Math.min(element.scrollHeight, maxHeight) : element.scrollHeight;
    element.style.height = `${next + 2}px`;
    element.style.overflowY = maxHeight && element.scrollHeight > maxHeight ? "auto" : "hidden";
  }, [value, maxHeight]);

  return <textarea ref={ref} rows={minRows} value={value} className={className} style={style} {...props} />;
});
