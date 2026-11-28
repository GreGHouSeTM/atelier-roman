"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/Providers";
import { Banner, Dialog, Spinner } from "@/components/ui";
import { readDiskBackup, type BackupProjectEntry } from "@/lib/backup-client";
import { sanitizeProject } from "@/lib/import-project";
import { getProject, saveProject } from "@/lib/storage";
import { formatNumber, formatRelativeTime } from "@/lib/text";
import { forgetSetAside } from "./library-data";
import styles from "./library.module.css";

export type RestoreDialogProps = {
  open: boolean;
  /** Backed-up novels this browser does not have. */
  entries: BackupProjectEntry[];
  directory: string;
  onClose: () => void;
  onRestored: (count: number) => void;
};

/**
 * Brings novels back from the disk backups. Only novels missing from this browser are offered,
 * and each one is checked again just before writing: an existing novel is never overwritten.
 */
export function RestoreDialog({ open, entries, directory, onClose, onRestored }: RestoreDialogProps) {
  const { tr, locale } = useLocale();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setSelected(new Set(entries.map((entry) => entry.id)));
      setFailed([]);
    }
  }, [open, entries]);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function restore() {
    setBusy(true);
    const errors: string[] = [];
    let restored = 0;
    for (const entry of entries.filter((item) => selected.has(item.id))) {
      try {
        if (await getProject(entry.id)) continue;
        const project = sanitizeProject(await readDiskBackup(entry.id));
        if (!project || project.id !== entry.id) throw new Error("BACKUP_INVALID");
        await saveProject(project);
        forgetSetAside(entry.id);
        restored += 1;
      } catch {
        errors.push(entry.title || entry.id);
      }
    }
    setBusy(false);
    setFailed(errors);
    if (restored) onRestored(restored);
    if (!errors.length) onClose();
  }

  const count = selected.size;
  return (
    <Dialog
      open={open}
      onClose={onClose}
      locked={busy}
      size="md"
      title={tr("Restaurer mes romans", "Restore my novels", "Восстановить романы")}
      description={tr(
        "Ces romans sont dans les sauvegardes de votre ordinateur mais plus dans ce navigateur. Les romans déjà présents ne sont jamais remplacés.",
        "These novels are in your computer's backups but no longer in this browser. Novels already here are never replaced.",
        "Эти романы есть в резервных копиях на компьютере, но не в браузере. Существующие романы не заменяются.",
      )}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>{tr("Annuler", "Cancel", "Отмена")}</button>
          <button type="button" className="btn btn-primary" onClick={() => void restore()} disabled={busy || count === 0}>
            {busy && <Spinner size={15} />}
            {count > 1
              ? tr(`Restaurer ${count} romans`, `Restore ${count} novels`, `Восстановить романы: ${count}`)
              : tr("Restaurer le roman", "Restore the novel", "Восстановить роман")}
          </button>
        </>
      )}
    >
      {failed.length > 0 && (
        <Banner tone="error">
          {tr(`Impossible de lire : ${failed.join(", ")}.`, `Could not read: ${failed.join(", ")}.`, `Не удалось прочитать: ${failed.join(", ")}.`)}
        </Banner>
      )}
      <div className={styles.restoreList}>
        {entries.map((entry) => (
          <label key={entry.id} className={styles.restoreItem}>
            <input type="checkbox" checked={selected.has(entry.id)} onChange={() => toggle(entry.id)} disabled={busy} />
            <span className={styles.restoreText}>
              <strong>{entry.title || tr("Sans titre", "Untitled", "Без названия")}</strong>
              <span>
                {formatNumber(entry.wordCount, locale)} {tr("mots", "words", "слов")} · {tr("modifié", "edited", "изменён")} {entry.updatedAt ? formatRelativeTime(entry.updatedAt, locale) : "—"}
              </span>
            </span>
          </label>
        ))}
      </div>
      {directory && <p className="caption">{tr("Dossier des sauvegardes :", "Backup folder:", "Папка копий:")} <span className="tabular">{directory}</span></p>}
    </Dialog>
  );
}
