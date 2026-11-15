"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Download, ExternalLink, LoaderCircle, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { waitForUpdateToFinish } from "@/lib/client-updater";

type UpdateStatus = {
  configured: boolean;
  localVersion: string;
  latestVersion?: string;
  latestSha?: string;
  installedSha?: string;
  latestCommitDate?: string;
  updateAvailable: boolean;
};

function errorText(code: string, locale: string): string {
  const messages: Record<string, [string, string, string]> = {
    GITHUB_TOKEN_REQUIRED: ["Ajoute ton jeton GitHub avant de vérifier les mises à jour.", "Add your GitHub token before checking for updates.", "Добавьте токен GitHub перед проверкой обновлений."],
    GITHUB_TOKEN_INVALID: ["GitHub a refusé ce jeton. Vérifie qu'il est encore valide.", "GitHub rejected this token. Check that it is still valid.", "GitHub отклонил токен. Проверьте, действителен ли он."],
    GITHUB_REPOSITORY_ACCESS_DENIED: ["Ce jeton ne donne pas accès au dépôt privé GreGHouSeTM/atelier-roman.", "This token cannot access the private GreGHouSeTM/atelier-roman repository.", "У этого токена нет доступа к приватному репозиторию GreGHouSeTM/atelier-roman."],
    GITHUB_PERMISSION_OR_RATE_LIMIT: ["GitHub a refusé la requête : vérifie Contents en lecture seule ou réessaie après la limite de requêtes.", "GitHub rejected the request: check read-only Contents permission or retry after the rate limit.", "GitHub отклонил запрос: проверьте разрешение Contents только для чтения или повторите позже."],
    WINDOWS_UPDATER_ONLY: ["L'installation automatique est actuellement prévue pour Windows.", "Automatic installation is currently supported on Windows.", "Автоматическая установка пока поддерживается только в Windows."],
    UPDATE_NOT_AVAILABLE: ["Aucune nouvelle version n'est disponible.", "No newer version is available.", "Новая версия недоступна."],
    UPDATE_DOWNLOAD_FAILED_404: ["GitHub n'a pas fourni l'archive. Vérifie les droits Contents du jeton.", "GitHub did not provide the archive. Check the token's Contents permission.", "GitHub не предоставил архив. Проверьте разрешение Contents для токена."],
    UPDATE_ARCHIVE_CONTENT_INVALID: ["L'archive reçue ne semble pas contenir une version valide de l'application.", "The downloaded archive does not appear to contain a valid application version.", "В загруженном архиве, похоже, нет корректной версии приложения."],
    UPDATE_RESTART_TIMEOUT: ["Le serveur n'a pas confirmé le redémarrage après 12 minutes. Ne relance pas l'installation tout de suite. Consulte les journaux %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log et powershell-error-latest.log, puis redémarre Atelier Roman manuellement si nécessaire.", "The server did not confirm its restart after 12 minutes. Do not start another update yet. Check %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log and powershell-error-latest.log, then restart Atelier Roman manually if needed.", "Сервер не подтвердил перезапуск через 12 минут. Не запускайте обновление повторно. Проверьте журналы %APPDATA%\\AtelierRoman\\Logs\\update-latest.log, bootstrap-latest.log и powershell-error-latest.log, затем при необходимости перезапустите Atelier Roman вручную."],
  };
  const entry = messages[code] || messages[code.split("_").slice(0, 4).join("_")] || null;
  if (entry) return entry[locale === "fr" ? 0 : locale === "ru" ? 2 : 1];
  return code;
}

export function UpdateManager() {
  const { locale } = useLocale();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [editingToken, setEditingToken] = useState(false);
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [savingToken, setSavingToken] = useState(false);
  const [checking, setChecking] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    fetch("/api/update/config", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "UPDATE_CONFIG_ERROR");
        setConfigured(Boolean(data.configured));
      })
      .catch(() => setConfigured(false));
  }, []);

  async function checkUpdates() {
    setChecking(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/update/check", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "UPDATE_CHECK_FAILED");
      setStatus(data as UpdateStatus);
      if (data.updateAvailable) {
        setMessage(tr(
          "Une nouvelle version (" + data.latestVersion + ") est disponible.",
          "A new version (" + data.latestVersion + ") is available.",
          "Доступна новая версия (" + data.latestVersion + ").",
        ));
      } else {
        setMessage(tr("Atelier Roman est à jour (version " + data.localVersion + ").", "Atelier Roman is up to date (version " + data.localVersion + ").", "Atelier Roman обновлён (версия " + data.localVersion + ")."));
      }
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : "UPDATE_CHECK_FAILED", locale));
    } finally {
      setChecking(false);
    }
  }

  async function saveToken(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token.trim()) {
      setError(tr("Colle ton jeton GitHub dans le champ.", "Paste your GitHub token into the field.", "Вставьте токен GitHub в поле."));
      return;
    }
    setSavingToken(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/update/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: token.trim() }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "GITHUB_VALIDATION_FAILED");
      setConfigured(true);
      setEditingToken(false);
      setToken("");
      setMessage(tr("Accès GitHub enregistré sur ce PC. Tu peux maintenant vérifier les versions.", "GitHub access saved on this PC. You can now check versions.", "Доступ GitHub сохранён на этом ПК. Теперь можно проверять версии."));
      await checkUpdates();
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : "GITHUB_VALIDATION_FAILED", locale));
    } finally {
      setSavingToken(false);
    }
  }

  async function installUpdate() {
    if (!window.confirm(tr(
      "Atelier Roman va arrêter son serveur, remplacer les fichiers du programme et le redémarrer. .env.local, les dépendances installées et les romans du navigateur seront conservés. Continuer ?",
      "Atelier Roman will stop its server, replace application files and restart. .env.local, installed dependencies and browser novels will be preserved. Continue?",
      "Atelier Roman остановит сервер, заменит файлы программы и перезапустит её. .env.local, установленные зависимости и романы в браузере сохранятся. Продолжить?",
    ))) return;

    setInstalling(true);
    setError("");
    setMessage(tr("Téléchargement et préparation de la mise à jour…", "Downloading and preparing the update…", "Загрузка и подготовка обновления…"));
    try {
      const response = await fetch("/api/update/install", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "UPDATE_INSTALL_FAILED");
      if (data.started !== true) throw new Error("UPDATE_INSTALL_NOT_STARTED");

      const expectedVersion = String(data.latestVersion || status?.latestVersion || "");
      const expectedSha = String(data.latestSha || status?.latestSha || "");
      if (!expectedVersion) throw new Error("UPDATE_VERSION_UNKNOWN");
      if (!expectedSha) throw new Error("UPDATE_COMMIT_UNKNOWN");

      setMessage(tr(
        "Les fichiers sont prêts. J'attends le redémarrage du serveur…",
        "Files are ready. Waiting for the server to restart…",
        "Файлы готовы. Ожидание перезапуска сервера…",
      ));

      await waitForUpdateToFinish(expectedVersion, expectedSha, () => setMessage(tr(
        "Le serveur redémarre. La page se rechargera automatiquement dès que la nouvelle version répondra.",
        "The server is restarting. This page will reload automatically when the new version responds.",
        "Сервер перезапускается. Страница обновится автоматически, когда новая версия начнёт отвечать.",
      )));

      setMessage(tr(
        "Mise à jour installée. Rechargement de l'application…",
        "Update installed. Reloading the application…",
        "Обновление установлено. Перезагрузка приложения…",
      ));
      window.setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      setInstalling(false);
      setMessage("");
      setError(errorText(err instanceof Error ? err.message : "UPDATE_INSTALL_FAILED", locale));
    }
  }

  return (
    <section className="update-manager">
      <div className="update-manager-heading">
        <div className="update-manager-icon"><RefreshCw size={18} /></div>
        <div><div className="eyebrow">{tr("MAINTENANCE", "MAINTENANCE", "ОБСЛУЖИВАНИЕ")}</div><h2>{tr("Mises à jour d'Atelier Roman", "Atelier Roman updates", "Обновления Atelier Roman")}</h2><p>{tr("Vérifie et installe les nouvelles versions sans retélécharger ni replacer les fichiers à la main.", "Check and install new versions without manually downloading and replacing files.", "Проверяйте и устанавливайте новые версии без ручной загрузки и замены файлов.")}</p></div>
        {status?.localVersion && <span className="update-manager-version">v{status.localVersion}</span>}
      </div>

      {configured === null ? (
        <div className="update-manager-muted"><LoaderCircle size={14} className="spin" /> {tr("Lecture de la configuration…", "Reading configuration…", "Чтение конфигурации…")}</div>
      ) : !configured || editingToken ? (
        <form className="update-token-form" onSubmit={saveToken}>
          <div className="update-token-explain">
            <strong>{tr("Connexion GitHub à configurer une seule fois", "One-time GitHub connection", "Однократное подключение GitHub")}</strong>
            <p>{tr("Le dépôt de l'application est privé. Crée un jeton d'accès personnel à granularité fine, limité au dépôt GreGHouSeTM/atelier-roman, avec la permission Contents : Read-only. La permission Metadata est ajoutée automatiquement.", "The application repository is private. Create a fine-grained personal access token restricted to GreGHouSeTM/atelier-roman with Contents: Read-only permission. Metadata read access is added automatically.", "Репозиторий приложения приватный. Создайте персональный токен с детальными разрешениями только для GreGHouSeTM/atelier-roman и разрешением Contents: Read-only. Доступ Metadata добавляется автоматически.")}</p>
            <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">{tr("Créer un jeton GitHub", "Create a GitHub token", "Создать токен GitHub")} <ExternalLink size={12} /></a>
          </div>
          <label><span>{tr("Jeton GitHub (il ne sera jamais affiché à nouveau)", "GitHub token (it will not be shown again)", "Токен GitHub (он больше не будет отображаться)")}</span><input type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} placeholder="github_pat_…" /></label>
          <button type="submit" className="button button-secondary" disabled={savingToken || !token.trim()}>
            {savingToken ? <LoaderCircle size={14} className="spin" /> : <ShieldCheck size={14} />}
            {savingToken ? tr("Vérification…", "Verifying…", "Проверка…") : tr("Enregistrer l'accès sécurisé", "Save secure access", "Сохранить защищённый доступ")}
          </button>
          {configured && editingToken && <button type="button" className="button button-ghost" onClick={() => { setEditingToken(false); setToken(""); }} disabled={savingToken}>{tr("Annuler", "Cancel", "Отмена")}</button>}
          <small>{tr("Le jeton est enregistré dans le dossier de configuration Windows de ton compte utilisateur, hors du dossier de l'application et hors de .env.local. Il n'est jamais renvoyé à l'interface.", "The token is stored in your Windows user configuration folder, outside the application folder and .env.local. It is never returned to the interface.", "Токен хранится в папке конфигурации Windows вашей учётной записи, вне папки приложения и .env.local. Он никогда не возвращается в интерфейс.")}</small>
        </form>
      ) : (
        <div className="update-manager-actions">
          <div className="update-manager-muted"><ShieldCheck size={15} /> {tr("Accès GitHub enregistré sur ce PC.", "GitHub access saved on this PC.", "Доступ GitHub сохранён на этом ПК.")}</div>
          <div className="update-manager-buttons">
            <button type="button" className="button button-ghost" onClick={() => setEditingToken(true)} disabled={checking || installing}>
              <ShieldCheck size={14} /> {tr("Modifier le jeton GitHub", "Change GitHub token", "Изменить токен GitHub")}
            </button>
            <button type="button" className="button button-secondary" onClick={checkUpdates} disabled={checking || installing}>
              {checking ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
              {checking ? tr("Vérification…", "Checking…", "Проверка…") : tr("Vérifier les mises à jour", "Check for updates", "Проверить обновления")}
            </button>
            {status?.updateAvailable && (
              <button type="button" className="button button-primary" onClick={installUpdate} disabled={installing || checking}>
                {installing ? <LoaderCircle size={14} className="spin" /> : <Download size={14} />}
                {installing ? tr("Mise à jour en cours…", "Updating…", "Обновление…") : tr("Installer v" + status.latestVersion, "Install v" + status.latestVersion, "Установить v" + status.latestVersion)}
              </button>
            )}
          </div>
          {status?.latestCommitDate && <small className="update-manager-date">{tr("Dernière modification GitHub : ", "Latest GitHub change: ", "Последнее изменение GitHub: ")}{new Date(status.latestCommitDate).toLocaleString(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US")}</small>}
        </div>
      )}

      {message && <div className="update-manager-message">{message}</div>}
      {error && <div className="message message-error update-manager-error">{error}</div>}
      <div className="update-manager-footnote"><UploadCloud size={13} /> {tr("Les projets restent dans IndexedDB du navigateur. L'outil protège .env.local et conserve les dépendances déjà installées.", "Projects remain in browser IndexedDB. The updater protects .env.local and preserves installed dependencies.", "Проекты остаются в IndexedDB браузера. Обновлятор сохраняет .env.local и установленные зависимости.")}</div>
    </section>
  );
}
