"use client";

import { useEffect, useState } from "react";
import { COVER_PALETTES, coverPalette, coverPreviewUrl, coverTemplateId } from "@/lib/export/cover";
import { bookLanguageCode, hashText } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "./library.module.css";

/**
 * A novel's cover in the library:
 * - the author's own picture when the Book screen uses one;
 * - the typographic cover designed on the Book screen, drawn by the same renderer;
 * - otherwise a quiet cloth-bound cover whose colours are derived from the novel's id.
 */
export function BookCover({ project, untitled }: { project: BookProject; untitled: string }) {
  const cover = project.publication?.cover;
  const image = cover?.mode === "image" && cover.imageDataUrl ? cover.imageDataUrl : "";
  const designed = Boolean(cover && cover.mode !== "image");
  const [rendered, setRendered] = useState("");
  const title = project.title.trim() || untitled;
  const author = project.publication?.author?.trim() || "";

  useEffect(() => {
    if (!designed) return;
    let active = true;
    coverPreviewUrl({
      title,
      subtitle: project.subtitle || "",
      author,
      publisher: project.publication?.publisher || "",
      template: coverTemplateId(cover?.template),
      palette: coverPalette(cover?.palette).id,
      lang: bookLanguageCode(project.storyLanguage),
    }, 360).then((url) => { if (active) setRendered(url); }).catch(() => undefined);
    return () => { active = false; };
  }, [designed, title, author, project.subtitle, project.publication?.publisher, project.storyLanguage, cover?.template, cover?.palette]);

  const source = image || rendered;
  if (source) {
    return (
      <div className={styles.cover}>
        <img src={source} alt="" className={styles.coverImage} />
      </div>
    );
  }

  const palette = COVER_PALETTES[Number.parseInt(hashText(project.id).slice(0, 6), 16) % COVER_PALETTES.length];
  const length = title.length;
  const size = length > 60 ? "s" : length > 28 ? "m" : "l";
  return (
    <div
      className={`${styles.cover} ${styles.cloth}`}
      style={{ "--cover-ground": palette.deep, "--cover-ink": palette.paper, "--cover-accent": palette.accent, "--cover-soft": palette.soft } as React.CSSProperties}
      aria-hidden="true"
    >
      <span className={styles.clothRule} />
      <span className={`${styles.clothTitle} ${styles[`clothTitle-${size}`]}`}>{title}</span>
      {(author || project.genre) && <span className={styles.clothFoot}>{author || project.genre}</span>}
    </div>
  );
}
