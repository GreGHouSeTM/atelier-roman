"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import { buildSegments, passageRects, type Highlight } from "@/components/studio/mirror";
import { frenchTypography } from "@/components/studio/typography";
import styles from "./Editor.module.css";

export type TextSize = "s" | "m" | "l";

/** Position of a passage, relative to the editor box (for floating toolbars). */
export type PassageAnchor = { top: number; bottom: number; left: number; right: number; boxWidth: number; spaceAbove: number };

export type EditorHandle = {
  focus: () => void;
  /** Current selection, or null when the caret is collapsed. */
  selection: () => { start: number; end: number } | null;
  /** Selects a passage, scrolls it into view and focuses the editor. */
  select: (start: number, end: number) => void;
  /** Scrolls a passage into view without moving the caret. */
  reveal: (start: number, end: number) => void;
  anchor: (start: number, end: number) => PassageAnchor | null;
};

type EditorProps = {
  text: string;
  highlights: Highlight[];
  textSize: TextSize;
  frenchHelpers: boolean;
  /** Typing helpers never produce what the author asked the AI to avoid (em dash, ellipsis character). */
  avoid?: { dashes?: boolean; ellipsis?: boolean };
  placeholder: string;
  label: string;
  /** Language of the book (spell checking). */
  lang: string;
  /** Scrolling ancestor, used to bring passages into view. */
  scroller: React.RefObject<HTMLElement | null>;
  onChangeText: (value: string) => void;
  onSelectionChange: (selection: { start: number; end: number } | null) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Floating elements positioned over the text (selection toolbar, note composer). */
  children?: React.ReactNode;
};

/**
 * The manuscript editor: a plain textarea over a mirror that draws highlights behind the text.
 * The mirror sizes the box, so the textarea always grows with the text and never scrolls itself.
 */
export const Editor = forwardRef<EditorHandle, EditorProps>(function Editor(
  { text, highlights, textSize, frenchHelpers, avoid, placeholder, label, lang, scroller, onChangeText, onSelectionChange, onKeyDown, children },
  forwarded,
) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const segments = useMemo(() => buildSegments(text, highlights), [text, highlights]);

  useImperativeHandle(forwarded, () => {
    const reveal = (start: number, end: number) => {
      const container = scroller.current;
      const rect = passageRects(mirrorRef.current, start, end)[0];
      if (!container || !rect) return;
      const frame = container.getBoundingClientRect();
      const visible = rect.top >= frame.top + 80 && rect.bottom <= frame.bottom - 80;
      if (visible) return;
      container.scrollTo({ top: rect.top - frame.top + container.scrollTop - frame.height / 3, behavior: "smooth" });
    };
    return {
      focus: () => inputRef.current?.focus({ preventScroll: true }),
      selection: () => {
        const element = inputRef.current;
        if (!element || element.selectionStart === element.selectionEnd) return null;
        return { start: element.selectionStart, end: element.selectionEnd };
      },
      select: (start, end) => {
        const element = inputRef.current;
        if (!element) return;
        element.focus({ preventScroll: true });
        element.setSelectionRange(start, end);
        reveal(start, end);
      },
      reveal,
      anchor: (start, end) => {
        const box = boxRef.current;
        const rects = passageRects(mirrorRef.current, start, end);
        if (!box || !rects.length) return null;
        const frame = box.getBoundingClientRect();
        const first = rects[0];
        const last = rects[rects.length - 1];
        const top = scroller.current?.getBoundingClientRect().top ?? 0;
        return {
          top: first.top - frame.top,
          bottom: last.bottom - frame.top,
          left: Math.min(...rects.map((rect) => rect.left)) - frame.left,
          right: Math.max(...rects.map((rect) => rect.right)) - frame.left,
          boxWidth: frame.width,
          spaceAbove: first.top - top,
        };
      },
    };
  }, [scroller]);

  const reportSelection = (element: HTMLTextAreaElement) => {
    onSelectionChange(element.selectionStart === element.selectionEnd ? null : { start: element.selectionStart, end: element.selectionEnd });
  };

  // Programmatic selections (and some platforms) only fire the native "select" event.
  const reportRef = useRef(reportSelection);
  reportRef.current = reportSelection;
  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    const listener = () => reportRef.current(element);
    element.addEventListener("select", listener);
    return () => element.removeEventListener("select", listener);
  }, []);

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const element = event.currentTarget;
    const value = element.value;
    onChangeText(value);
    const native = event.nativeEvent as InputEvent;
    if (!frenchHelpers || native.isComposing || native.inputType !== "insertText" || !native.data) return;
    const caret = element.selectionStart;
    if (caret !== element.selectionEnd) return;
    const fix = frenchTypography(value, caret, native.data, avoid);
    if (!fix) return;
    // Applied as its own edit, right after the keystroke has been rendered, so that one undo restores exactly what was typed.
    queueMicrotask(() => {
      if (element.value !== value || element.selectionStart !== caret || document.activeElement !== element) return;
      element.setSelectionRange(fix.start, fix.end);
      if (document.execCommand("insertText", false, fix.insert)) return;
      const next = value.slice(0, fix.start) + fix.insert + value.slice(fix.end);
      onChangeText(next);
      const position = fix.start + fix.insert.length;
      window.requestAnimationFrame(() => element.setSelectionRange(position, position));
    });
  };

  return (
    <div ref={boxRef} className={styles.box} data-size={textSize}>
      <div ref={mirrorRef} className={styles.mirror} aria-hidden="true">
        {segments.map((segment, index) => segment.kind
          ? <mark key={`${index}-${segment.kind}-${segment.id || ""}`} className={styles[segment.kind]}>{segment.text}</mark>
          : <span key={index}>{segment.text}</span>)}
        {"\u200B"}
      </div>
      <textarea
        ref={inputRef}
        className={styles.input}
        value={text}
        aria-label={label}
        placeholder={placeholder}
        spellCheck
        lang={lang}
        onChange={handleChange}
        onSelect={(event) => reportSelection(event.currentTarget)}
        onMouseUp={(event) => reportSelection(event.currentTarget)}
        onKeyUp={(event) => reportSelection(event.currentTarget)}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (!next || !boxRef.current?.contains(next)) onSelectionChange(null);
        }}
        onScroll={(event) => { event.currentTarget.scrollTop = 0; }}
        onKeyDown={onKeyDown}
      />
      {children}
    </div>
  );
});
