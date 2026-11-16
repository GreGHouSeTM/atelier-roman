"use client";

import { useState } from "react";
import { ChevronDown, Download, FileText, FileType2, Hash, Languages, Printer } from "lucide-react";
import { useProject } from "@/components/project/ProjectProvider";
import { useLocale } from "@/components/Providers";
import { Menu, Spinner, useToast } from "@/components/ui";
import { exportDocx, exportEpub, exportMarkdown, exportText, openPrintEdition } from "@/lib/export/browser";
import { TranslateDialog } from "./TranslateDialog";
import styles from "./publish.module.css";

/** The screen's actions: one primary export, the other formats in a menu, and the translated copy. */
export function ExportActions() {
  const { tr } = useLocale();
  const { project, saveNow } = useProject();
  const { toast } = useToast();
  const [busy, setBusy] = useState<"" | "epub" | "docx">("");
  const [translating, setTranslating] = useState(false);

  const failed = () => toast(tr("L’export a échoué. Réessayez ; rien n’a été modifié.", "The export failed. Try again; nothing was changed.", "Экспорт не удался. Повторите попытку; ничего не изменено."), { tone: "error" });

  async function epub() {
    setBusy("epub");
    try {
      await saveNow();
      const { filename, book } = await exportEpub(project);
      const chapters = book.sections.length;
      toast(tr("Livre exporté", "Book exported", "Книга экспортирована"), {
        tone: "success",
        description: `${filename} · ${tr(`${chapters} chapitre${chapters > 1 ? "s" : ""}`, `${chapters} chapter${chapters > 1 ? "s" : ""}`, `глав: ${chapters}`)}`,
      });
    } catch {
      failed();
    } finally {
      setBusy("");
    }
  }

  async function docx() {
    setBusy("docx");
    try {
      const filename = await exportDocx(project);
      toast(tr("Document Word exporté", "Word document exported", "Документ Word экспортирован"), { tone: "success", description: filename });
    } catch {
      failed();
    } finally {
      setBusy("");
    }
  }

  function pdf() {
    if (!openPrintEdition(project)) {
      toast(tr("La fenêtre d’impression a été bloquée", "The print window was blocked", "Окно печати заблокировано"), { tone: "error", description: tr("Autorisez les fenêtres pour cette page, puis réessayez.", "Allow pop-ups for this page, then try again.", "Разрешите всплывающие окна и повторите.") });
      return;
    }
    toast(tr("Édition imprimable ouverte", "Print edition opened", "Версия для печати открыта"), { description: tr("Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression.", "Choose “Save as PDF” in the print dialog.", "Выберите «Сохранить как PDF» в окне печати.") });
  }

  function plain(format: "md" | "txt") {
    try {
      const filename = format === "md" ? exportMarkdown(project) : exportText(project);
      toast(tr("Fichier exporté", "File exported", "Файл экспортирован"), { tone: "success", description: filename });
    } catch {
      failed();
    }
  }

  return (
    <div className={styles.actions}>
      <button type="button" className="btn btn-ghost" onClick={() => setTranslating(true)}>
        <Languages size={16} />{tr("Traduire le livre…", "Translate the book…", "Перевести книгу…")}
      </button>
      <Menu
        label={tr("Autres formats", "Other formats", "Другие форматы")}
        triggerClassName="btn btn-secondary"
        trigger={<>{busy === "docx" ? <Spinner size={15} /> : null}{tr("Autres formats", "Other formats", "Другие форматы")}<ChevronDown size={15} /></>}
        items={[
          { label: tr("PDF pour impression", "PDF for print", "PDF для печати"), icon: <Printer size={15} />, onSelect: pdf },
          { label: tr("Word (.docx)", "Word (.docx)", "Word (.docx)"), icon: <FileType2 size={15} />, onSelect: () => void docx() },
          { label: tr("Markdown", "Markdown", "Markdown"), icon: <Hash size={15} />, onSelect: () => plain("md") },
          { label: tr("Texte brut", "Plain text", "Обычный текст"), icon: <FileText size={15} />, onSelect: () => plain("txt") },
        ]}
      />
      <button type="button" className="btn btn-primary" onClick={() => void epub()} disabled={busy === "epub"}>
        {busy === "epub" ? <Spinner size={16} /> : <Download size={16} />}{tr("Exporter en EPUB", "Export as EPUB", "Экспорт в EPUB")}
      </button>
      <TranslateDialog open={translating} onClose={() => setTranslating(false)} />
    </div>
  );
}
