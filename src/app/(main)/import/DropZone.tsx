"use client";

import { useRef, useState } from "react";
import { FileUp } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Spinner } from "@/components/ui";
import { IMPORT_ACCEPT } from "@/lib/import-project";
import styles from "./import.module.css";

export function DropZone({ busy, onFile }: { busy: boolean; onFile: (file: File) => void }) {
  const { tr } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <div
      className={`${styles.drop}${over ? ` ${styles.dropActive}` : ""}`}
      onDragOver={(event) => { event.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files?.[0];
        if (file && !busy) onFile(file);
      }}
    >
      <span className={styles.dropIcon} aria-hidden="true">{busy ? <Spinner size={24} /> : <FileUp size={26} />}</span>
      <h2>{busy ? tr("Lecture du fichier…", "Reading the file…", "Чтение файла…") : tr("Déposez votre manuscrit ici", "Drop your manuscript here", "Перетащите рукопись сюда")}</h2>
      <p>{tr(
        "Les chapitres et les scènes sont reconnus automatiquement. Vous verrez un aperçu avant que quoi que ce soit ne soit créé.",
        "Chapters and scenes are recognized automatically. You will see a preview before anything is created.",
        "Главы и сцены распознаются автоматически. Перед созданием вы увидите предпросмотр.",
      )}</p>
      <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={busy}>
        {tr("Choisir un fichier", "Choose a file", "Выбрать файл")}
      </button>
      <input
        ref={input}
        type="file"
        accept={IMPORT_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onFile(file);
        }}
      />
      <div className={styles.formats} aria-label={tr("Formats acceptés", "Accepted formats", "Поддерживаемые форматы")}>
        <span className="badge">Word .docx</span>
        <span className="badge">{tr("Texte", "Text", "Текст")} .txt</span>
        <span className="badge">Markdown .md</span>
        <span className="badge">Atelier Roman .json</span>
      </div>
    </div>
  );
}
