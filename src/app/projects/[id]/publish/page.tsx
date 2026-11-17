"use client";

import Link from "@/components/AppLink";
import { useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { useProject } from "@/components/project/ProjectProvider";
import { useLocale } from "@/components/Providers";
import { EmptyState, PageHeader } from "@/components/ui";
import { BlurbSection } from "@/components/publish/BlurbSection";
import { BookPreview } from "@/components/publish/BookPreview";
import { CoverSection } from "@/components/publish/CoverSection";
import { ExportActions } from "@/components/publish/ExportActions";
import { ReadyChecklist } from "@/components/publish/ReadyChecklist";
import { BackMatterSection, BookInfoSection, ContentSection, FrontMatterSection, LayoutSection } from "@/components/publish/SettingsSections";
import { TranslateDialog } from "@/components/publish/TranslateDialog";
import { collectBook } from "@/lib/export/book";
import { coverSpec } from "@/lib/export/browser";
import styles from "./page.module.css";

/** Publier: the finished manuscript becomes a finished book (EPUB first, then print, Word, text). */
export default function PublishPage() {
  const { tr } = useLocale();
  const { project, stats } = useProject();
  const [translating, setTranslating] = useState(false);
  const book = useMemo(() => collectBook(project), [project]);
  const spec = useMemo(() => coverSpec(project, book), [project, book]);
  const cover = project.publication?.cover;
  const coverImage = cover?.mode === "image" ? cover.imageDataUrl : undefined;

  if (stats.words === 0) {
    return (
      <div className="page page-narrow">
        <PageHeader title={tr("Livre", "Book", "Книга")} />
        <EmptyState
          icon={<BookOpen size={26} />}
          title={tr("Le livre prendra forme ici", "Your book will take shape here", "Здесь появится книга")}
          description={tr(
            "Dès que le manuscrit contient du texte, vous pourrez composer la couverture, la page de titre et exporter un EPUB prêt pour les librairies.",
            "As soon as the manuscript has some text, you can design the cover and title page and export a store-ready EPUB.",
            "Как только в рукописи появится текст, здесь можно будет сделать обложку, титульный лист и выпустить EPUB для магазинов.",
          )}
          actions={<Link href={`/projects/${project.id}/write`} className="btn btn-primary">{tr("Ouvrir le manuscrit", "Open the manuscript", "Открыть рукопись")}</Link>}
        />
      </div>
    );
  }

  return (
    <div className="page page-wide">
      <PageHeader
        title={tr("Livre", "Book", "Книга")}
        subtitle={tr("Composez le livre fini : couverture, pages de titre, mise en page. L’aperçu montre le vrai fichier.", "Compose the finished book: cover, title pages, layout. The preview shows the actual file.", "Соберите готовую книгу: обложка, титульные страницы, вёрстка. В предпросмотре — настоящий файл.")}
        actions={<ExportActions onTranslate={() => setTranslating(true)} />}
      />
      <TranslateDialog open={translating} onClose={() => setTranslating(false)} />
      <div className={styles.layout}>
        <div className={styles.checklist}>
          <ReadyChecklist book={book} coverReady={cover?.mode === "image" ? Boolean(cover.imageDataUrl) : true} />
        </div>
        <div className={styles.preview}>
          <BookPreview book={book} coverSpec={spec} coverImage={coverImage} />
        </div>
        <div className={styles.settings}>
          <BookInfoSection book={book} />
          <CoverSection spec={spec} />
          <BlurbSection />
          <FrontMatterSection book={book} />
          <BackMatterSection />
          <LayoutSection book={book} />
          <ContentSection book={book} />
        </div>
      </div>
    </div>
  );
}
