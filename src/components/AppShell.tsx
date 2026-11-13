"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen, Library, PenLine, Languages } from "lucide-react";
import { useLocale } from "@/components/Providers";
import type { Locale } from "@/lib/types";

const nav = [
  { href: "/", key: "library" as const, icon: Library },
  { href: "/projects/new", key: "newBook" as const, icon: PenLine },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLocale();

  return (
    <div className="app-frame">
      <aside className="sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark"><BookOpen size={19} strokeWidth={1.8} /></span>
          <span><strong>{t("appName")}</strong><small>{t("writingStudio").toUpperCase()}</small></span>
        </Link>

        <div className="sidebar-label">{t("workspace")}</div>
        <nav className="main-nav">
          {nav.map(({ href, key, icon: Icon }) => {
            const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
            return (
              <Link key={href} href={href} className={`nav-link ${active ? "active" : ""}`}>
                <Icon size={17} strokeWidth={1.8} />
                <span>{t(key)}</span>
                {key === "newBook" && <span className="nav-plus">+</span>}
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="local-status"><span className="status-dot" />{t("localWorkspace")}</div>
          <p>{t("localNotice")}</p>
          <div className="sidebar-version">ATELIER ROMAN · 0.1.0</div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left"><span className="topbar-context">{t("tagline")}</span></div>
          <div className="topbar-actions">
            <Languages size={16} className="muted-icon" />
            <select
              className="language-select"
              aria-label={t("language")}
              value={locale}
              onChange={(event) => setLocale(event.target.value as Locale)}
            >
              <option value="fr">FR</option>
              <option value="en">EN</option>
              <option value="ru">RU</option>
            </select>
            <div className="avatar">A</div>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
