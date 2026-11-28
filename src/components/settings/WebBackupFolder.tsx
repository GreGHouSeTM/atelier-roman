"use client";

import { useCallback, useEffect, useState } from "react";
import { FolderOpen } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useToast } from "@/components/ui";
import { backupProjectNow } from "@/lib/backup-client";
import { getProjects } from "@/lib/storage";
import { allowBackupFolder, backupFolderState, chooseBackupFolder, type BackupFolderState } from "@/lib/web/backup-route";
import { SettingsRow } from "./SettingsLayout";

/** Web version: where backups go and whether the browser may write there. */
export function useWebBackupFolder() {
  const [state, setState] = useState<BackupFolderState | null>(null);
  const refresh = useCallback(() => { void backupFolderState().then(setState).catch(() => setState({ supported: false })); }, []);
  useEffect(() => {
    refresh();
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refresh]);
  return { state, setState, refresh };
}

/** "Dossier" row of the Backups section in the web version: choose a folder once, allow it again after a restart. */
export function WebBackupFolder({ onChanged }: { onChanged: () => void }) {
  const { tr } = useLocale();
  const { toast } = useToast();
  const { state, setState } = useWebBackupFolder();

  async function run(action: () => Promise<BackupFolderState>) {
    try {
      const next = await action();
      setState(next);
      if (next.permission === "granted") {
        // Copy every novel right away, so the folder is useful from the first minute.
        for (const project of await getProjects()) await backupProjectNow(project);
        toast(tr("Sauvegarde activée", "Backup on", "Резервное копирование включено"), { tone: "success", description: next.name });
        onChanged();
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      toast(tr("Ce dossier n'a pas pu être utilisé", "This folder could not be used", "Эту папку нельзя использовать"), { tone: "error" });
    }
  }

  if (!state) return <SettingsRow label={tr("Dossier", "Folder", "Папка")} description={<span className="skeleton" style={{ display: "inline-block", width: 180, height: 14 }} />} />;

  if (!state.supported) {
    return (
      <SettingsRow
        label={tr("Dossier", "Folder", "Папка")}
        description={tr(
          "Ce navigateur ne peut pas écrire dans un dossier. Utilisez Chrome ou Edge pour les sauvegardes automatiques, ou exportez régulièrement vos romans ci-dessous.",
          "This browser cannot write to a folder. Use Chrome or Edge for automatic backups, or export your novels regularly below.",
          "Этот браузер не может записывать в папку. Используйте Chrome или Edge либо регулярно экспортируйте романы ниже.",
        )}
      />
    );
  }

  if (!state.name) {
    return (
      <SettingsRow
        label={tr("Dossier", "Folder", "Папка")}
        description={tr(
          "Choisissez un dossier de votre ordinateur (par exemple dans Documents) : chaque roman y sera copié automatiquement.",
          "Choose a folder on your computer (for example in Documents): every novel will be copied there automatically.",
          "Выберите папку на компьютере (например, в «Документах»): каждый роман будет копироваться туда автоматически.",
        )}
      >
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void run(chooseBackupFolder)}>
          <FolderOpen size={14} aria-hidden="true" />{tr("Choisir un dossier", "Choose a folder", "Выбрать папку")}
        </button>
      </SettingsRow>
    );
  }

  return (
    <SettingsRow
      label={tr("Dossier", "Folder", "Папка")}
      description={state.permission === "granted"
        ? state.name
        : tr(
          `« ${state.name} » — le navigateur demande votre accord à chaque redémarrage. Les copies attendent votre clic.`,
          `“${state.name}” — the browser asks for your permission after each restart. Copies wait for your click.`,
          `«${state.name}» — браузер спрашивает разрешение после каждого перезапуска. Копии ждут вашего нажатия.`,
        )}
    >
      {state.permission === "granted" ? (
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void run(chooseBackupFolder)}>{tr("Changer", "Change", "Изменить")}</button>
      ) : (
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void run(allowBackupFolder)}>{tr("Autoriser", "Allow", "Разрешить")}</button>
      )}
    </SettingsRow>
  );
}
