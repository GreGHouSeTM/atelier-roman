"use client";

import Link from "@/components/AppLink";
import { useMemo, useState } from "react";
import { Check, MessageSquareText, Pencil, SpellCheck, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { AIButton, AutoTextarea, EmptyState } from "@/components/ui";
import type { SceneAnnotation } from "@/lib/types";
import styles from "./Notes.module.css";

type NotesPanelProps = {
  notes: SceneAnnotation[];
  activeNoteId: string | null;
  assistantBusy: boolean;
  /** Link to the chapter revision screen, for scenes. */
  reviewHref: string | null;
  onJump: (note: SceneAnnotation) => void;
  onEdit: (noteId: string, text: string) => void;
  onDelete: (note: SceneAnnotation) => void;
  onProcess: (notes: SceneAnnotation[]) => void;
};

const ORDER: Record<SceneAnnotation["status"], number> = { open: 0, orphaned: 1, applied: 2 };

export function NotesPanel({ notes, activeNoteId, assistantBusy, reviewHref, onJump, onEdit, onDelete, onProcess }: NotesPanelProps) {
  const { tr } = useLocale();
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  const sorted = useMemo(() => [...notes].sort((a, b) => ORDER[a.status] - ORDER[b.status] || a.start - b.start), [notes]);
  const open = sorted.filter((note) => note.status === "open");
  const chosen = open.filter((note) => selected.includes(note.id));

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  if (!notes.length) {
    return (
      <div className={styles.panel}>
        <div className={styles.scroll}>
          <EmptyState
            compact
            icon={<MessageSquareText size={24} />}
            title={tr("Aucune note sur ce texte", "No notes on this text", "Заметок к тексту нет")}
            description={tr(
              "Sélectionnez un passage, puis « Ajouter une note » : un rappel pour vous, ou une consigne que l'assistant pourra traiter.",
              "Select a passage, then “Add a note”: a reminder for yourself, or an instruction the assistant can work on.",
              "Выделите фрагмент и нажмите «Добавить заметку»: напоминание себе или указание, которое сможет выполнить помощник.",
            )}
          />
        </div>
        {reviewHref && <div className={styles.footer}><Link href={reviewHref} className="btn btn-ghost btn-sm"><SpellCheck size={14} />{tr("Réviser le chapitre", "Revise the chapter", "Редактура главы")}</Link></div>}
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <ul className={styles.scroll} aria-label={tr("Notes", "Notes", "Заметки")}>
        {sorted.map((note) => {
          const isEditing = editing?.id === note.id;
          return (
            <li key={note.id} className={styles.note} data-status={note.status} data-active={note.id === activeNoteId || undefined}>
              <div className={styles.noteTop}>
                {note.status === "open" && (
                  <input
                    type="checkbox"
                    className={styles.check}
                    checked={selected.includes(note.id)}
                    onChange={() => toggle(note.id)}
                    aria-label={tr("Choisir cette note", "Select this note", "Выбрать заметку")}
                  />
                )}
                <button type="button" className={`${styles.quote} clamp-3`} onClick={() => onJump(note)} disabled={note.status !== "open"} title={note.status === "open" ? tr("Afficher le passage", "Show the passage", "Показать фрагмент") : undefined}>
                  {note.quote}
                </button>
              </div>
              {isEditing ? (
                <div className={styles.editor}>
                  <AutoTextarea
                    className="textarea"
                    value={editing.text}
                    minRows={2}
                    maxHeight={240}
                    autoFocus
                    aria-label={tr("Texte de la note", "Note text", "Текст заметки")}
                    onChange={(event) => setEditing({ id: note.id, text: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") { event.stopPropagation(); setEditing(null); }
                      if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && editing.text.trim()) { onEdit(note.id, editing.text.trim()); setEditing(null); }
                    }}
                  />
                  <div className={styles.row}>
                    <button type="button" className="btn btn-primary btn-sm" disabled={!editing.text.trim()} onClick={() => { onEdit(note.id, editing.text.trim()); setEditing(null); }}>
                      <Check size={14} />{tr("Enregistrer la note", "Save the note", "Сохранить заметку")}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(null)}>{tr("Annuler", "Cancel", "Отмена")}</button>
                  </div>
                </div>
              ) : (
                <p className={styles.text}>{note.note}</p>
              )}
              {!isEditing && (
                <div className={styles.row}>
                  {note.status === "applied" && <span className="badge badge-success">{tr("Traitée", "Done", "Выполнена")}</span>}
                  {note.status === "orphaned" && <span className="badge badge-warning" title={tr("Le passage a été modifié ou supprimé. Supprimez la note, puis sélectionnez à nouveau le passage.", "The passage was changed or deleted. Delete the note, then select the passage again.", "Фрагмент изменён или удалён. Удалите заметку и снова выделите фрагмент.")}>{tr("Passage introuvable", "Passage not found", "Фрагмент не найден")}</span>}
                  <span className="grow" />
                  {note.status === "open" && (
                    <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => setEditing({ id: note.id, text: note.note })} aria-label={tr("Modifier la note", "Edit the note", "Изменить заметку")} title={tr("Modifier", "Edit", "Изменить")}>
                      <Pencil size={14} />
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => onDelete(note)} aria-label={tr("Supprimer la note", "Delete the note", "Удалить заметку")} title={tr("Supprimer", "Delete", "Удалить")}>
                    <Trash2 size={14} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className={styles.footer}>
        {open.length > 0 && (
          <AIButton
            variant="solid"
            size="sm"
            disabled={assistantBusy}
            onClick={() => { onProcess(chosen.length ? chosen : open); setSelected([]); }}
          >
            {chosen.length
              ? tr(`Traiter avec l'assistant (${chosen.length})`, `Work on with the assistant (${chosen.length})`, `Обработать с помощником (${chosen.length})`)
              : tr("Traiter toutes les notes", "Work on all notes", "Обработать все заметки")}
          </AIButton>
        )}
        {reviewHref && <Link href={reviewHref} className="btn btn-ghost btn-sm"><SpellCheck size={14} />{tr("Réviser le chapitre", "Revise the chapter", "Редактура главы")}</Link>}
      </div>
    </div>
  );
}
