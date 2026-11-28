"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { MessageSquarePlus, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AutoTextarea } from "@/components/ui";
import type { PassageAnchor } from "./Editor";
import styles from "./Studio.module.css";

const GAP = 8;
/** Height of the sticky toolbar above the text: below it, a floating panel would be hidden. */
const TOP_CLEARANCE = 64;
/** A floating panel may use the page margins on both sides of the text column. */
const OVERHANG = 24;

/** Positions its content above a passage (or below when there is no room), inside the editor box. */
function Floating({ anchor, className, children, label, role }: { anchor: PassageAnchor; className: string; children: React.ReactNode; label: string; role: "toolbar" | "dialog" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const { offsetWidth: width, offsetHeight: height } = element;
    const above = anchor.spaceAbove > height + GAP + TOP_CLEARANCE;
    const top = above ? anchor.top - height - GAP : anchor.bottom + GAP;
    const centre = (anchor.left + anchor.right) / 2;
    const left = Math.max(-OVERHANG, Math.min(anchor.boxWidth + OVERHANG - width, centre - width / 2));
    setPosition({ top, left });
  }, [anchor]);

  return (
    <div
      ref={ref}
      className={className}
      role={role}
      aria-label={label}
      style={{ top: position?.top ?? anchor.bottom + GAP, left: position?.left ?? 0, visibility: position ? "visible" : "hidden" }}
      onMouseDown={(event) => {
        // Keep the text selection while clicking buttons of the floating panel.
        if ((event.target as HTMLElement).closest("button")) event.preventDefault();
      }}
    >
      {children}
    </div>
  );
}

type SelectionToolbarProps = {
  anchor: PassageAnchor;
  disabled: boolean;
  onAsk: () => void;
  onQuick: (request: string) => void;
  onNote: () => void;
};

export function SelectionToolbar({ anchor, disabled, onAsk, onQuick, onNote }: SelectionToolbarProps) {
  const { tr } = useLocale();
  const quick = [
    { label: tr("Améliorer", "Improve", "Улучшить"), title: tr("Améliorer le style", "Improve the style", "Улучшить стиль"), request: tr("Améliore le style de ce passage, sans en changer le sens.", "Improve the style of this passage without changing its meaning.", "Улучши стиль этого фрагмента, не меняя смысла.") },
    { label: tr("Raccourcir", "Shorten", "Сократить"), title: tr("Raccourcir le passage", "Shorten the passage", "Сократить фрагмент"), request: tr("Raccourcis ce passage en gardant l'essentiel.", "Shorten this passage, keeping what matters.", "Сократи этот фрагмент, сохранив главное.") },
    { label: tr("Développer", "Expand", "Развить"), title: tr("Développer le passage", "Expand the passage", "Развернуть фрагмент"), request: tr("Développe ce passage : plus de détails concrets et sensoriels, même ton.", "Expand this passage: more concrete and sensory detail, same tone.", "Разверни этот фрагмент: больше конкретных и чувственных деталей, тот же тон.") },
    { label: tr("Corriger", "Correct", "Исправить"), title: tr("Corriger l'orthographe et la grammaire", "Correct spelling and grammar", "Исправить орфографию и грамматику"), request: tr("Corrige l'orthographe, la grammaire et la ponctuation de ce passage, sans toucher au style.", "Correct the spelling, grammar and punctuation of this passage without touching the style.", "Исправь орфографию, грамматику и пунктуацию этого фрагмента, не трогая стиль.") },
  ];
  return (
    <Floating anchor={anchor} className={styles.selectionBar} role="toolbar" label={tr("Actions sur la sélection", "Selection actions", "Действия с выделением")}>
      <button type="button" className={styles.barAsk} onClick={onAsk} disabled={disabled} aria-label={tr("Demander à l'assistant", "Ask the assistant", "Спросить помощника")} title={tr("Demander à l'assistant (Ctrl+K)", "Ask the assistant (Ctrl+K)", "Спросить помощника (Ctrl+K)")}>
        <Sparkles size={14} />{tr("Demander", "Ask", "Спросить")}
      </button>
      <span className={styles.barSeparator} aria-hidden="true" />
      {quick.map((item) => (
        <button key={item.label} type="button" className={styles.barButton} onClick={() => onQuick(item.request)} disabled={disabled} title={item.title}>{item.label}</button>
      ))}
      <span className={styles.barSeparator} aria-hidden="true" />
      <button type="button" className={styles.barButton} onClick={onNote} aria-label={tr("Ajouter une note", "Add a note", "Добавить заметку")} title={tr("Ajouter une note sur ce passage", "Add a note on this passage", "Добавить заметку к фрагменту")}><MessageSquarePlus size={14} />{tr("Note", "Note", "Заметка")}</button>
    </Floating>
  );
}

type NoteComposerProps = {
  anchor: PassageAnchor;
  quote: string;
  error: string;
  onSave: (text: string) => void;
  onCancel: () => void;
};

export function NoteComposer({ anchor, quote, error, onSave, onCancel }: NoteComposerProps) {
  const { tr } = useLocale();
  const [text, setText] = useState("");
  return (
    <Floating anchor={anchor} className={styles.composer} role="dialog" label={tr("Nouvelle note", "New note", "Новая заметка")}>
      <blockquote className={`${styles.composerQuote} clamp-2`}>{quote}</blockquote>
      <AutoTextarea
        className="textarea"
        value={text}
        minRows={2}
        maxHeight={200}
        maxLength={2000}
        autoFocus
        aria-label={tr("Texte de la note", "Note text", "Текст заметки")}
        placeholder={tr("Ex. : rendre sa peur plus physique, moins expliquée…", "e.g. make her fear more physical, less explained…", "Например: сделать её страх телеснее, меньше объяснений…")}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") { event.stopPropagation(); onCancel(); }
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && text.trim()) onSave(text.trim());
        }}
      />
      {error && <p className={styles.composerError} role="alert">{error}</p>}
      <div className={styles.composerActions}>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>{tr("Annuler", "Cancel", "Отмена")}</button>
        <button type="button" className="btn btn-primary btn-sm" disabled={!text.trim()} onClick={() => onSave(text.trim())}>{tr("Enregistrer la note", "Save the note", "Сохранить заметку")}</button>
      </div>
    </Floating>
  );
}
