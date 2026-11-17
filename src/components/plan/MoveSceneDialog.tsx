"use client";

import { Check } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Dialog } from "@/components/ui";
import type { Chapter } from "@/lib/types";
import styles from "@/components/plan/Plan.module.css";

/** Keyboard- and touch-friendly alternative to dragging a scene into another chapter. */
export function MoveSceneDialog({ chapters, sceneId, onMove, onClose }: {
  chapters: Chapter[];
  sceneId: string | null;
  onMove: (sceneId: string, chapterId: string) => void;
  onClose: () => void;
}) {
  const { tr } = useLocale();
  const from = chapters.find((chapter) => chapter.scenes.some((scene) => scene.id === sceneId));
  const scene = from?.scenes.find((item) => item.id === sceneId);
  return (
    <Dialog
      open={Boolean(scene)}
      onClose={onClose}
      size="sm"
      title={tr("Déplacer vers le chapitre…", "Move to chapter…", "Перенести в главу…")}
      description={scene ? tr(
        `« ${scene.title || "Scène sans titre"} » sera placée à la fin du chapitre choisi.`,
        `“${scene.title || "Untitled scene"}” will go at the end of the chosen chapter.`,
        `«${scene.title || "Сцена без названия"}» окажется в конце выбранной главы.`,
      ) : undefined}
    >
      <ul className={`list ${styles.moveList}`}>
        {chapters.map((chapter) => {
          const current = chapter.id === from?.id;
          return (
            <li key={chapter.id}>
              <button
                type="button"
                className="list-row"
                disabled={current}
                onClick={() => { if (sceneId) onMove(sceneId, chapter.id); onClose(); }}
              >
                <span className={`${styles.moveNumber} tabular`}>{chapter.number}</span>
                <span className="list-row-main">
                  <strong className="truncate">{chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</strong>
                  <span>{tr(`${chapter.scenes.length} scène${chapter.scenes.length > 1 ? "s" : ""}`, `${chapter.scenes.length} ${chapter.scenes.length === 1 ? "scene" : "scenes"}`, `сцен: ${chapter.scenes.length}`)}</span>
                </span>
                {current && <Check size={15} className="faint" aria-label={tr("Chapitre actuel", "Current chapter", "Текущая глава")} />}
              </button>
            </li>
          );
        })}
      </ul>
    </Dialog>
  );
}
