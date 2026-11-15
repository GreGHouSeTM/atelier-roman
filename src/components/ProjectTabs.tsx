"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLocale } from "@/components/Providers";

const tabs = [
  { suffix: "/brief", fr: "Brief du roman", en: "Novel brief", ru: "Описание романа" },
  { suffix: "/atelier", fr: "Atelier", en: "Workshop", ru: "Мастерская" },
  { suffix: "", fr: "Studio", en: "Studio", ru: "Студия" },
  { suffix: "/planning", fr: "Plan du roman", en: "Story plan", ru: "План романа" },
  { suffix: "/generate", fr: "Génération", en: "Generation", ru: "Генерация" },
  { suffix: "/revision", fr: "Révision", en: "Revision", ru: "Редактура" },
  { suffix: "/characters", fr: "Personnages", en: "Characters", ru: "Персонажи" },
  { suffix: "/world", fr: "Univers", en: "Worldbuilding", ru: "Мир" },
  { suffix: "/editorial", fr: "Analyse", en: "Analysis", ru: "Анализ" },
  { suffix: "/publish", fr: "Publication", en: "Publishing", ru: "Публикация" },
];

export function ProjectTabs({ projectId }: { projectId: string }) {
  const pathname = usePathname();
  const { locale } = useLocale();
  return (
    <nav className="project-tabs" aria-label="Project sections">
      {tabs.map((tab) => {
        const href = `/projects/${projectId}${tab.suffix}`;
        const active = pathname === href;
        return <Link key={tab.suffix} href={href} className={active ? "active" : ""}>{tab[locale]}</Link>;
      })}
    </nav>
  );
}
