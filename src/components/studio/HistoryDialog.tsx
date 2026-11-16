"use client";

import { useMemo, useState } from "react";
import { History, RotateCcw } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Dialog, EmptyState } from "@/components/ui";
import { diffWords } from "@/lib/chat";
import { countWords, formatDate, formatNumber } from "@/lib/text";
import type { Scene, SceneRevision } from "@/lib/types";
import styles from "./History.module.css";

type HistoryDialogProps = {
  open: boolean;
  onClose: () => void;
  scene: Scene | null;
  onRestore: (text: string) => void;
  onSnapshot: () => void;
};

export function useRevisionOrigin() {
  const { tr } = useLocale();
  return (action: SceneRevision["action"]) => {
    switch (action) {
      case "assistant": return tr("Assistant", "Assistant", "Помощник");
      case "rewrite":
      case "annotation": return tr("Révision", "Revision", "Редактура");
      case "generation": return tr("Génération", "Generation", "Генерация");
      case "restore": return tr("Restauration", "Restore", "Восстановление");
      default: return tr("Manuel", "Manual", "Вручную");
    }
  };
}

/** Versions of the current scene: what changed each time, and a way back. */
export function HistoryDialog({ open, onClose, scene, onRestore, onSnapshot }: HistoryDialogProps) {
  const { tr, locale } = useLocale();
  const origin = useRevisionOrigin();
  const revisions = useMemo(() => [...(scene?.revisionHistory || [])].reverse(), [scene?.revisionHistory]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = revisions.find((item) => item.id === selectedId) || revisions[0] || null;
  const parts = useMemo(() => (open && selected ? diffWords(selected.originalText, selected.revisedText) : []), [open, selected]);
  const current = scene?.text || "";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="xl"
      title={tr("Versions de la scène", "Scene versions", "Версии сцены")}
      description={tr(
        "Chaque changement qui ne vient pas de votre frappe est enregistré ici. Restaurer une version crée une nouvelle entrée : rien n'est jamais perdu.",
        "Every change that does not come from your own typing is recorded here. Restoring a version creates a new entry: nothing is ever lost.",
        "Здесь записывается каждое изменение, сделанное не вашим набором. Восстановление создаёт новую запись: ничего не теряется.",
      )}
      footer={(
        <>
          <button type="button" className="btn btn-secondary" onClick={onSnapshot}>{tr("Créer une version maintenant", "Save a version now", "Сохранить версию сейчас")}</button>
          {selected && (
            <>
              {selected.action !== "manual" && (
                <button type="button" className="btn btn-secondary" disabled={selected.originalText === current} onClick={() => onRestore(selected.originalText)}>
                  {tr("Restaurer le texte d'avant", "Restore the text before", "Вернуть текст до изменения")}
                </button>
              )}
              <button type="button" className="btn btn-primary" disabled={selected.revisedText === current} onClick={() => onRestore(selected.revisedText)}>
                <RotateCcw size={15} />{tr("Restaurer cette version", "Restore this version", "Восстановить эту версию")}
              </button>
            </>
          )}
        </>
      )}
    >
      {!revisions.length ? (
        <EmptyState
          compact
          icon={<History size={24} />}
          title={tr("Aucune version enregistrée", "No saved versions", "Сохранённых версий нет")}
          description={tr(
            "Les propositions acceptées, les révisions et les restaurations apparaîtront ici. Vous pouvez aussi créer une version maintenant, avant de retravailler la scène.",
            "Accepted proposals, revisions and restores will appear here. You can also save a version now, before reworking the scene.",
            "Здесь появятся принятые предложения, редактура и восстановления. Можно также сохранить версию сейчас, прежде чем переписывать сцену.",
          )}
        />
      ) : (
        <div className={styles.layout}>
          <ul className={styles.list} aria-label={tr("Versions", "Versions", "Версии")}>
            {revisions.map((revision) => (
              <li key={revision.id}>
                <button type="button" className={styles.item} aria-current={revision.id === selected?.id ? "true" : undefined} onClick={() => setSelectedId(revision.id)}>
                  <span className={styles.itemDate}>{formatDate(revision.createdAt, locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className={styles.itemMeta}>
                    <span className={`badge${revision.action === "assistant" ? " badge-ai" : ""}`}>{origin(revision.action)}</span>
                    <span className="tabular">{formatNumber(countWords(revision.revisedText), locale)} {tr("mots", "words", "слов")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected && (
            <div className={styles.detail}>
              <div className={styles.legend}>
                <span><span className={`${styles.swatch} diff-removed`} />{tr("Retiré", "Removed", "Удалено")}</span>
                <span><span className={`${styles.swatch} diff-added`} />{tr("Ajouté", "Added", "Добавлено")}</span>
                {selected.revisedText === current && <span className="badge badge-accent">{tr("Texte actuel", "Current text", "Текущий текст")}</span>}
              </div>
              <div className={styles.diff}>
                {parts.length ? parts.map((part, index) => part.type === "same"
                  ? <span key={index}>{part.text}</span>
                  : <span key={index} className={part.type === "added" ? "diff-added" : "diff-removed"}>{part.text}</span>)
                  : <span className="faint">{tr("Version identique au texte précédent.", "Same as the previous text.", "Совпадает с предыдущим текстом.")}</span>}
              </div>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
