"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LoaderCircle, RefreshCw } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { waitForUpdateToFinish } from "@/lib/client-updater";

type QuickUpdateState = {
  configured: boolean | null;
  busy: boolean;
  feedback: string;
  feedbackKind: "success" | "error" | "neutral";
};

export function QuickUpdateButton() {
  const { locale } = useLocale();
  const [state, setState] = useState<QuickUpdateState>({
    configured: null,
    busy: false,
    feedback: "",
    feedbackKind: "neutral",
  });

  const tr = (fr: string, en: string, ru: string) =>
    locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    let active = true;
    fetch("/api/update/config", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "UPDATE_CONFIG_ERROR");
        if (active) setState((current) => ({ ...current, configured: Boolean(data.configured) }));
      })
      .catch(() => {
        if (active) setState((current) => ({ ...current, configured: false }));
      });
    return () => {
      active = false;
    };
  }, []);

  async function runQuickUpdate() {
    if (!state.configured || state.busy) return;

    setState((current) => ({ ...current, busy: true, feedback: "", feedbackKind: "neutral" }));
    try {
      const checkResponse = await fetch("/api/update/check", { cache: "no-store" });
      const status = await checkResponse.json();
      if (!checkResponse.ok) throw new Error(status.error || "UPDATE_CHECK_FAILED");

      if (!status.updateAvailable) {
        setState((current) => ({
          ...current,
          feedback: tr("Atelier Roman est à jour.", "Atelier Roman is up to date.", "Atelier Roman обновлён."),
          feedbackKind: "success",
        }));
        return;
      }

      const shouldInstall = window.confirm(tr(
        `La version ${status.latestVersion} est disponible. Installer maintenant ? Le serveur va redémarrer. Tes romans et .env.local seront conservés.`,
        `Version ${status.latestVersion} is available. Install now? The server will restart. Your novels and .env.local will be preserved.`,
        `Доступна версия ${status.latestVersion}. Установить сейчас? Сервер перезапустится. Ваши романы и .env.local будут сохранены.`,
      ));

      if (!shouldInstall) {
        setState((current) => ({
          ...current,
          feedback: tr(
            "Mise à jour disponible. Tu pourras l'installer depuis Paramètres.",
            "Update available. You can install it from Settings.",
            "Обновление доступно. Его можно установить в настройках.",
          ),
          feedbackKind: "neutral",
        }));
        return;
      }

      setState((current) => ({ ...current, feedback: tr("Préparation de la mise à jour…", "Preparing update…", "Подготовка обновления…") }));
      const installResponse = await fetch("/api/update/install", { method: "POST" });
      const result = await installResponse.json();
      if (!installResponse.ok) throw new Error(result.error || "UPDATE_INSTALL_FAILED");

      if (result.started !== true) throw new Error("UPDATE_INSTALL_NOT_STARTED");
      const expectedVersion = String(result.latestVersion || status.latestVersion || "");
      const expectedSha = String(result.latestSha || status.latestSha || "");
      if (!expectedVersion) throw new Error("UPDATE_VERSION_UNKNOWN");
      if (!expectedSha) throw new Error("UPDATE_COMMIT_UNKNOWN");

      setState((current) => ({
        ...current,
        feedback: tr(
          "Mise à jour lancée. Attente du redémarrage du serveur…",
          "Update started. Waiting for the server to restart…",
          "Обновление запущено. Ожидание перезапуска сервера…",
        ),
        feedbackKind: "neutral",
      }));

      await waitForUpdateToFinish(expectedVersion, expectedSha, () => setState((current) => ({
        ...current,
        feedback: tr(
          "Le serveur redémarre. La page se rechargera dès que la nouvelle version répondra.",
          "The server is restarting. This page will reload when the new version responds.",
          "Сервер перезапускается. Страница обновится, когда новая версия начнёт отвечать.",
        ),
      })));

      setState((current) => ({
        ...current,
        feedback: tr(
          "Mise à jour installée. Rechargement…",
          "Update installed. Reloading…",
          "Обновление установлено. Перезагрузка…",
        ),
        feedbackKind: "success",
      }));
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      const code = error instanceof Error ? error.message : "UPDATE_FAILED";
      const message = code === "UPDATE_RESTART_TIMEOUT"
        ? tr("Le serveur n'a pas confirmé le redémarrage après 12 minutes. Ne relance pas la mise à jour avant d'avoir consulté le journal dans %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log, powershell-error-latest.log.", "The server did not confirm its restart after 12 minutes. Check %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log, powershell-error-latest.log before trying again.", "Сервер не подтвердил перезапуск через 12 минут. Проверьте журнал %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log, powershell-error-latest.log перед повторной попыткой.")
        : code === "GITHUB_TOKEN_REQUIRED"
        ? tr("Configure d'abord l'accès GitHub dans Paramètres.", "Set up GitHub access in Settings first.", "Сначала настройте доступ GitHub в параметрах.")
        : code === "GITHUB_REPOSITORY_ACCESS_DENIED"
          ? tr("Le jeton GitHub n'a pas accès au dépôt. Vérifie ses permissions dans Paramètres.", "The GitHub token cannot access the repository. Check its permissions in Settings.", "Токен GitHub не имеет доступа к репозиторию. Проверьте разрешения в параметрах.")
          : code;
      setState((current) => ({ ...current, feedback: message, feedbackKind: "error" }));
    } finally {
      setState((current) => ({ ...current, busy: false }));
    }
  }

  if (state.configured === false) {
    return (
      <div className="sidebar-update-wrap">
        <Link href="/settings" className="sidebar-update-button" title={tr("Configurer les mises à jour", "Configure updates", "Настроить обновления")}>
          <RefreshCw size={13} />
          <span>Update</span>
        </Link>
        <small>{tr("À configurer", "Setup needed", "Требуется настройка")}</small>
      </div>
    );
  }

  return (
    <div className="sidebar-update-wrap">
      <button
        type="button"
        className="sidebar-update-button"
        onClick={() => void runQuickUpdate()}
        disabled={state.configured === null || state.busy}
        title={tr("Vérifier et installer une mise à jour", "Check and install an update", "Проверить и установить обновление")}
      >
        {state.busy ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />}
        <span>{state.busy ? tr("Update…", "Updating…", "Обновление…") : "Update"}</span>
      </button>
      {state.feedback && (
        <small className={`sidebar-update-feedback feedback-${state.feedbackKind}`} role="status">
          {state.feedback}
        </small>
      )}
    </div>
  );
}
