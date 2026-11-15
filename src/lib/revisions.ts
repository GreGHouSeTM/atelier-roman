import type { Scene, SceneRevision } from "@/lib/types";

/** Versions kept per scene. Older ones are dropped. */
export const MAX_SCENE_REVISIONS = 25;

/**
 * Returns the scene with a new entry in its version history.
 * Call it every time something other than the author's own typing replaces scene text
 * (accepted assistant proposal, revision, restore, automatic drafting), so the change can be undone
 * from the scene's history. `originalText` is the text before, `revisedText` the text after.
 */
export function withSceneRevision(
  scene: Scene,
  entry: Pick<SceneRevision, "originalText" | "revisedText" | "action"> & Partial<SceneRevision>,
): Scene {
  if (entry.originalText === entry.revisedText) return scene;
  const revision: SceneRevision = {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    authorNotes: "",
    preserveNotes: "",
    intensity: "light",
    length: "similar",
    ...entry,
  };
  return { ...scene, revisionHistory: [...(scene.revisionHistory || []), revision].slice(-MAX_SCENE_REVISIONS) };
}
