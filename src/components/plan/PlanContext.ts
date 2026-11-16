"use client";

import { createContext, useContext } from "react";
import type { BookProject, Chapter, Scene } from "@/lib/types";

/** Actions shared by every row of the outline editor (provided by PlanEditor). */
export type PlanActions = {
  density: "structure" | "detail";
  /** Id of a chapter or scene whose title should take the focus once rendered (just created). */
  focusId: string | null;
  clearFocus: () => void;
  isCollapsed: (chapterId: string) => boolean;
  toggleCollapsed: (chapterId: string) => void;
  patchChapter: (chapterId: string, fields: Partial<Chapter>) => void;
  patchScene: (sceneId: string, fields: Partial<Scene>) => void;
  addScene: (chapterId: string) => void;
  moveChapterBy: (chapterId: string, delta: -1 | 1) => void;
  moveSceneBy: (sceneId: string, delta: -1 | 1) => void;
  askMoveScene: (sceneId: string) => void;
  duplicateChapter: (chapterId: string) => void;
  duplicateScene: (sceneId: string) => void;
  deleteChapter: (chapterId: string) => void;
  deleteScene: (sceneId: string) => void;
  proposeScenes: (chapterId: string) => void;
  /** Base URL of the novel, for links. */
  base: string;
  /** Total number of chapters, to disable "move down" on the last one. */
  chapterCount: number;
  /** The latest novel, read when an AI request is sent (rows do not subscribe to every change). */
  getProject: () => BookProject;
};

export const PlanContext = createContext<PlanActions | null>(null);

export function usePlan(): PlanActions {
  const value = useContext(PlanContext);
  if (!value) throw new Error("usePlan must be used inside PlanEditor");
  return value;
}
