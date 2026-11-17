"use client";

import { useAppRouter } from "@/components/AppLink";
import { useState } from "react";
import { useLocale } from "@/components/Providers";
import { Banner, PageHeader, useConfirm, useToast } from "@/components/ui";
import { forgetSetAside, keepCopyOnDisk } from "@/components/library/library-data";
import { copyOfProject, readImportFile, type ImportCandidate } from "@/lib/import-project";
import { getProjects, saveProject } from "@/lib/storage";
import type { BookProject } from "@/lib/types";
import { AtelierPreview, type ConflictChoice } from "./AtelierPreview";
import { DropZone } from "./DropZone";
import { ManuscriptPreview } from "./ManuscriptPreview";
import { ProjectPreview } from "./ProjectPreview";

type Tr = (fr: string, en: string, ru: string) => string;

function importError(code: string, tr: Tr): string {
  switch (code) {
    case "IMPORT_FILE_TOO_LARGE": return tr("Ce fichier dépasse 25 Mo. Enregistrez le texte seul (sans images) puis réessayez.", "This file is over 25 MB. Save the text alone (without images) and try again.", "Файл больше 25 МБ. Сохраните только текст (без изображений) и повторите.");
    case "IMPORT_FILE_EMPTY": return tr("Ce fichier ne contient aucun texte.", "This file contains no text.", "В файле нет текста.");
    case "IMPORT_INVALID_JSON": return tr("Ce fichier .json est abîmé ou incomplet : il ne peut pas être lu.", "This .json file is damaged or incomplete: it cannot be read.", "Этот файл .json повреждён или неполон.");
    case "IMPORT_FORMAT_CONVERT": return tr("Ce format n'est pas lu directement. Depuis votre traitement de texte, enregistrez le document au format Word (.docx) ou Texte (.txt), puis importez-le.", "This format cannot be read directly. From your word processor, save the document as Word (.docx) or Text (.txt), then import it.", "Этот формат не читается напрямую. Сохраните документ как Word (.docx) или Текст (.txt) и импортируйте.");
    case "IMPORT_DOCX_UNREADABLE": return tr("Ce document Word n'a pas pu être lu. Ouvrez-le dans Word et enregistrez-le à nouveau au format .docx.", "This Word document could not be read. Open it in Word and save it again as .docx.", "Не удалось прочитать документ Word. Откройте его в Word и сохраните снова как .docx.");
    case "IMPORT_NO_NOVEL_FOUND": return tr("Ce fichier Atelier Roman ne contient aucun roman lisible.", "This Atelier Roman file contains no readable novel.", "В файле Atelier Roman нет читаемого романа.");
    case "IMPORT_HAS_NO_CONTENT": return tr("Ce fichier ne contient ni texte, ni plan, ni résumé.", "This file contains no text, outline or summary.", "В файле нет ни текста, ни плана, ни описания.");
    default: return tr("Ce fichier n'est ni un texte, ni un document Word, ni un fichier Atelier Roman.", "This file is neither a text, a Word document nor an Atelier Roman file.", "Это не текст, не документ Word и не файл Atelier Roman.");
  }
}

export default function ImportPage() {
  const { tr } = useLocale();
  const router = useAppRouter();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [candidate, setCandidate] = useState<ImportCandidate | null>(null);
  const [existing, setExisting] = useState<Map<string, BookProject>>(new Map());

  async function readFile(file: File) {
    setReading(true);
    setError("");
    try {
      const next = await readImportFile(file);
      if (next.kind === "atelier") {
        const local = await getProjects();
        setExisting(new Map(local.filter((project) => next.projects.some((item) => item.id === project.id)).map((project) => [project.id, project])));
      }
      setCandidate(next);
    } catch (err) {
      setCandidate(null);
      setError(importError(err instanceof Error ? err.message : "", tr));
    } finally {
      setReading(false);
    }
  }

  async function createOne(project: BookProject) {
    setSaving(true);
    try {
      await saveProject(project);
      router.push(`/projects/${project.id}`);
    } catch {
      setSaving(false);
      toast(tr("Le roman n'a pas pu être enregistré dans ce navigateur.", "The novel could not be saved in this browser.", "Не удалось сохранить роман в браузере."), { tone: "error" });
    }
  }

  async function importAtelier(projects: BookProject[], choices: Map<string, ConflictChoice>) {
    const replacing = projects.filter((project) => choices.get(project.id) === "replace");
    if (replacing.length) {
      const ok = await confirm({
        title: replacing.length > 1
          ? tr(`Remplacer ${replacing.length} romans ?`, `Replace ${replacing.length} novels?`, `Заменить романы (${replacing.length})?`)
          : tr(`Remplacer « ${replacing[0].title} » ?`, `Replace “${replacing[0].title}”?`, `Заменить «${replacing[0].title}»?`),
        description: tr(
          "La version de la bibliothèque sera remplacée par celle du fichier. Elle est d'abord gardée dans les sauvegardes : vous pourrez la restaurer depuis Réglages › Sauvegardes.",
          "The library version will be replaced by the file's. It is first kept in the backups: you can restore it from Settings › Backups.",
          "Версия в библиотеке будет заменена версией из файла. Она сначала сохраняется в резервных копиях (Настройки › Резервные копии).",
        ),
        confirmLabel: tr("Remplacer", "Replace", "Заменить"),
        destructive: true,
      });
      if (!ok) return;
    }

    setSaving(true);
    const saved: BookProject[] = [];
    const failed: string[] = [];
    for (const project of projects) {
      const choice = choices.get(project.id);
      if (choice === "skip") continue;
      try {
        if (choice === "replace") {
          const current = existing.get(project.id);
          if (current) await keepCopyOnDisk(current);
          const next = { ...project, updatedAt: new Date().toISOString() };
          await saveProject(next);
          forgetSetAside(project.id);
          saved.push(next);
        } else if (choice === "copy") {
          const copy = copyOfProject(project, tr(`${project.title} (copie)`, `${project.title} (copy)`, `${project.title} (копия)`));
          await saveProject(copy);
          saved.push(copy);
        } else {
          await saveProject(project);
          forgetSetAside(project.id);
          saved.push(project);
        }
      } catch {
        failed.push(project.title || project.id);
      }
    }
    setSaving(false);

    if (failed.length) {
      setError(tr(
        `Ces romans n'ont pas été importés (rien n'a été remplacé) : ${failed.join(", ")}.`,
        `These novels were not imported (nothing was replaced): ${failed.join(", ")}.`,
        `Эти романы не импортированы (ничего не заменено): ${failed.join(", ")}.`,
      ));
      if (!saved.length) return;
    }
    if (saved.length === 1 && !failed.length) {
      router.push(`/projects/${saved[0].id}`);
      return;
    }
    toast(tr(`${saved.length} romans importés`, `${saved.length} novels imported`, `Импортировано романов: ${saved.length}`), { tone: "success" });
    if (!failed.length) router.push("/");
  }

  const reset = () => {
    setCandidate(null);
    setError("");
  };

  return (
    <div className="page">
      <PageHeader
        back={{ href: "/", label: tr("Bibliothèque", "Library", "Библиотека") }}
        title={tr("Importer", "Import", "Импорт")}
        subtitle={candidate
          ? tr("Vérifiez l'aperçu : rien n'est créé avant que vous ne confirmiez.", "Check the preview: nothing is created until you confirm.", "Проверьте предпросмотр: ничего не создаётся без подтверждения.")
          : tr("Reprenez un manuscrit commencé ailleurs, ou restaurez des romans exportés depuis Atelier Roman.", "Bring in a manuscript started elsewhere, or restore novels exported from Atelier Roman.", "Перенесите рукопись, начатую в другом месте, или восстановите экспортированные романы.")}
      />
      {error && <Banner tone="error" title={tr("Import impossible", "Import failed", "Импорт невозможен")}>{error}</Banner>}
      {!candidate && <DropZone busy={reading} onFile={(file) => void readFile(file)} />}
      {candidate?.kind === "manuscript" && (
        <ManuscriptPreview
          fileName={candidate.fileName}
          parsed={candidate.parsed}
          language={candidate.language}
          suggestedTitle={candidate.suggestedTitle}
          busy={saving}
          onCancel={reset}
          onCreate={(project) => void createOne(project)}
        />
      )}
      {candidate?.kind === "structured" && (
        <ProjectPreview fileName={candidate.fileName} project={candidate.project} busy={saving} onCancel={reset} onCreate={(project) => void createOne(project)} />
      )}
      {candidate?.kind === "atelier" && (
        <AtelierPreview
          fileName={candidate.fileName}
          projects={candidate.projects}
          existing={existing}
          busy={saving}
          onCancel={reset}
          onImport={(choices) => void importAtelier(candidate.projects, choices)}
        />
      )}
    </div>
  );
}
