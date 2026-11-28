"use client";

import Link from "@/components/AppLink";
import { useCallback, useEffect, useState } from "react";
import { Copy, Download, FileUp, HardDrive, History } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, Dialog, Spinner, useConfirm, useToast } from "@/components/ui";
import {
  getBackupStatus, listDiskBackups, readDiskBackup, subscribeBackupStatus,
  type BackupListing, type BackupProjectEntry, type BackupStatus,
} from "@/lib/backup-client";
import { copyOfProject, sanitizeProject } from "@/lib/import-project";
import { getProject, getProjects, saveProject } from "@/lib/storage";
import { formatDate, formatNumber, formatRelativeTime, localDateKey } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import { exportProjects, forgetSetAside, keepCopyOnDisk, snapshotDate } from "@/components/library/library-data";
import { SettingsBlock, SettingsGroup, SettingsRow, SettingsSection } from "./SettingsLayout";
import { WebBackupFolder } from "./WebBackupFolder";
import { IS_WEB } from "@/lib/platform";
import styles from "./settings.module.css";

type Persistence = "unknown" | "persisted" | "not-persisted" | "unsupported";

export function BackupSettings() {
  const { tr, locale } = useLocale();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [listing, setListing] = useState<BackupListing | null>(null);
  const [listError, setListError] = useState(false);
  const [local, setLocal] = useState<Map<string, BookProject>>(new Map());
  const [status, setStatus] = useState<BackupStatus>(() => getBackupStatus());
  const [persistence, setPersistence] = useState<Persistence>("unknown");
  const [open, setOpen] = useState<BackupProjectEntry | null>(null);
  const [busyFile, setBusyFile] = useState("");

  const refresh = useCallback(async () => {
    try {
      const [disk, projects] = await Promise.all([listDiskBackups(), getProjects()]);
      setListing(disk);
      setLocal(new Map(projects.map((project) => [project.id, project])));
      setListError(false);
    } catch {
      setListError(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const unsubscribe = subscribeBackupStatus(setStatus);
    if (!navigator.storage?.persisted) setPersistence("unsupported");
    else navigator.storage.persisted().then((value) => setPersistence(value ? "persisted" : "not-persisted")).catch(() => setPersistence("unsupported"));
    return unsubscribe;
  }, [refresh]);

  async function exportAll() {
    const projects = await getProjects();
    if (!projects.length) {
      toast(tr("Aucun roman à exporter pour l'instant.", "No novel to export yet.", "Пока нечего экспортировать."));
      return;
    }
    exportProjects(projects, `atelier-roman-${localDateKey()}.json`);
    toast(tr(`${projects.length} roman${projects.length > 1 ? "s" : ""} exporté${projects.length > 1 ? "s" : ""}`, `${projects.length} novel${projects.length > 1 ? "s" : ""} exported`, `Экспортировано романов: ${projects.length}`), { tone: "success" });
  }

  async function requestPersistence() {
    try {
      const granted = await navigator.storage.persist();
      setPersistence(granted ? "persisted" : "not-persisted");
      toast(granted
        ? tr("Le navigateur conservera vos romans.", "The browser will keep your novels.", "Браузер сохранит ваши романы.")
        : tr("Le navigateur a refusé. Les sauvegardes sur disque restent votre filet de sécurité.", "The browser declined. Disk backups remain your safety net.", "Браузер отказал. Резервные копии на диске остаются вашей страховкой."), { tone: granted ? "success" : "neutral" });
    } catch {
      setPersistence("unsupported");
    }
  }

  async function copyPath() {
    if (!listing?.directory) return;
    try {
      await navigator.clipboard.writeText(listing.directory);
      toast(tr("Chemin copié", "Path copied", "Путь скопирован"), { tone: "success" });
    } catch {
      toast(tr("Le chemin n'a pas pu être copié.", "The path could not be copied.", "Не удалось скопировать путь."), { tone: "error" });
    }
  }

  function snapshotLabel(file: string): string {
    const { date, kept } = snapshotDate(file);
    if (!date) return file;
    if (kept) return tr(
      `${formatDate(date, locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · avant une restauration`,
      `${formatDate(date, locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · before a restore`,
      `${formatDate(date, locale, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })} · до восстановления`,
    );
    return formatDate(date, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }

  async function loadSnapshot(entry: BackupProjectEntry, file: string): Promise<BookProject | null> {
    try {
      const project = sanitizeProject(await readDiskBackup(entry.id, file));
      if (!project) throw new Error("BACKUP_INVALID");
      return project;
    } catch {
      toast(tr("Cette sauvegarde n'a pas pu être lue.", "This backup could not be read.", "Не удалось прочитать эту копию."), { tone: "error" });
      return null;
    }
  }

  async function restoreAsCopy(entry: BackupProjectEntry, file: string) {
    setBusyFile(`${file}:copy`);
    try {
      const project = await loadSnapshot(entry, file);
      if (!project) return;
      const { date } = snapshotDate(file);
      const suffix = date ? formatDate(date, locale, { day: "numeric", month: "short" }) : tr("sauvegarde", "backup", "копия");
      const copy = copyOfProject(project, tr(`${project.title} (copie du ${suffix})`, `${project.title} (copy from ${suffix})`, `${project.title} (копия от ${suffix})`));
      await saveProject(copy);
      toast(tr("Copie restaurée dans la bibliothèque", "Copy restored to the library", "Копия восстановлена в библиотеку"), {
        tone: "success",
        description: copy.title,
      });
      setOpen(null);
      await refresh();
    } catch {
      toast(tr("La copie n'a pas pu être enregistrée dans ce navigateur.", "The copy could not be saved in this browser.", "Не удалось сохранить копию в браузере."), { tone: "error" });
    } finally {
      setBusyFile("");
    }
  }

  async function restoreInPlace(entry: BackupProjectEntry, file: string) {
    const current = await getProject(entry.id);
    const label = snapshotLabel(file);
    const ok = await confirm({
      title: current
        ? tr("Remplacer la version actuelle ?", "Replace the current version?", "Заменить текущую версию?")
        : tr("Restaurer ce roman ?", "Restore this novel?", "Восстановить роман?"),
      description: current
        ? tr(
          `« ${current.title || "Sans titre"} » (${formatNumber(current.wordCount, locale)} mots, modifié ${formatRelativeTime(current.updatedAt, locale)}) sera remplacé par la version du ${label}. La version actuelle est d'abord gardée dans les sauvegardes : vous pourrez y revenir.`,
          `“${current.title || "Untitled"}” (${formatNumber(current.wordCount, locale)} words, modified ${formatRelativeTime(current.updatedAt, locale)}) will be replaced by the version from ${label}. The current version is kept in the backups first, so you can go back to it.`,
          `«${current.title || "Без названия"}» (${formatNumber(current.wordCount, locale)} слов, изменён ${formatRelativeTime(current.updatedAt, locale)}) будет заменён версией от ${label}. Текущая версия сначала сохраняется в резервных копиях.`,
        )
        : tr(`La version du ${label} sera ajoutée à la bibliothèque.`, `The version from ${label} will be added to the library.`, `Версия от ${label} будет добавлена в библиотеку.`),
      confirmLabel: current ? tr("Remplacer", "Replace", "Заменить") : tr("Restaurer", "Restore", "Восстановить"),
      destructive: Boolean(current),
    });
    if (!ok) return;
    setBusyFile(`${file}:replace`);
    try {
      const project = await loadSnapshot(entry, file);
      if (!project) return;
      if (current) await keepCopyOnDisk(current);
      await saveProject({ ...project, id: entry.id, updatedAt: new Date().toISOString() });
      forgetSetAside(entry.id);
      toast(current ? tr("Version restaurée", "Version restored", "Версия восстановлена") : tr("Roman restauré", "Novel restored", "Роман восстановлен"), { tone: "success" });
      setOpen(null);
      await refresh();
    } catch {
      toast(tr("La version actuelle n'a pas pu être mise à l'abri : rien n'a été remplacé.", "The current version could not be kept safe: nothing was replaced.", "Не удалось сохранить текущую версию: ничего не заменено."), { tone: "error" });
    } finally {
      setBusyFile("");
    }
  }

  const lastSaved = status.lastSavedAt
    || listing?.projects.flatMap((entry) => entry.snapshots.map((snapshot) => snapshot.savedAt)).sort().pop();

  return (
    <SettingsSection
      id="backup"
      icon={<HardDrive size={17} />}
      title={tr("Sauvegardes", "Backups", "Резервные копии")}
      description={IS_WEB
        ? tr("Vos romans sont gardés dans ce navigateur. Choisissez un dossier pour qu'ils y soient aussi copiés automatiquement, avec une version par jour pendant 30 jours.", "Your novels are kept in this browser. Choose a folder so they are also copied there automatically, with one version per day for 30 days.", "Романы хранятся в этом браузере. Выберите папку, чтобы они также автоматически копировались туда, по версии в день за 30 дней.")
        : tr("Chaque roman est copié automatiquement sur votre disque, avec une version par jour pendant 30 jours.", "Every novel is copied automatically to your disk, with one version per day for 30 days.", "Каждый роман автоматически копируется на диск, по версии в день за 30 дней.")}
    >
      {listError && (
        <Banner tone="warning" actions={<button type="button" className="btn btn-sm btn-secondary" onClick={() => void refresh()}>{tr("Réessayer", "Retry", "Повторить")}</button>}>
          {tr("Le dossier des sauvegardes n'a pas pu être lu.", "The backup folder could not be read.", "Не удалось прочитать папку резервных копий.")}
        </Banner>
      )}
      <SettingsGroup>
        {IS_WEB ? <WebBackupFolder onChanged={() => void refresh()} /> : <SettingsRow
          label={tr("Dossier", "Folder", "Папка")}
          description={listing ? <span className={styles.mono}>{listing.directory}</span> : !listError ? <span className={`skeleton ${styles.skeletonPath}`} /> : undefined}
        >
          {listing && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => void copyPath()}>
              <Copy size={14} aria-hidden="true" />{tr("Copier le chemin", "Copy path", "Скопировать путь")}
            </button>
          )}
        </SettingsRow>}
        <SettingsRow
          label={tr("Dernière copie", "Last copy", "Последняя копия")}
          description={status.state === "error"
            ? tr("La dernière copie a échoué. Vos romans restent enregistrés dans le navigateur.", "The last copy failed. Your novels are still saved in the browser.", "Последнее копирование не удалось. Романы сохранены в браузере.")
            : lastSaved ? formatRelativeTime(lastSaved, locale) : tr("Aucune copie pour l'instant.", "No copy yet.", "Копий пока нет.")}
        >
          {status.state === "pending" && <span className="caption row"><Spinner size={13} />{tr("Copie en attente…", "Copy pending…", "Копирование…")}</span>}
        </SettingsRow>
        <SettingsRow
          label={tr("Conservation par le navigateur", "Browser storage", "Хранение в браузере")}
          description={persistence === "persisted"
            ? tr("Protégée : le navigateur ne supprimera pas vos romans pour libérer de la place.", "Protected: the browser will not delete your novels to free space.", "Защищено: браузер не удалит романы ради места.")
            : persistence === "not-persisted"
              ? tr("Non protégée : en manque de place, le navigateur pourrait effacer vos romans. Les sauvegardes sur disque permettent alors de les restaurer.", "Not protected: when short on space, the browser could erase your novels. Disk backups can then restore them.", "Не защищено: при нехватке места браузер может стереть романы. Их можно восстановить с диска.")
              : persistence === "unsupported" ? tr("Ce navigateur ne permet pas de la vérifier.", "This browser cannot report it.", "Браузер не сообщает об этом.") : undefined}
        >
          {persistence === "not-persisted" && <button type="button" className="btn btn-sm btn-secondary" onClick={() => void requestPersistence()}>{tr("Protéger", "Protect", "Защитить")}</button>}
          {persistence === "persisted" && <span className="badge badge-success">{tr("Protégée", "Protected", "Защищено")}</span>}
        </SettingsRow>
      </SettingsGroup>

      <h3 className={`eyebrow ${styles.groupTitle}`}>{tr("Romans sauvegardés", "Backed-up novels", "Сохранённые романы")}</h3>
      <SettingsGroup label={tr("Romans sauvegardés", "Backed-up novels", "Сохранённые романы")}>
        {listing && !listing.projects.length && (
          <SettingsBlock><p className="caption">{tr("Aucun roman sauvegardé pour l'instant. La première copie est faite quelques secondes après chaque modification.", "No novel backed up yet. The first copy is made a few seconds after each change.", "Пока нет копий. Первая копия создаётся через несколько секунд после изменения.")}</p></SettingsBlock>
        )}
        {listing?.projects.map((entry) => {
          const current = local.get(entry.id);
          const newerOnDisk = current && entry.updatedAt > current.updatedAt;
          return (
            <SettingsBlock key={entry.id}>
              <div className={styles.novel}>
                <div className={styles.novelMain}>
                  <span className={styles.novelTitle}>{entry.title || tr("Sans titre", "Untitled", "Без названия")}</span>
                  <span className={styles.novelMeta}>
                    <span>{formatNumber(entry.wordCount, locale)} {tr("mots", "words", "слов")}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tr(`${entry.snapshots.length} version${entry.snapshots.length > 1 ? "s" : ""}`, `${entry.snapshots.length} version${entry.snapshots.length > 1 ? "s" : ""}`, `версий: ${entry.snapshots.length}`)}</span>
                    {!current && <span className="badge badge-warning">{tr("Absent de ce navigateur", "Not in this browser", "Нет в браузере")}</span>}
                    {newerOnDisk && <span className="badge badge-accent">{tr("Plus récent que la version ouverte", "Newer than the open version", "Новее открытой версии")}</span>}
                  </span>
                </div>
                <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpen(entry)}>
                  <History size={14} aria-hidden="true" />{tr("Versions", "Versions", "Версии")}
                </button>
              </div>
            </SettingsBlock>
          );
        })}
        <div className={styles.row}>
          <div className={styles.rowText}>
            <span className={styles.rowLabel}>{tr("Fichier de sauvegarde", "Backup file", "Файл резервной копии")}</span>
            <span className={styles.rowDescription}>{tr("Pour garder vos romans ailleurs (clé USB, autre ordinateur).", "To keep your novels elsewhere (USB drive, another computer).", "Чтобы хранить романы в другом месте (флешка, другой компьютер).")}</span>
          </div>
          <div className={styles.rowControl}>
            <Link href="/import" className="btn btn-sm btn-ghost"><FileUp size={14} aria-hidden="true" />{tr("Restaurer depuis un fichier", "Restore from a file", "Восстановить из файла")}</Link>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => void exportAll()}><Download size={14} aria-hidden="true" />{tr("Tout exporter (.json)", "Export all (.json)", "Экспортировать всё (.json)")}</button>
          </div>
        </div>
      </SettingsGroup>

      <Dialog
        open={Boolean(open)}
        onClose={() => setOpen(null)}
        size="md"
        title={open?.title || tr("Sans titre", "Untitled", "Без названия")}
        description={tr("Choisissez une version. « Restaurer une copie » ajoute un nouveau roman sans rien toucher ; « Remplacer » met cette version à la place de l'actuelle.", "Choose a version. “Restore a copy” adds a new novel and changes nothing else; “Replace” puts this version in place of the current one.", "Выберите версию. «Восстановить копию» добавляет новый роман; «Заменить» ставит эту версию вместо текущей.")}
        locked={Boolean(busyFile)}
      >
        {open && (
          <div className={styles.snapshots}>
            {open.snapshots.map((snapshot) => (
              <div key={snapshot.file} className={styles.snapshot}>
                <div className={styles.snapshotText}>
                  <strong>{snapshotLabel(snapshot.file)}</strong>
                  <span>{tr("Enregistrée", "Saved", "Сохранено")} {formatRelativeTime(snapshot.savedAt, locale)}</span>
                </div>
                <div className="row">
                  <button type="button" className="btn btn-sm btn-ghost" disabled={Boolean(busyFile)} onClick={() => void restoreInPlace(open, snapshot.file)}>
                    {busyFile === `${snapshot.file}:replace` && <Spinner size={13} />}
                    {local.has(open.id) ? tr("Remplacer…", "Replace…", "Заменить…") : tr("Restaurer", "Restore", "Восстановить")}
                  </button>
                  <button type="button" className="btn btn-sm btn-secondary" disabled={Boolean(busyFile)} onClick={() => void restoreAsCopy(open, snapshot.file)}>
                    {busyFile === `${snapshot.file}:copy` && <Spinner size={13} />}
                    {tr("Restaurer une copie", "Restore a copy", "Восстановить копию")}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Dialog>
    </SettingsSection>
  );
}
