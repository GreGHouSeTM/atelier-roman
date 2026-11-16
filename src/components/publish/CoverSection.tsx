"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Banner, Segmented, Spinner } from "@/components/ui";
import { COVER_PALETTES, COVER_TEMPLATES, drawCover, importCoverImage, loadCoverFonts, type CoverSpec } from "@/lib/export/cover";
import { SettingsSection } from "./SettingsSections";
import { usePublication } from "./usePublication";
import styles from "./publish.module.css";

/** A cover drawn live on a small canvas (template thumbnails), at `width` CSS pixels; its class sets the displayed size. An empty label makes it decorative. */
export function CoverCanvas({ spec, width, className, label }: { spec: CoverSpec; width: number; className?: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(spec);
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      const current: CoverSpec = JSON.parse(key);
      void loadCoverFonts(current).then(() => {
        if (cancelled || !canvas.current) return;
        drawCover(canvas.current, current, width * Math.min(2, window.devicePixelRatio || 1));
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [key, width]);
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return <canvas ref={canvas} className={className} {...a11y} />;
}

export function CoverSection({ spec }: { spec: CoverSpec }) {
  const { tr } = useLocale();
  const { publication, setCover } = usePublication();
  const cover = publication.cover;
  const mode = cover?.mode === "image" ? "image" : "generated";
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lowResolution, setLowResolution] = useState(false);
  const pick = (value: [string, string, string]) => tr(value[0], value[1], value[2]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("COVER_IMAGE_INVALID");
      const result = await importCoverImage(file);
      setCover({ mode: "image", imageDataUrl: result.dataUrl });
      setLowResolution(result.lowResolution);
    } catch {
      setError(tr("Cette image n’a pas pu être lue. Essayez un fichier JPEG ou PNG.", "This image could not be read. Try a JPEG or PNG file.", "Не удалось прочитать изображение. Попробуйте JPEG или PNG."));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <SettingsSection id="cover" title={tr("Couverture", "Cover", "Обложка")} description={tr("Une couverture typographique composée avec votre titre, ou votre propre image.", "A typographic cover set with your title, or your own image.", "Типографская обложка с вашим названием или собственное изображение.")}>
      <Segmented<"generated" | "image">
        label={tr("Type de couverture", "Cover type", "Тип обложки")}
        value={mode}
        onChange={(value) => setCover({ mode: value })}
        options={[
          { value: "generated", label: tr("Modèle typographique", "Typographic template", "Типографский макет") },
          { value: "image", label: tr("Mon image", "My image", "Моё изображение") },
        ]}
      />
      {mode === "generated" ? (
        <>
          <div className={styles.templateGrid} role="radiogroup" aria-label={tr("Modèle", "Template", "Макет")}>
            {COVER_TEMPLATES.map((template) => (
              <button
                key={template.id}
                type="button"
                role="radio"
                aria-checked={spec.template === template.id}
                className={`${styles.templateOption} ${spec.template === template.id ? styles.selected : ""}`}
                onClick={() => setCover({ template: template.id })}
              >
                <CoverCanvas spec={{ ...spec, template: template.id }} width={96} className={styles.templateCanvas} label="" />
                <span>{pick(template.name)}</span>
              </button>
            ))}
          </div>
          <div className={styles.paletteRow} role="radiogroup" aria-label={tr("Couleurs", "Colours", "Цвета")}>
            {COVER_PALETTES.map((palette) => (
              <button
                key={palette.id}
                type="button"
                role="radio"
                aria-checked={spec.palette === palette.id}
                aria-label={pick(palette.name)}
                title={pick(palette.name)}
                className={`${styles.swatch} ${spec.palette === palette.id ? styles.selected : ""}`}
                onClick={() => setCover({ palette: palette.id })}
              >
                <span style={{ background: `linear-gradient(135deg, ${palette.paper} 0 50%, ${palette.accent} 50% 100%)`, boxShadow: `inset 0 0 0 1px ${palette.deep}22` }} />
              </button>
            ))}
            <span className="caption">{pick(COVER_PALETTES.find((palette) => palette.id === spec.palette)?.name || COVER_PALETTES[0].name)}</span>
          </div>
        </>
      ) : (
        <div className={styles.imageCover}>
          {cover?.imageDataUrl ? (
            <img src={cover.imageDataUrl} alt={tr("Votre couverture", "Your cover", "Ваша обложка")} className={styles.imageThumb} />
          ) : (
            <button type="button" className={styles.dropZone} onClick={() => input.current?.click()} disabled={busy}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => { event.preventDefault(); void onFile(event.dataTransfer.files[0]); }}>
              {busy ? <Spinner size={22} /> : <ImagePlus size={22} aria-hidden="true" />}
              <strong>{tr("Importer une image", "Import an image", "Загрузить изображение")}</strong>
            </button>
          )}
          <div className="stack stack-sm grow">
            <p className="caption">{tr("JPEG ou PNG, idéalement 1600 × 2560 pixels ou plus. L’image est recadrée au centre et allégée pour les liseuses.", "JPEG or PNG, ideally 1600 × 2560 pixels or more. The image is centre-cropped and compressed for e-readers.", "JPEG или PNG, лучше от 1600 × 2560 пикселей. Изображение обрезается по центру и сжимается для читалок.")}</p>
            {!cover?.imageDataUrl && <p className="caption">{tr("Tant qu’aucune image n’est importée, le livre garde la couverture typographique.", "Until you import an image, the book keeps the typographic cover.", "Пока изображение не загружено, у книги остаётся типографская обложка.")}</p>}
            {cover?.imageDataUrl && (
              <div className="row row-wrap">
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()} disabled={busy}>
                  {busy ? <Spinner size={13} /> : <ImagePlus size={14} />}{tr("Remplacer l’image", "Replace image", "Заменить")}
                </button>
                <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => { setCover({ imageDataUrl: undefined, mode: "generated" }); setLowResolution(false); }}>
                  <Trash2 size={14} />{tr("Retirer", "Remove", "Убрать")}
                </button>
              </div>
            )}
            {lowResolution && <Banner tone="warning">{tr("Cette image est petite : elle risque d’être floue sur les grands écrans.", "This image is small: it may look blurry on large screens.", "Изображение маленькое: на больших экранах оно может быть размытым.")}</Banner>}
            {error && <Banner tone="error">{error}</Banner>}
          </div>
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(event) => void onFile(event.target.files?.[0])} />
        </div>
      )}
    </SettingsSection>
  );
}
