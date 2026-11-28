"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Download, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, ProgressBar, Spinner, useConfirm } from "@/components/ui";
import {
  checkForUpdate, isUpdaterConfigured, removeUpdaterToken, saveUpdaterToken, startUpdateInstall, waitForUpdateToFinish,
  type LiveUpdateStatus,
} from "@/lib/client-updater";
import { formatDate } from "@/lib/text";
import { SettingsBlock, SettingsGroup, SettingsRow, SettingsSection } from "./SettingsLayout";
import styles from "./settings.module.css";

type Tr = (fr: string, en: string, ru: string) => string;

/** Installation steps: download → server restart → confirmed. */
type InstallStep = 0 | 1 | 2 | 3;

function errorText(code: string, tr: Tr): string {
  if (code === "GITHUB_TOKEN_REQUIRED") return tr("Configurez d'abord l'accès GitHub ci-dessous.", "Set up GitHub access below first.", "Сначала настройте доступ GitHub ниже.");
  if (code === "GITHUB_TOKEN_INVALID") return tr("GitHub a refusé ce jeton. Vérifiez qu'il est encore valide.", "GitHub rejected this token. Check that it is still valid.", "GitHub отклонил токен. Проверьте, действителен ли он.");
  if (code === "GITHUB_REPOSITORY_ACCESS_DENIED") return tr("Ce jeton ne donne pas accès au dépôt d'Atelier Roman. Vérifiez qu'il est limité à ce dépôt avec la permission Contents en lecture.", "This token cannot access the Atelier Roman repository. Check that it is scoped to it with read-only Contents permission.", "У токена нет доступа к репозиторию Atelier Roman. Проверьте разрешение Contents (только чтение).");
  if (code === "GITHUB_PERMISSION_OR_RATE_LIMIT") return tr("GitHub a refusé la demande. Vérifiez la permission Contents du jeton, ou réessayez dans une heure.", "GitHub refused the request. Check the token's Contents permission, or try again in an hour.", "GitHub отклонил запрос. Проверьте разрешение Contents или повторите через час.");
  if (code === "TOKEN_ENCRYPTION_FAILED" || code === "TOKEN_DECRYPTION_FAILED") return tr("Le jeton n'a pas pu être protégé sur cet ordinateur.", "The token could not be protected on this computer.", "Не удалось защитить токен на этом компьютере.");
  if (code === "WINDOWS_UPDATER_ONLY") return tr("L'installation automatique est prévue pour Windows. Ailleurs, mettez à jour avec git pull puis relancez l'application.", "Automatic installation is designed for Windows. Elsewhere, update with git pull and restart the app.", "Автоматическая установка работает в Windows. В других системах обновите через git pull и перезапустите.");
  if (code === "UPDATE_NOT_AVAILABLE") return tr("Aucune nouvelle version n'est disponible.", "No newer version is available.", "Новой версии нет.");
  if (code.startsWith("UPDATE_DOWNLOAD_FAILED")) return tr("Le téléchargement depuis GitHub a échoué. Vérifiez votre connexion et la permission Contents du jeton.", "The download from GitHub failed. Check your connection and the token's Contents permission.", "Загрузка с GitHub не удалась. Проверьте подключение и разрешение Contents.");
  if (code.startsWith("UPDATE_ARCHIVE")) return tr("L'archive reçue ne contient pas une version valide. Rien n'a été modifié.", "The downloaded archive is not a valid version. Nothing was changed.", "Загруженный архив повреждён. Ничего не изменено.");
  if (code === "UPDATE_RESTART_TIMEOUT") return tr(
    "L'application n'a pas confirmé son redémarrage après 15 minutes. Ne relancez pas l'installation tout de suite : consultez le journal %APPDATA%\\AtelierRoman\\Logs\\update-latest.log (ainsi que bootstrap-latest.log et powershell-error-latest.log), puis relancez Atelier Roman avec START-WINDOWS.bat.",
    "The app did not confirm its restart after 15 minutes. Do not start another update yet: check %APPDATA%\\AtelierRoman\\Logs\\update-latest.log (and bootstrap-latest.log, powershell-error-latest.log), then restart Atelier Roman with START-WINDOWS.bat.",
    "Приложение не подтвердило перезапуск за 15 минут. Не запускайте обновление снова: проверьте журнал %APPDATA%\\AtelierRoman\\Logs\\update-latest.log (а также bootstrap-latest.log и powershell-error-latest.log), затем запустите START-WINDOWS.bat.",
  );
  return tr(`La mise à jour a échoué (${code}).`, `The update failed (${code}).`, `Обновление не удалось (${code}).`);
}

export function UpdateSettings({ version }: { version: string }) {
  const { tr, locale } = useLocale();
  const { confirm } = useConfirm();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [status, setStatus] = useState<LiveUpdateStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const [token, setToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [step, setStep] = useState<InstallStep>(0);
  const [error, setError] = useState("");

  useEffect(() => {
    isUpdaterConfigured().then(setConfigured).catch(() => setConfigured(false));
  }, []);

  useEffect(() => {
    if (configured === false) setTokenOpen(true);
  }, [configured]);

  async function check() {
    setChecking(true);
    setError("");
    try {
      setStatus(await checkForUpdate());
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : "UPDATE_CHECK_FAILED", tr));
    } finally {
      setChecking(false);
    }
  }

  async function submitToken(event: React.FormEvent) {
    event.preventDefault();
    if (!token.trim()) return;
    setSavingToken(true);
    setError("");
    try {
      await saveUpdaterToken(token.trim());
      setToken("");
      setConfigured(true);
      setTokenOpen(false);
      await check();
    } catch (err) {
      const code = err instanceof Error ? err.message : "GITHUB_VALIDATION_FAILED";
      setError(code === "GITHUB_TOKEN_REQUIRED"
        ? tr("Ce jeton est incomplet. Copiez-le en entier depuis GitHub.", "This token is incomplete. Copy it in full from GitHub.", "Токен неполный. Скопируйте его полностью с GitHub.")
        : errorText(code, tr));
    } finally {
      setSavingToken(false);
    }
  }

  async function forgetToken() {
    const ok = await confirm({
      title: tr("Retirer l'accès GitHub ?", "Remove GitHub access?", "Удалить доступ GitHub?"),
      description: tr("Atelier Roman ne pourra plus rechercher de mise à jour jusqu'à ce que vous ajoutiez un nouveau jeton.", "Atelier Roman will not be able to check for updates until you add a new token.", "Atelier Roman не сможет проверять обновления, пока вы не добавите новый токен."),
      confirmLabel: tr("Retirer l'accès", "Remove access", "Удалить доступ"),
      destructive: true,
    });
    if (!ok) return;
    try {
      await removeUpdaterToken();
      setConfigured(false);
      setStatus(null);
    } catch (err) {
      setError(errorText(err instanceof Error ? err.message : "UPDATE_CONFIG_ERROR", tr));
    }
  }

  async function install() {
    if (!status?.latestVersion) return;
    const ok = await confirm({
      title: tr(`Installer la version ${status.latestVersion} ?`, `Install version ${status.latestVersion}?`, `Установить версию ${status.latestVersion}?`),
      description: tr(
        "Atelier Roman va s'arrêter quelques minutes, installer la nouvelle version, la préparer puis redémarrer. Vos romans, vos sauvegardes et vos clés d'IA sont conservés.",
        "Atelier Roman will stop for a few minutes, install and prepare the new version, then restart. Your novels, backups and AI keys are kept.",
        "Atelier Roman остановится на несколько минут, установит и подготовит новую версию, затем перезапустится. Романы, резервные копии и ключи ИИ сохранятся.",
      ),
      confirmLabel: tr("Installer", "Install", "Установить"),
    });
    if (!ok) return;
    setError("");
    setStep(1);
    try {
      const started = await startUpdateInstall();
      const expectedVersion = String(started.latestVersion || status.latestVersion || "");
      const expectedSha = String(started.latestSha || status.latestSha || "");
      if (!expectedVersion) throw new Error("UPDATE_VERSION_UNKNOWN");
      if (!expectedSha) throw new Error("UPDATE_COMMIT_UNKNOWN");
      setStep(2);
      await waitForUpdateToFinish(expectedVersion, expectedSha);
      setStep(3);
      window.setTimeout(() => window.location.reload(), 900);
    } catch (err) {
      setStep(0);
      setError(errorText(err instanceof Error ? err.message : "UPDATE_INSTALL_FAILED", tr));
    }
  }

  const installing = step > 0;
  const stepText = step === 1
    ? tr("Téléchargement et préparation de la mise à jour…", "Downloading and preparing the update…", "Загрузка и подготовка обновления…")
    : step === 2
      ? tr("Les fichiers sont prêts. Atelier Roman redémarre ; la page se rechargera toute seule.", "Files are ready. Atelier Roman is restarting; the page will reload by itself.", "Файлы готовы. Atelier Roman перезапускается; страница обновится сама.")
      : tr("Mise à jour installée. Rechargement…", "Update installed. Reloading…", "Обновление установлено. Перезагрузка…");

  return (
    <SettingsSection
      id="update"
      icon={<RefreshCw size={17} />}
      title={tr("Mises à jour", "Updates", "Обновления")}
      description={tr("Installez les nouvelles versions sans rien télécharger à la main.", "Install new versions without downloading anything by hand.", "Устанавливайте новые версии без ручной загрузки.")}
    >
      <SettingsGroup>
        <SettingsRow
          label={tr("Version installée", "Installed version", "Установленная версия")}
          description={
            status?.updateAvailable
              ? tr(`La version ${status.latestVersion} est disponible.`, `Version ${status.latestVersion} is available.`, `Доступна версия ${status.latestVersion}.`)
              : status
                ? tr("Atelier Roman est à jour.", "Atelier Roman is up to date.", "Atelier Roman обновлён.")
                : configured === false
                  ? tr("Configurez l'accès GitHub pour rechercher les mises à jour.", "Set up GitHub access to check for updates.", "Настройте доступ GitHub, чтобы проверять обновления.")
                  : undefined
          }
        >
          <span className={styles.versionNumber}>v{status?.localVersion || version}</span>
          {status?.updateAvailable ? (
            <button type="button" className="btn btn-primary" onClick={() => void install()} disabled={installing}>
              {installing ? <Spinner size={15} /> : <Download size={15} aria-hidden="true" />}
              {tr(`Installer v${status.latestVersion}`, `Install v${status.latestVersion}`, `Установить v${status.latestVersion}`)}
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => void check()} disabled={!configured || checking || installing}>
              {checking && <Spinner size={15} />}
              {checking ? tr("Recherche…", "Checking…", "Проверка…") : tr("Rechercher une mise à jour", "Check for updates", "Проверить обновления")}
            </button>
          )}
        </SettingsRow>

        {installing && (
          <SettingsBlock>
            <ProgressBar value={step / 3} label={tr("Progression de la mise à jour", "Update progress", "Ход обновления")} />
            <p className={styles.progressText} aria-live="polite">{step < 3 && <Spinner size={14} />}{stepText}</p>
          </SettingsBlock>
        )}
        {status?.latestCommitDate && !installing && (
          <SettingsRow
            label={tr("Dernière publication", "Latest release", "Последний выпуск")}
            description={formatDate(status.latestCommitDate, locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
          />
        )}

        <details className={styles.disclosure} open={tokenOpen} onToggle={(event) => setTokenOpen(event.currentTarget.open)}>
          <summary>
            <ChevronRight size={15} aria-hidden="true" />
            {tr("Accès GitHub", "GitHub access", "Доступ GitHub")}
            {configured && <span className="badge badge-success"><ShieldCheck size={12} aria-hidden="true" />{tr("Configuré", "Set up", "Настроен")}</span>}
          </summary>
          <div className={styles.disclosureBody}>
            <p className="caption">
              {tr(
                "Le dépôt de l'application est privé. Créez une fois un jeton d'accès « fine-grained » limité au dépôt GreGHouSeTM/atelier-roman, avec la seule permission Contents en lecture. Il est chiffré par Windows pour votre compte, hors du dossier de l'application, et n'est jamais réaffiché.",
                "The application repository is private. Create once a fine-grained access token limited to the GreGHouSeTM/atelier-roman repository, with read-only Contents permission only. Windows encrypts it for your account, outside the application folder, and it is never shown again.",
                "Репозиторий приложения приватный. Один раз создайте токен с детальными правами только для GreGHouSeTM/atelier-roman и разрешением Contents (только чтение). Windows шифрует его для вашей учётной записи вне папки приложения; он больше не показывается.",
              )}
            </p>
            <a className="link caption row" href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
              {tr("Créer un jeton sur GitHub", "Create a token on GitHub", "Создать токен на GitHub")}<ExternalLink size={12} aria-hidden="true" />
            </a>
            <form className={styles.keyForm} onSubmit={submitToken}>
              <div className={styles.keyInput}>
                <input
                  className="input"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={tr("Jeton GitHub", "GitHub token", "Токен GitHub")}
                  placeholder="github_pat_…"
                  value={token}
                  onChange={(event) => setToken(event.target.value)}
                  disabled={savingToken}
                />
              </div>
              <button type="submit" className="btn btn-secondary" disabled={savingToken || !token.trim()}>
                {savingToken ? <Spinner size={15} /> : <ShieldCheck size={15} aria-hidden="true" />}
                {configured ? tr("Remplacer le jeton", "Replace token", "Заменить токен") : tr("Enregistrer l'accès sécurisé", "Save secure access", "Сохранить защищённый доступ")}
              </button>
            </form>
            {configured && (
              <button type="button" className={`btn btn-sm btn-danger-ghost ${styles.alignStart}`} onClick={() => void forgetToken()}>
                {tr("Retirer l'accès GitHub", "Remove GitHub access", "Удалить доступ GitHub")}
              </button>
            )}
          </div>
        </details>
      </SettingsGroup>
      {error && <Banner tone="error">{error}</Banner>}
    </SettingsSection>
  );
}
