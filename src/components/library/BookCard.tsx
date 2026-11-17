"use client";

import Link from "@/components/AppLink";
import { useAppRouter } from "@/components/AppLink";
import { Copy, Download, FolderOpen, MoreHorizontal, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Menu, ProgressBar } from "@/components/ui";
import { formatNumber, formatRelativeTime, projectStats } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import { BookCover } from "./BookCover";
import styles from "./library.module.css";

export type BookCardProps = {
  project: BookProject;
  onDuplicate: (project: BookProject) => void;
  onExport: (project: BookProject) => void;
  onDelete: (project: BookProject) => void;
};

export function BookCard({ project, onDuplicate, onExport, onDelete }: BookCardProps) {
  const { tr, locale } = useLocale();
  const router = useAppRouter();
  const stats = projectStats(project);
  const href = `/projects/${project.id}`;
  const untitled = tr("Sans titre", "Untitled", "Без названия");
  const title = project.title.trim() || untitled;
  const words = `${formatNumber(stats.words, locale)} ${tr(stats.words === 1 ? "mot" : "mots", stats.words === 1 ? "word" : "words", "слов")}`;

  return (
    <article className={styles.book} aria-label={title}>
      <Link href={href} className={styles.coverLink} aria-label={tr(`Ouvrir « ${title} »`, `Open “${title}”`, `Открыть «${title}»`)}>
        <BookCover project={project} untitled={untitled} />
      </Link>
      <div className={styles.meta}>
        <div className={styles.titleRow}>
          <Link href={href} className={`${styles.title} clamp-2`} title={title}>{title}</Link>
          <Menu
            label={tr(`Actions pour « ${title} »`, `Actions for “${title}”`, `Действия для «${title}»`)}
            trigger={<MoreHorizontal size={17} />}
            triggerClassName="btn btn-icon btn-sm btn-ghost"
            items={[
              { label: tr("Ouvrir", "Open", "Открыть"), icon: <FolderOpen size={15} />, onSelect: () => router.push(href) },
              { label: tr("Dupliquer", "Duplicate", "Дублировать"), icon: <Copy size={15} />, onSelect: () => onDuplicate(project) },
              { label: tr("Exporter une copie (.json)", "Export a copy (.json)", "Экспортировать копию (.json)"), icon: <Download size={15} />, onSelect: () => onExport(project) },
              "separator",
              { label: tr("Supprimer…", "Delete…", "Удалить…"), icon: <Trash2 size={15} />, destructive: true, onSelect: () => onDelete(project) },
            ]}
          />
        </div>
        <span className={`${styles.details} truncate`}>{project.genre.trim() ? `${project.genre.trim()} · ${words}` : words}</span>
        {stats.targetWords > 0 && (
          <div className={styles.progress}>
            <ProgressBar
              value={stats.progress}
              size="sm"
              label={tr(`${Math.round(stats.progress * 100)} % de l'objectif`, `${Math.round(stats.progress * 100)}% of the goal`, `${Math.round(stats.progress * 100)} % цели`)}
            />
          </div>
        )}
        <span className={styles.modified}>{tr("Modifié", "Edited", "Изменён")} {formatRelativeTime(project.updatedAt, locale)}</span>
      </div>
    </article>
  );
}
