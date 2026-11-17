"use client";

import Link from "@/components/AppLink";
import { useEffect, useState } from "react";
import { CircleAlert, HardDrive } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { getBackupStatus, subscribeBackupStatus, type BackupStatus } from "@/lib/backup-client";
import { formatRelativeTime } from "@/lib/text";
import { IS_WEB } from "@/lib/platform";
import { useWebBackupFolder } from "@/components/settings/WebBackupFolder";
import styles from "./library.module.css";

/** One discreet line under the shelf: when the last copy on disk was made, and where. */
export function BackupFooter({ directory, lastSavedAt, unavailable }: { directory: string; lastSavedAt?: string; unavailable: boolean }) {
  const { tr, locale } = useLocale();
  const [status, setStatus] = useState<BackupStatus>(() => getBackupStatus());
  useEffect(() => subscribeBackupStatus(setStatus), []);

  const last = status.lastSavedAt || lastSavedAt;
  const folder = status.directory || directory;
  const web = useWebBackupFolder();
  // Web version: without a folder the browser can write to, there is no copy outside the browser.
  const needsFolder = IS_WEB && web.state !== null && web.state.permission !== "granted";
  const failed = !needsFolder && (status.state === "error" || unavailable);

  if (needsFolder) {
    return (
      <footer className={styles.footer}>
        <Link href="/settings#backup">
          <CircleAlert size={13} aria-hidden="true" />
          <span className={styles.footerPath}>
            {web.state?.name
              ? tr("Sauvegarde en pause : autorisez de nouveau le dossier", "Backup paused: allow the folder again", "Копирование приостановлено: снова разрешите папку")
              : tr("Vos romans ne sont que dans ce navigateur : choisissez un dossier de sauvegarde", "Your novels are only in this browser: choose a backup folder", "Романы только в этом браузере: выберите папку для копий")}
          </span>
        </Link>
      </footer>
    );
  }

  return (
    <footer className={styles.footer}>
      <Link href="/settings#backup" title={folder}>
        {failed ? <CircleAlert size={13} aria-hidden="true" /> : <HardDrive size={13} aria-hidden="true" />}
        <span className={styles.footerPath}>
          {failed
            ? tr("Sauvegarde sur disque indisponible — vos romans restent dans le navigateur", "Disk backup unavailable — your novels stay in the browser", "Копия на диске недоступна — романы остаются в браузере")
            : last
              ? tr(`Sauvegarde automatique ${formatRelativeTime(last, locale)}`, `Backed up automatically ${formatRelativeTime(last, locale)}`, `Автокопия ${formatRelativeTime(last, locale)}`)
              : tr("Sauvegarde automatique activée", "Automatic backup on", "Автокопирование включено")}
          {!failed && folder ? ` · ${folder}` : ""}
        </span>
      </Link>
    </footer>
  );
}
