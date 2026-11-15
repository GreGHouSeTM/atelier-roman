"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { BookOpen, CheckCircle2, CircleAlert, Library, Languages, LoaderCircle, RefreshCw, Settings } from "lucide-react";
import { useLocale } from "@/components/Providers";
import type { Locale } from "@/lib/types";
import { QuickUpdateButton } from "@/components/QuickUpdateButton";
import packageJson from "../../package.json";


type ProviderStatus = "valid" | "missing" | "invalid" | "limited" | "unavailable" | "configuration" | "error";
type ProviderHealth = {
  provider: "Gemini" | "Groq";
  status: ProviderStatus;
  latencyMs?: number;
  model?: string;
  detail?: string;
  keyConfigured: boolean;
};

const nav = [
  { href: "/", key: "library" as const, icon: Library },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, setLocale, t } = useLocale();
  const [apiPanelOpen, setApiPanelOpen] = useState(false);
  const [apiTesting, setApiTesting] = useState(false);
  const [apiProviders, setApiProviders] = useState<ProviderHealth[] | null>(null);
  const [apiTestError, setApiTestError] = useState("");

  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  async function testApiConnections() {
    setApiProviders(null);
    setApiTesting(true);
    setApiTestError("");
    try {
      const response = await fetch("/api/ai/status", { method: "POST", cache: "no-store" });
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.providers)) throw new Error(data.error || "AI_HEALTH_CHECK_FAILED");
      setApiProviders(data.providers as ProviderHealth[]);
    } catch {
      setApiTestError(tr("Impossible de joindre le serveur local.", "Could not reach the local server.", "Не удалось связаться с локальным сервером."));
    } finally {
      setApiTesting(false);
    }
  }

  function providerStatusLabel(status: ProviderStatus) {
    const labels: Record<ProviderStatus, [string, string, string]> = {
      valid: ["Clé valide · service accessible", "Key valid · service reachable", "Ключ действителен · сервис доступен"],
      missing: ["Clé non configurée", "Key not configured", "Ключ не настроен"],
      invalid: ["Clé refusée ou accès interdit", "Key rejected or access forbidden", "Ключ отклонён или доступ запрещён"],
      limited: ["Quota ou limite atteint", "Quota or rate limit reached", "Достигнута квота или лимит"],
      unavailable: ["Service indisponible ou délai dépassé", "Service unavailable or timed out", "Сервис недоступен или превышено время ожидания"],
      configuration: ["Modèle ou configuration à vérifier", "Check model or configuration", "Проверьте модель или настройки"],
      error: ["Échec du test", "Test failed", "Ошибка проверки"],
    };
    return labels[status][locale === "fr" ? 0 : locale === "ru" ? 2 : 1];
  }

  const validProviders = apiProviders?.filter((provider) => provider.status === "valid").length ?? 0;
  const configuredProviders = apiProviders?.filter((provider) => provider.status !== "missing").length ?? 0;
  const apiOverall = !apiProviders
    ? "untested"
    : validProviders === 0
      ? "error"
      : validProviders === configuredProviders
        ? "valid"
        : "partial";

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
              <Link key={href} href={href} className={`nav-link ${active ? "active" : ""}`} title={t(key)} aria-label={t(key)} aria-current={active ? "page" : undefined}>
                <Icon size={17} strokeWidth={1.8} />
                <span>{t(key)}</span>
              </Link>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="local-status"><span className="status-dot" />{t("localWorkspace")}</div>
          <p>{t("localNotice")}</p>
          <QuickUpdateButton />
          <div className="sidebar-version">ATELIER ROMAN · {packageJson.version}</div>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left"><span className="topbar-context">{t("tagline")}</span></div>
          <div className="topbar-actions">
            <div className="topbar-utility-group">
            <div className="api-health-wrap">
              <button
                type="button"
                className={`api-health-trigger ${apiPanelOpen ? "open" : ""}`}
                onClick={() => setApiPanelOpen((open) => !open)}
                aria-expanded={apiPanelOpen}
                aria-label={tr("État des connexions IA", "AI connection status", "Состояние подключений ИИ")}
              >
                <span className={`api-health-dot dot-${apiOverall}`} />
                <span>{tr("API IA", "AI APIs", "API ИИ")}</span>
                {apiProviders && <small>{validProviders}/{configuredProviders || 0}</small>}
              </button>
              {apiPanelOpen && (
                <div className="api-health-panel" role="dialog" aria-label={tr("État des API", "API status", "Статус API")}>
                  <div className="api-health-panel-heading">
                    <div><strong>{tr("Connexions IA", "AI connections", "Подключения ИИ")}</strong><p>{tr("Vérification réelle des clés et des services.", "Live check of keys and services.", "Проверка ключей и доступности сервисов.")}</p></div>
                    <button type="button" className="api-health-close" onClick={() => setApiPanelOpen(false)} aria-label={tr("Fermer", "Close", "Закрыть")}>×</button>
                  </div>
                  {(["Gemini", "Groq"] as const).map((providerName) => {
                    const result = apiProviders?.find((provider) => provider.provider === providerName);
                    const status = apiTesting && !result ? "testing" : result?.status || "untested";
                    const dot = status === "testing" ? "testing" : status === "valid" ? "valid" : status === "missing" || status === "untested" ? "untested" : status === "limited" || status === "unavailable" || status === "configuration" ? "partial" : "error";
                    return (
                      <div className="api-provider-row" key={providerName}>
                        <span className={`api-health-dot dot-${dot}`} />
                        <div className="api-provider-copy">
                          <strong>{providerName}</strong>
                          <span>{apiTesting && !result ? tr("Test en cours…", "Testing…", "Проверка…") : result ? providerStatusLabel(result.status) : tr("Pas encore testé", "Not tested yet", "Ещё не проверено")}</span>
                          {result?.model && <small>{result.model}{typeof result.latencyMs === "number" ? ` · ${result.latencyMs} ms` : ""}</small>}
                          {result?.detail && <small className="api-provider-detail">{result.detail}</small>}
                        </div>
                        {result?.status === "valid" && <CheckCircle2 size={16} className="api-status-icon success" />}
                        {result && !["valid", "missing"].includes(result.status) && <CircleAlert size={16} className="api-status-icon warning" />}
                      </div>
                    );
                  })}
                  <div className="api-health-footnote">{tr("Le test envoie une requête réelle. Les clés restent sur le serveur. Après une modification de .env.local, arrête puis relance Atelier Roman.", "The test sends a real request. Keys stay on the server. After editing .env.local, stop and restart Atelier Roman.", "Проверка отправляет реальный запрос. Ключи остаются на сервере. После изменения .env.local перезапустите Atelier Roman.")}</div>
                  {apiTestError && <p className="api-health-error">{apiTestError}</p>}
                  <button type="button" className="api-health-test-button" onClick={testApiConnections} disabled={apiTesting}>
                    {apiTesting ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
                    {apiTesting ? tr("Test en cours…", "Testing…", "Проверка…") : tr("Tester les API", "Test APIs", "Проверить API")}
                  </button>
                </div>
              )}
            </div>
            <label className="topbar-language">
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
            </label>
            <Link
              href="/settings"
              className={pathname.startsWith("/settings") ? "topbar-settings-button active" : "topbar-settings-button"}
              aria-label={tr("Paramètres", "Settings", "Настройки")}
              title={tr("Paramètres", "Settings", "Настройки")}
            >
              <Settings size={17} />
            </Link>
            </div>
            <div className="avatar">A</div>
          </div>
        </header>
        <main className="main-content">{children}</main>
      </div>
    </div>
  );
}
