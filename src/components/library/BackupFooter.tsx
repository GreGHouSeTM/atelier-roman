"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CircleAlert, HardDrive } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { getBackupStatus, subscribeBackupStatus, type BackupStatus } from "@/lib/backup-client";
import { formatRelativeTime } from "@/lib/text";
import styles from "./library.module.css";

/** One discreet line under the shelf: when the last copy on disk was made, and where. */
export function BackupFooter({ directory, lastSavedAt, unavailable }: { directory: string; lastSavedAt?: string; unavailable: boolean }) {
  const { tr, locale } = useLocale();
  const [status, setStatus] = useState<BackupStatus>(() => getBackupStatus());
  useEffect(() => subscribeBackupStatus(setStatus), []);

  const last = status.lastSavedAt || lastSavedAt;
  const folder = status.directory || directory;
  const failed = status.state === "error" || unavailable;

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
