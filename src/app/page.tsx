"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, BookOpen, Clock3, Download, Plus, Search, Trash2, Upload } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { UpdateManager } from "@/components/UpdateManager";
import { deleteProject, getProjects, saveProject } from "@/lib/storage";
import type { BookProject } from "@/lib/types";

export default function LibraryPage() {
  const { t, locale } = useLocale();
  const [projects, setProjects] = useState<BookProject[]>([]);
  const [query, setQuery] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");

  useEffect(() => {
    getProjects().then(setProjects).catch(() => setProjects([])).finally(() => setLoaded(true));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return projects;
    return projects.filter((p) => `${p.title} ${p.genre} ${p.pitch}`.toLocaleLowerCase().includes(q));
  }, [projects, query]);

  const number = new Intl.NumberFormat(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US");
  const dateLocale = locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US";

  async function removeProject(project: BookProject) {
    const title = project.title?.trim() || (locale === "fr" ? "ce roman" : locale === "ru" ? "этот роман" : "this novel");
    const prompt = locale === "fr"
      ? `Supprimer définitivement « ${title} » de cette bibliothèque ? Cette action ne peut pas être annulée.`
      : locale === "ru"
        ? `Безвозвратно удалить « ${title} » из библиотеки? Это действие нельзя отменить.`
        : `Permanently delete “${title}” from this library? This cannot be undone.`;
    if (!window.confirm(prompt)) return;
    try {
      await deleteProject(project.id);
      setProjects((current) => current.filter((item) => item.id !== project.id));
      setBackupMessage(locale === "fr" ? "Roman supprimé." : locale === "ru" ? "Роман удалён." : "Novel deleted.");
    } catch {
      setBackupMessage(locale === "fr" ? "Impossible de supprimer ce roman." : locale === "ru" ? "Не удалось удалить роман." : "Could not delete this novel.");
    }
  }

  async function exportBackup() {
    const all = await getProjects();
    const payload = { app: "atelier-roman", schemaVersion: 1, exportedAt: new Date().toISOString(), projects: all };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `atelier-roman-backup-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    setBackupMessage(t("backupDone"));
  }

  async function importBackup(file?: File) {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text()) as { app?: string; schemaVersion?: number; projects?: BookProject[] };
      if (payload.app !== "atelier-roman" || payload.schemaVersion !== 1 || !Array.isArray(payload.projects)) throw new Error("invalid");
      const valid = payload.projects.every((project) => project && typeof project.id === "string" && typeof project.title === "string" && typeof project.manuscript === "string");
      if (!valid) throw new Error("invalid");
      if (!window.confirm(t("confirmRestore"))) return;
      for (const project of payload.projects) await saveProject(project);
      setProjects(await getProjects());
      setBackupMessage(t("importDone"));
    } catch {
      setBackupMessage(t("backupInvalid"));
    }
  }

  return (
    <div className="page-shell">
      <section className="welcome-panel">
        <div className="welcome-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> {t("privateWritingSpace")}</div>
          <h1>{t("welcome")}</h1>
          <p>{t("welcomeBody")}</p>
          <Link href="/projects/new" className="button button-primary hero-button">
            <Plus size={17} /> {t("newBook")} <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
          <div className="art-glow" />
          <div className="art-book">
            <div className="art-book-spine" />
            <div className="art-book-label">{t("storyWaiting")}</div>
            <div className="art-book-mark">✳</div>
          </div>
          <div className="art-spark spark-one">✧</div>
          <div className="art-spark spark-two">✦</div>
        </div>
      </section>

      <div className="section-heading projects-heading">
        <div>
          <div className="eyebrow">{t("yourWorkspace")}</div>
          <h2>{t("projects")}</h2>
        </div>
        <div className="project-tools">
          <label className="search-box">
            <Search size={16} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("search")} />
          </label>
          <Link href="/import" className="button button-ghost backup-button"><Upload size={14} /> {locale === "fr" ? "Importer un contenu IA" : locale === "ru" ? "Импорт контента ИИ" : "Import AI content"}</Link>
          <button type="button" className="button button-ghost backup-button" onClick={exportBackup}><Download size={14} /> {t("exportBackup")}</button>
          <label className="button button-ghost backup-button">
            <Upload size={14} /> {t("importBackup")}
            <input type="file" accept="application/json,.json" hidden onChange={(e) => { void importBackup(e.target.files?.[0]); e.currentTarget.value = ""; }} />
          </label>
        </div>
      </div>
      {backupMessage && <div className="backup-message">{backupMessage}</div>}
      <UpdateManager />

      {!loaded ? (
        <div className="empty-state"><div className="loading-pulse" /><span>{t("saving")}</span></div>
      ) : filtered.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon"><BookOpen size={27} /></div>
          <h3>{projects.length ? t("noProjects") : t("noProjects")}</h3>
          <p>{projects.length ? t("noSearchResults") : t("noProjectsBody")}</p>
        </div>
      ) : (
        <div className="project-grid">
          {filtered.map((project) => (
            <div key={project.id} className="project-card-wrap">
            <Link href={`/projects/${project.id}`} className="project-card">
              <div className="project-cover">
                <div className="cover-grain" />
                <span className="cover-kicker">{t("novelByYou")}</span>
                <div className="cover-title">{project.title || "Untitled"}</div>
                {project.subtitle && <div className="cover-subtitle">{project.subtitle}</div>}
                <span className="cover-symbol">✳</span>
              </div>
              <div className="project-card-body">
                <div className="project-card-title-row"><h3>{project.title || "Untitled"}</h3><ArrowUpRight size={16} /></div>
                <p className="project-pitch">{project.pitch || project.synopsis || "—"}</p>
                <div className="project-meta">
                  <span>{project.genre || t("statusIdea")}</span>
                  <span>{number.format(project.wordCount || 0)} {t("words")}</span>
                </div>
                <div className="project-updated"><Clock3 size={12} /> {t("updated")} {new Date(project.updatedAt).toLocaleDateString(dateLocale)}</div>
              </div>
            </Link>
            <button
              type="button"
              className="project-delete-button"
              title={locale === "fr" ? "Supprimer ce roman" : locale === "ru" ? "Удалить роман" : "Delete this novel"}
              aria-label={locale === "fr" ? "Supprimer ce roman" : locale === "ru" ? "Удалить роман" : "Delete this novel"}
              onClick={() => void removeProject(project)}
            >
              <Trash2 size={16} />
            </button>
            </div>
          ))}
        </div>
      )}

      <footer className="dashboard-footer">
        <span>ATELIER ROMAN</span><span>{t("localTag")}</span><span>{t("libraryCode")}</span>
      </footer>
    </div>
  );
}
