"use client";

import { apiFetch } from "@/lib/api";
import Link from "@/components/AppLink";
import { useCallback, useEffect, useMemo, useState } from "react";
import { HardDriveDownload, Plus, RefreshCw, Search, Sparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, EmptyState, PageHeader, Segmented, useConfirm, useToast } from "@/components/ui";
import { BackupFooter } from "@/components/library/BackupFooter";
import { BookCard } from "@/components/library/BookCard";
import { LibraryWelcome } from "@/components/library/LibraryWelcome";
import { RestoreDialog } from "@/components/library/RestoreDialog";
import { exportProjects, fileSafeName, forgetSetAside, missingBackups, setAsideBackups } from "@/components/library/library-data";
import styles from "@/components/library/library.module.css";
import { backupProjectNow, listDiskBackups, type BackupListing } from "@/lib/backup-client";
import { backgroundUpdateCheck, type LiveUpdateStatus } from "@/lib/client-updater";
import { copyOfProject } from "@/lib/import-project";
import { deleteProject, getProjects, saveProject } from "@/lib/storage";
import { formatNumber, totalWordCount } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import packageJson from "../../../package.json";

type Sort = "recent" | "title";

const SORT_KEY = "atelier-roman-library-sort";
const AI_HINT_KEY = "atelier-roman-ai-hint-dismissed";
const UPDATE_HINT_KEY = "atelier-roman-update-hint-dismissed";

function readStorage(key: string): string {
  try { return window.localStorage.getItem(key) || ""; } catch { return ""; }
}

function writeStorage(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* ignore */ }
}

export default function LibraryPage() {
  const { tr, locale } = useLocale();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [projects, setProjects] = useState<BookProject[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [backups, setBackups] = useState<BackupListing | null>(null);
  const [backupsUnavailable, setBackupsUnavailable] = useState(false);
  const [restorable, setRestorable] = useState<BackupListing["projects"]>([]);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [aiMissing, setAiMissing] = useState(false);
  const [update, setUpdate] = useState<LiveUpdateStatus | null>(null);

  const refresh = useCallback(async () => {
    let local: BookProject[] = [];
    try {
      local = await getProjects();
      setProjects(local);
      setLoadError(false);
    } catch {
      setLoadError(true);
      setProjects([]);
      return;
    }
    try {
      const listing = await listDiskBackups();
      setBackups(listing);
      setBackupsUnavailable(false);
      setRestorable(missingBackups(listing.projects, new Set(local.map((project) => project.id))));
    } catch {
      setBackupsUnavailable(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    if (readStorage(SORT_KEY) === "title") setSort("title");

    if (!readStorage(AI_HINT_KEY)) {
      apiFetch("/api/settings/ai", { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { gemini?: { configured?: boolean }; groq?: { configured?: boolean }; mock?: boolean } | null) => {
          if (data && !data.mock && !data.gemini?.configured && !data.groq?.configured) setAiMissing(true);
        })
        .catch(() => undefined);
    }

    void backgroundUpdateCheck(packageJson.version).then((status) => {
      if (status?.updateAvailable && status.latestVersion && readStorage(UPDATE_HINT_KEY) !== status.latestVersion) setUpdate(status);
    });
  }, [refresh]);

  const changeSort = (value: Sort) => {
    setSort(value);
    writeStorage(SORT_KEY, value);
  };

  const visible = useMemo(() => {
    const list = [...(projects || [])];
    const needle = query.trim().toLocaleLowerCase(locale);
    const filtered = needle
      ? list.filter((project) => `${project.title} ${project.subtitle} ${project.genre} ${project.publication?.author || ""}`.toLocaleLowerCase(locale).includes(needle))
      : list;
    if (sort === "title") filtered.sort((a, b) => (a.title || "").localeCompare(b.title || "", locale, { sensitivity: "base" }));
    else filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return filtered;
  }, [projects, query, sort, locale]);

  async function duplicate(project: BookProject) {
    const copy = copyOfProject(project, tr(`${project.title || "Sans titre"} (copie)`, `${project.title || "Untitled"} (copy)`, `${project.title || "Без названия"} (копия)`));
    try {
      await saveProject(copy);
      toast(tr("Roman dupliqué", "Novel duplicated", "Роман скопирован"), { tone: "success", description: copy.title });
      await refresh();
    } catch {
      toast(tr("Le roman n'a pas pu être dupliqué.", "The novel could not be duplicated.", "Не удалось скопировать роман."), { tone: "error" });
    }
  }

  function exportOne(project: BookProject) {
    exportProjects([project], `${fileSafeName(project.title)}.atelier.json`);
    toast(tr("Copie exportée", "Copy exported", "Копия экспортирована"), { tone: "success", description: tr("Le fichier se trouve dans vos téléchargements.", "The file is in your downloads.", "Файл в папке загрузок.") });
  }

  async function remove(project: BookProject) {
    // Make sure the copy on disk is the latest version before the novel leaves the browser.
    const status = await backupProjectNow(project).catch(() => null);
    const backedUp = status?.state !== "error" && status !== null;
    const title = project.title || tr("Sans titre", "Untitled", "Без названия");
    const ok = await confirm({
      title: tr(`Supprimer « ${title} » ?`, `Delete “${title}”?`, `Удалить «${title}»?`),
      description: backedUp
        ? tr(
          "Le roman sera retiré de cette bibliothèque. Une copie reste dans les sauvegardes sur disque : vous pourrez le restaurer depuis Réglages › Sauvegardes.",
          "The novel will be removed from this library. A copy remains in the disk backups: you can restore it from Settings › Backups.",
          "Роман будет удалён из библиотеки. Копия останется в резервных копиях на диске: её можно восстановить в Настройки › Резервные копии.",
        )
        : tr(
          "Attention : la copie de sécurité sur disque n'a pas pu être mise à jour. Exportez d'abord une copie si vous souhaitez la garder.",
          "Warning: the safety copy on disk could not be updated. Export a copy first if you want to keep it.",
          "Внимание: копия на диске не обновлена. Сначала экспортируйте копию, если хотите её сохранить.",
        ),
      confirmLabel: tr("Supprimer", "Delete", "Удалить"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteProject(project.id);
      setAsideBackups([{ id: project.id, updatedAt: project.updatedAt }]);
      await refresh();
      toast(tr("Roman supprimé", "Novel deleted", "Роман удалён"), {
        description: title,
        action: {
          label: tr("Annuler", "Undo", "Отменить"),
          onClick: () => {
            forgetSetAside(project.id);
            void saveProject(project).then(refresh);
          },
        },
      });
    } catch {
      toast(tr("Le roman n'a pas pu être supprimé.", "The novel could not be deleted.", "Не удалось удалить роман."), { tone: "error" });
    }
  }

  function ignoreRestorable() {
    setAsideBackups(restorable);
    setRestorable([]);
  }

  const totalWords = useMemo(() => (projects || []).reduce((sum, project) => sum + totalWordCount(project), 0), [projects]);
  const lastBackup = useMemo(
    () => backups?.projects.flatMap((entry) => entry.snapshots.map((snapshot) => snapshot.savedAt)).sort().pop(),
    [backups],
  );
  const count = projects?.length || 0;
  const allMissing = useMemo(
    () => (backups && projects ? missingBackups(backups.projects, new Set(projects.map((project) => project.id)), true) : []),
    [backups, projects],
  );
  const restoreEntries = count === 0 ? allMissing : restorable;

  const banners = (
    <div className={styles.banners}>
      {loadError && (
        <Banner tone="error" title={tr("Les romans de ce navigateur n'ont pas pu être lus.", "This browser's novels could not be read.", "Не удалось прочитать романы этого браузера.")}>
          {tr("Fermez les autres onglets d'Atelier Roman puis rechargez la page. Vos sauvegardes sur disque ne sont pas touchées.", "Close other Atelier Roman tabs, then reload the page. Your disk backups are untouched.", "Закройте другие вкладки Atelier Roman и перезагрузите страницу. Копии на диске не затронуты.")}
        </Banner>
      )}
      {count > 0 && restorable.length > 0 && (
        <Banner
          tone="info"
          icon={<HardDriveDownload size={16} />}
          title={restorable.length > 1
            ? tr(`${restorable.length} romans retrouvés dans les sauvegardes`, `${restorable.length} novels found in the backups`, `В резервных копиях найдено романов: ${restorable.length}`)
            : tr("1 roman retrouvé dans les sauvegardes", "1 novel found in the backups", "В резервных копиях найден 1 роман")}
          actions={(
            <>
              <button type="button" className="btn btn-sm btn-ghost" onClick={ignoreRestorable}>{tr("Ignorer", "Ignore", "Пропустить")}</button>
              <button type="button" className="btn btn-sm btn-secondary" onClick={() => setRestoreOpen(true)}>{tr("Restaurer…", "Restore…", "Восстановить…")}</button>
            </>
          )}
        >
          {tr("Ils sont sur votre disque mais plus dans ce navigateur.", "They are on your disk but no longer in this browser.", "Они есть на диске, но не в этом браузере.")}
        </Banner>
      )}
      {aiMissing && (
        <Banner
          tone="ai"
          icon={<Sparkles size={16} />}
          title={tr("Activez l'assistant", "Turn on the assistant", "Включите ассистента")}
          actions={(
            <>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { writeStorage(AI_HINT_KEY, "1"); setAiMissing(false); }}>{tr("Plus tard", "Later", "Позже")}</button>
              <Link href="/settings#ai" className="btn btn-sm btn-ai">{tr("Ajouter une clé", "Add a key", "Добавить ключ")}</Link>
            </>
          )}
        >
          {tr("Une clé gratuite Gemini ou Groq suffit pour écrire et réviser avec l'IA.", "A free Gemini or Groq key is all it takes to write and revise with AI.", "Бесплатного ключа Gemini или Groq достаточно, чтобы писать и редактировать с ИИ.")}
        </Banner>
      )}
      {update && (
        <Banner
          tone="info"
          icon={<RefreshCw size={16} />}
          title={tr(`La version ${update.latestVersion} est disponible`, `Version ${update.latestVersion} is available`, `Доступна версия ${update.latestVersion}`)}
          actions={(
            <>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => { writeStorage(UPDATE_HINT_KEY, update.latestVersion || ""); setUpdate(null); }}>{tr("Plus tard", "Later", "Позже")}</button>
              <Link href="/settings#update" className="btn btn-sm btn-secondary">{tr("Voir la mise à jour", "View update", "Подробнее")}</Link>
            </>
          )}
        />
      )}
    </div>
  );

  return (
    <div className="page page-wide">
      <PageHeader
        title={tr("Bibliothèque", "Library", "Библиотека")}
        subtitle={count > 0
          ? tr(
            `${count} roman${count > 1 ? "s" : ""} · ${formatNumber(totalWords, locale)} mots écrits`,
            `${count} novel${count > 1 ? "s" : ""} · ${formatNumber(totalWords, locale)} words written`,
            `Романов: ${count} · ${formatNumber(totalWords, locale)} слов`,
          )
          : undefined}
        actions={count > 0 ? (
          <Link href="/projects/new" className="btn btn-primary"><Plus size={16} aria-hidden="true" />{tr("Nouveau roman", "New novel", "Новый роман")}</Link>
        ) : undefined}
      />

      {banners}

      {projects === null ? (
        <div className={styles.shelf} aria-busy="true" aria-label={tr("Chargement", "Loading", "Загрузка")}>
          {[0, 1, 2, 3].map((index) => <div key={index} className={`skeleton ${styles.skeletonCover}`} />)}
        </div>
      ) : count === 0 && !loadError ? (
        <LibraryWelcome restorable={allMissing.length} onRestore={() => setRestoreOpen(true)} />
      ) : (
        <>
          {count > 1 && (
            <div className={styles.toolbar}>
              {count > 6 ? (
                <label className={`search ${styles.search}`}>
                  <Search size={15} aria-hidden="true" />
                  <input
                    className="input"
                    type="search"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={tr("Rechercher un roman", "Search novels", "Поиск романа")}
                    aria-label={tr("Rechercher un roman", "Search novels", "Поиск романа")}
                  />
                </label>
              ) : <span />}
              <Segmented<Sort>
                label={tr("Trier", "Sort", "Сортировка")}
                size="sm"
                value={sort}
                onChange={changeSort}
                options={[
                  { value: "recent", label: tr("Récents", "Recent", "Недавние") },
                  { value: "title", label: tr("Titre", "Title", "Название") },
                ]}
              />
            </div>
          )}
          {visible.length ? (
            <div className={styles.shelf}>
              {visible.map((project) => (
                <BookCard key={project.id} project={project} onDuplicate={(item) => void duplicate(item)} onExport={exportOne} onDelete={(item) => void remove(item)} />
              ))}
            </div>
          ) : (
            <EmptyState
              compact
              icon={<Search size={22} />}
              title={tr("Aucun roman ne correspond", "No matching novel", "Ничего не найдено")}
              description={tr(`Aucun titre, genre ou auteur ne contient « ${query} ».`, `No title, genre or author contains “${query}”.`, `Ни одно название, жанр или автор не содержит «${query}».`)}
              actions={<button type="button" className="btn btn-secondary" onClick={() => setQuery("")}>{tr("Effacer la recherche", "Clear search", "Сбросить поиск")}</button>}
            />
          )}
        </>
      )}

      {projects !== null && <BackupFooter directory={backups?.directory || ""} lastSavedAt={lastBackup} unavailable={backupsUnavailable} />}

      <RestoreDialog
        open={restoreOpen}
        entries={restoreEntries}
        directory={backups?.directory || ""}
        onClose={() => setRestoreOpen(false)}
        onRestored={(restored) => {
          toast(restored > 1 ? tr(`${restored} romans restaurés`, `${restored} novels restored`, `Восстановлено романов: ${restored}`) : tr("Roman restauré", "Novel restored", "Роман восстановлен"), { tone: "success" });
          void refresh();
        }}
      />
    </div>
  );
}
