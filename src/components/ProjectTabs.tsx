"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { useLocale } from "@/components/Providers";

const primaryTabs = [
  { suffix: "/atelier", fr: "Vue d'ensemble", en: "Overview", ru: "Обзор" },
  { suffix: "", fr: "Écriture", en: "Writing", ru: "Текст" },
  { suffix: "/planning", fr: "Plan", en: "Outline", ru: "План" },
  { suffix: "/characters", fr: "Personnages", en: "Characters", ru: "Персонажи" },
  { suffix: "/world", fr: "Univers", en: "World", ru: "Мир" },
];

const moreTabs = [
  { suffix: "/brief", fr: "Brief du roman", en: "Novel brief", ru: "Описание романа" },
  { suffix: "/generate", fr: "Génération", en: "Generation", ru: "Генерация" },
  { suffix: "/revision", fr: "Révision", en: "Revision", ru: "Редактура" },
  { suffix: "/editorial", fr: "Analyse", en: "Analysis", ru: "Анализ" },
  { suffix: "/publish", fr: "Publication", en: "Publishing", ru: "Публикация" },
];

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { locale } = useLocale();
  const activeMoreTab = moreTabs.find((tab) => pathname === `/projects/${projectId}${tab.suffix}`);
  const label = (tab: { fr: string; en: string; ru: string }) => tab[locale];

  return (
    <nav className="project-tabs" aria-label={locale === "fr" ? "Navigation du projet" : locale === "ru" ? "Навигация проекта" : "Project navigation"}>
      <div className="project-tabs-primary">
        {primaryTabs.map((tab) => {
          const href = `/projects/${projectId}${tab.suffix}`;
          const active = pathname === href;
          return (
            <Link key={tab.suffix} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
              {label(tab)}
            </Link>
          );
        })}
      </div>
      <details className={`project-tabs-more ${activeMoreTab ? "active" : ""}`}>
        <summary aria-label={activeMoreTab ? label(activeMoreTab) : locale === "fr" ? "Plus de rubriques" : locale === "ru" ? "Другие разделы" : "More sections"}>
          <span>{activeMoreTab ? label(activeMoreTab) : locale === "fr" ? "Plus" : locale === "ru" ? "Ещё" : "More"}</span>
          <ChevronDown size={14} />
        </summary>
        <div className="project-tabs-more-menu">
          {moreTabs.map((tab) => {
            const href = `/projects/${projectId}${tab.suffix}`;
            const active = pathname === href;
            return (
              <Link key={tab.suffix} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
                {label(tab)}
              </Link>
            );
          })}
        </div>
      </details>
    </nav>
  );
}
