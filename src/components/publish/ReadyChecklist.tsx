"use client";

import Link from "@/components/AppLink";
import { Check, CircleDot } from "lucide-react";
import { useProject } from "@/components/project/ProjectProvider";
import { useLocale } from "@/components/Providers";
import type { Book, BookWarning } from "@/lib/export/book";
import styles from "./publish.module.css";

type Item = { id: string; ok: boolean; label: string; detail?: string; href?: string; action?: string };

function findWarning<K extends BookWarning["kind"]>(book: Book, kind: K): Extract<BookWarning, { kind: K }> | undefined {
  return book.warnings.find((warning): warning is Extract<BookWarning, { kind: K }> => warning.kind === kind);
}

/** "Prêt à publier": what is done and what is worth a look. Nothing here blocks the export. */
export function ReadyChecklist({ book, coverReady }: { book: Book; coverReady: boolean }) {
  const { tr } = useLocale();
  const { project } = useProject();
  const base = `/projects/${project.id}`;
  const unwritten = findWarning(book, "unwritten-scenes");
  const notes = findWarning(book, "open-notes");
  const coherence = findWarning(book, "open-coherence");
  const firstUnwrittenScene = project.chapters.flatMap((chapter) => chapter.scenes).find((scene) => !scene.text?.trim());
  /** `forms` = [French singular, French plural, English singular, English plural, Russian label]. */
  const plural = (count: number, forms: [string, string, string, string, string]) =>
    tr(`${count} ${count > 1 ? forms[1] : forms[0]}`, `${count} ${count > 1 ? forms[3] : forms[2]}`, `${forms[4]}: ${count}`);

  const items: Item[] = [
    { id: "title", ok: Boolean(project.title.trim()), label: tr("Titre", "Title", "Название"), href: `${base}/brief`, action: tr("Ajouter", "Add", "Добавить") },
    { id: "author", ok: Boolean(book.meta.author), label: tr("Auteur", "Author", "Автор"), href: "#book", action: tr("Ajouter", "Add", "Добавить") },
    { id: "cover", ok: coverReady, label: tr("Couverture", "Cover", "Обложка"), href: "#cover", action: tr("Choisir", "Choose", "Выбрать") },
    { id: "description", ok: Boolean(book.meta.description), label: tr("Quatrième de couverture", "Back-cover copy", "Аннотация"), href: "#blurb", action: tr("Rédiger", "Write", "Написать") },
    {
      id: "scenes", ok: !unwritten, label: tr("Scènes écrites", "Scenes written", "Сцены написаны"),
      detail: unwritten ? plural(unwritten.count, ["scène à écrire", "scènes à écrire", "scene to write", "scenes to write", "Сцен к написанию"]) : undefined,
      href: `${base}/write${firstUnwrittenScene ? `?scene=${firstUnwrittenScene.id}` : ""}`, action: tr("Écrire", "Write", "Писать"),
    },
    {
      id: "notes", ok: !notes, label: tr("Notes traitées", "Notes resolved", "Заметки разобраны"),
      detail: notes ? plural(notes.count, ["note ouverte", "notes ouvertes", "open note", "open notes", "Открытых заметок"]) : undefined,
      href: `${base}/review`, action: tr("Relire", "Review", "Проверить"),
    },
    {
      id: "coherence", ok: !coherence, label: tr("Cohérence", "Consistency", "Согласованность"),
      detail: coherence ? plural(coherence.count, ["point à vérifier", "points à vérifier", "issue to check", "issues to check", "Вопросов к проверке"]) : undefined,
      href: `${base}/review?tab=coherence`, action: tr("Vérifier", "Check", "Проверить"),
    },
  ];
  const done = items.filter((item) => item.ok).length;

  return (
    <section className={`card ${styles.checklist}`} aria-labelledby="ready-title">
      <div className={styles.checklistHeader}>
        <h2 id="ready-title">{done === items.length ? tr("Prêt à publier", "Ready to publish", "Готово к публикации") : tr("Avant de publier", "Before publishing", "Перед публикацией")}</h2>
        <span className="caption tabular">{done} / {items.length}</span>
      </div>
      <ul className={styles.checklistItems}>
        {items.map((item) => (
          <li key={item.id} className={item.ok ? styles.checkDone : styles.checkTodo}>
            <span className={styles.checkIcon} aria-hidden="true">{item.ok ? <Check size={14} strokeWidth={2.6} /> : <CircleDot size={14} />}</span>
            <span className={styles.checkLabel}>
              {item.label}
              {item.detail && <span className="caption"> · {item.detail}</span>}
              <span className="sr-only">{item.ok ? tr(" : fait", ": done", ": готово") : tr(" : à faire", ": to do", ": сделать")}</span>
            </span>
            {!item.ok && item.href && (item.href.startsWith("#")
              ? <a className="link" href={item.href}>{item.action}</a>
              : <Link className="link" href={item.href}>{item.action}</Link>)}
          </li>
        ))}
      </ul>
      {done < items.length && <p className={`caption ${styles.checklistNote}`}>{tr("Ces points ne bloquent pas l’export.", "None of this blocks the export.", "Это не мешает экспорту.")}</p>}
    </section>
  );
}
