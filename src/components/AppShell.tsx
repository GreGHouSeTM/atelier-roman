"use client";

import Link from "@/components/AppLink";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  BookOpen, BookOpenCheck, ChevronLeft, CircleAlert, Check, FileUp, Globe2, LayoutDashboard, Library, ListTree,
  LoaderCircle, Menu as MenuIcon, PanelLeft, PenLine, Plus, ScrollText, Settings, SpellCheck, Users,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { logicalPath } from "@/lib/routes";
import { useOptionalProject } from "@/components/project/ProjectProvider";
import { ProgressBar } from "@/components/ui";
import { formatNumber } from "@/lib/text";
import packageJson from "../../package.json";

type ShellContextValue = {
  /** Hide the sidebar completely (focus mode of the editor). */
  immersive: boolean;
  setImmersive: (value: boolean) => void;
};

const ShellContext = createContext<ShellContextValue>({ immersive: false, setImmersive: () => undefined });

/** `const { immersive, setImmersive } = useShell()` — lets a page take the whole window. */
export function useShell(): ShellContextValue {
  return useContext(ShellContext);
}

const COLLAPSE_KEY = "atelier-roman-sidebar";

type NavItem = { href: string; label: string; icon: React.ReactNode; exact?: boolean; badge?: number };
type NavGroup = { label?: string; items: NavItem[] };

export function AppShell({ children }: { children: React.ReactNode }) {
  // The path as the screens name it (/projects/<id>/…), also in the web version (see src/lib/routes.ts).
  const pathname = logicalPath(usePathname(), typeof window === "undefined" ? "" : window.location.search);
  const { tr, locale } = useLocale();
  const projectContext = useOptionalProject();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [immersive, setImmersive] = useState(false);

  useEffect(() => {
    try { setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "collapsed"); } catch { /* ignore */ }
  }, []);

  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((current) => {
      const next = !current;
      try { window.localStorage.setItem(COLLAPSE_KEY, next ? "collapsed" : "expanded"); } catch { /* ignore */ }
      return next;
    });
  }, []);

  const shell = useMemo(() => ({ immersive, setImmersive }), [immersive]);

  const inProject = pathname.startsWith("/projects/") && !pathname.startsWith("/projects/new");
  const projectId = inProject ? projectContext?.project.id || pathname.split("/")[2] : "";
  const base = `/projects/${projectId}`;
  const project = projectContext?.project;
  const stats = projectContext?.stats;

  const groups: NavGroup[] = inProject
    ? [
        { items: [{ href: base, label: tr("Vue d'ensemble", "Overview", "Обзор"), icon: <LayoutDashboard size={17} />, exact: true }] },
        {
          label: tr("Préparer", "Prepare", "Подготовка"),
          items: [
            { href: `${base}/brief`, label: tr("Brief", "Brief", "Замысел"), icon: <ScrollText size={17} /> },
            { href: `${base}/characters`, label: tr("Personnages", "Characters", "Персонажи"), icon: <Users size={17} /> },
            { href: `${base}/world`, label: tr("Univers", "World", "Мир"), icon: <Globe2 size={17} /> },
          ],
        },
        {
          label: tr("Construire", "Build", "Структура"),
          items: [{ href: `${base}/plan`, label: tr("Plan", "Outline", "План"), icon: <ListTree size={17} /> }],
        },
        {
          label: tr("Écrire", "Write", "Текст"),
          items: [{ href: `${base}/write`, label: tr("Manuscrit", "Manuscript", "Рукопись"), icon: <PenLine size={17} /> }],
        },
        {
          label: tr("Réviser", "Revise", "Редактура"),
          items: [{ href: `${base}/review`, label: tr("Révision", "Revision", "Редактура"), icon: <SpellCheck size={17} />, badge: stats?.openAnnotations || undefined }],
        },
        {
          label: tr("Publier", "Publish", "Публикация"),
          items: [{ href: `${base}/publish`, label: tr("Livre", "Book", "Книга"), icon: <BookOpenCheck size={17} /> }],
        },
      ]
    : [
        {
          items: [
            { href: "/", label: tr("Bibliothèque", "Library", "Библиотека"), icon: <Library size={17} />, exact: true },
            { href: "/projects/new", label: tr("Nouveau roman", "New novel", "Новый роман"), icon: <Plus size={17} /> },
            { href: "/import", label: tr("Importer", "Import", "Импорт"), icon: <FileUp size={17} /> },
          ],
        },
      ];

  const isActive = (item: NavItem) => (item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`));
  const saveState = projectContext?.saveState;

  return (
    <ShellContext.Provider value={shell}>
      <div className={`shell${collapsed ? " shell-collapsed" : ""}${immersive ? " shell-immersive" : ""}${drawerOpen ? " shell-drawer-open" : ""}`}>
        <header className="shell-mobilebar">
          <button type="button" className="btn btn-icon btn-ghost" onClick={() => setDrawerOpen(true)} aria-label={tr("Ouvrir le menu", "Open menu", "Открыть меню")}><MenuIcon size={20} /></button>
          <span className="shell-mobilebar-title">{inProject ? project?.title || "Atelier Roman" : "Atelier Roman"}</span>
          <span className="shell-mobilebar-spacer" />
        </header>
        <div className="shell-scrim" onClick={() => setDrawerOpen(false)} aria-hidden="true" />

        <aside className="sidebar" aria-label={tr("Navigation", "Navigation", "Навигация")}>
          <div className="sidebar-top">
            <Link href="/" className="sidebar-brand" title="Atelier Roman">
              <span className="sidebar-brand-mark"><BookOpen size={17} strokeWidth={2} /></span>
              <span className="sidebar-brand-name">Atelier Roman</span>
            </Link>
            <button type="button" className="btn btn-icon btn-ghost sidebar-collapse" onClick={toggleCollapsed} aria-label={collapsed ? tr("Agrandir la barre latérale", "Expand sidebar", "Развернуть панель") : tr("Réduire la barre latérale", "Collapse sidebar", "Свернуть панель")} title={collapsed ? tr("Agrandir", "Expand", "Развернуть") : tr("Réduire", "Collapse", "Свернуть")}>
              <PanelLeft size={17} />
            </button>
          </div>

          {inProject && (
            <div className="sidebar-book">
              <Link href="/" className="sidebar-back"><ChevronLeft size={14} /><span>{tr("Bibliothèque", "Library", "Библиотека")}</span></Link>
              <div className="sidebar-book-title" title={project?.title}>{project?.title || tr("Sans titre", "Untitled", "Без названия")}</div>
              <div className={`sidebar-save sidebar-save-${saveState || "saved"}`} aria-live="polite">
                {saveState === "saving" ? <LoaderCircle size={12} className="spin" /> : saveState === "error" ? <CircleAlert size={12} /> : <Check size={12} />}
                <span>
                  {saveState === "saving" ? tr("Enregistrement…", "Saving…", "Сохранение…")
                    : saveState === "error" ? tr("Échec de l'enregistrement", "Save failed", "Ошибка сохранения")
                    : tr("Enregistré", "Saved", "Сохранено")}
                </span>
              </div>
            </div>
          )}

          <nav className="sidebar-nav">
            {groups.map((group, index) => (
              <div className="sidebar-group" key={index}>
                {group.label && <div className="sidebar-group-label">{group.label}</div>}
                {group.items.map((item) => {
                  const active = isActive(item);
                  return (
                    <Link key={item.href} href={item.href} className={`sidebar-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined} title={item.label}>
                      <span className="sidebar-link-icon">{item.icon}</span>
                      <span className="sidebar-link-label">{item.label}</span>
                      {item.badge ? <span className="sidebar-link-badge">{item.badge}</span> : null}
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="sidebar-bottom">
            {inProject && stats && (
              <div className="sidebar-progress" title={tr("Progression du manuscrit", "Manuscript progress", "Прогресс рукописи")}>
                <div className="sidebar-progress-row">
                  <strong>{formatNumber(stats.words, locale)}</strong>
                  <span>{stats.targetWords ? `/ ${formatNumber(stats.targetWords, locale)} ${tr("mots", "words", "слов")}` : tr("mots", "words", "слов")}</span>
                </div>
                {stats.targetWords > 0 && <ProgressBar value={stats.progress} size="sm" label={tr("Progression", "Progress", "Прогресс")} />}
              </div>
            )}
            <Link href="/settings" className={`sidebar-link${pathname.startsWith("/settings") ? " active" : ""}`} title={tr("Réglages", "Settings", "Настройки")}>
              <span className="sidebar-link-icon"><Settings size={17} /></span>
              <span className="sidebar-link-label">{tr("Réglages", "Settings", "Настройки")}</span>
            </Link>
            <div className="sidebar-version">v{packageJson.version}</div>
          </div>
        </aside>

        <main className="shell-main" id="main">{children}</main>
      </div>
    </ShellContext.Provider>
  );
}
