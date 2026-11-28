"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { PageHeader, Segmented } from "@/components/ui";
import { BookTab } from "@/components/review/BookTab";
import { ChapterTab } from "@/components/review/ChapterTab";
import { CoherenceTab } from "@/components/review/CoherenceTab";
import { chapterStateLabel, chapterTracking, plural, reviewTotals, type ReviewTab } from "@/components/review/model";
import styles from "./Review.module.css";

const TABS: ReviewTab[] = ["chapter", "book", "coherence"];

function readParams(): { tab: ReviewTab; chapter: string | null } {
  if (typeof window === "undefined") return { tab: "chapter", chapter: null };
  const params = new URLSearchParams(window.location.search);
  const tab = params.get("tab") as ReviewTab | null;
  return { tab: tab && TABS.includes(tab) ? tab : "chapter", chapter: params.get("chapter") };
}

/** Révision: one screen for the chapter diagnosis, the whole-book analysis and narrative coherence. */
export function Review() {
  const { tr } = useLocale();
  const { project } = useProject();
  const [tab, setTabState] = useState<ReviewTab>(() => readParams().tab);
  const [chapterId, setChapterState] = useState<string | null>(() => {
    const wanted = readParams().chapter;
    if (wanted && project.chapters.some((chapter) => chapter.id === wanted)) return wanted;
    // By default: the first written chapter that is not revised yet.
    const next = project.chapters.find((chapter) => ["toReview", "open"].includes(chapterTracking(chapter).state));
    return (next || project.chapters.find((chapter) => chapterTracking(chapter).written) || project.chapters[0])?.id || null;
  });

  const writeUrl = useCallback((nextTab: ReviewTab, nextChapter: string | null) => {
    const params = new URLSearchParams(window.location.search);
    params.set("tab", nextTab);
    if (nextTab === "chapter" && nextChapter) params.set("chapter", nextChapter);
    else params.delete("chapter");
    window.history.replaceState(null, "", `?${params.toString()}`);
  }, []);

  // A link to another tab or chapter (from a card, the sidebar, another screen) while this screen is open.
  const search = useSearchParams();
  const linkedTab = search.get("tab");
  const linkedChapter = search.get("chapter");
  useEffect(() => {
    if (linkedTab && TABS.includes(linkedTab as ReviewTab)) setTabState(linkedTab as ReviewTab);
    if (linkedChapter && project.chapters.some((chapter) => chapter.id === linkedChapter)) setChapterState(linkedChapter);
    // Only the link matters here, not later edits of the novel.
  }, [linkedTab, linkedChapter]);

  const setTab = (next: ReviewTab) => { setTabState(next); writeUrl(next, chapterId); };
  const openChapter = (id: string) => { setChapterState(id); setTabState("chapter"); writeUrl("chapter", id); };

  const totals = reviewTotals(project);
  const current = project.chapters.some((chapter) => chapter.id === chapterId) ? chapterId : project.chapters[0]?.id || null;

  return (
    <div className="page">
      <PageHeader
        title={tr("Révision", "Revision", "Редактура")}
        subtitle={tr(
          "Chaque observation mène à une correction que vous relisez, puis acceptez ou refusez.",
          "Every observation leads to a correction you read, then accept or decline.",
          "Каждое замечание ведёт к правке, которую вы читаете, а затем принимаете или отклоняете.",
        )}
      />

      {project.chapters.length > 0 && (
        <section className={`card ${styles.tracker}`} aria-label={tr("Suivi des révisions", "Revision tracking", "Ход редактуры")}>
          <div className={styles.trackerHead}>
            <h2>{tr("Suivi des révisions", "Revision tracking", "Ход редактуры")}</h2>
            <p className={styles.totals}>
              <span><strong>{totals.observations}</strong> {tr(totals.observations > 1 ? "observations ouvertes" : "observation ouverte", totals.observations === 1 ? "open observation" : "open observations", "открытых замечаний")}</span>
              <span><strong>{totals.notes}</strong> {tr(totals.notes > 1 ? "notes ouvertes" : "note ouverte", totals.notes === 1 ? "open note" : "open notes", "открытых заметок")}</span>
              <span><strong>{totals.issues}</strong> {tr(totals.issues > 1 ? "incohérences ouvertes" : "incohérence ouverte", totals.issues === 1 ? "open inconsistency" : "open inconsistencies", "открытых несостыковок")}</span>
            </p>
          </div>
          <div className={styles.pills}>
            {project.chapters.map((chapter) => {
              const tracking = chapterTracking(chapter);
              const open = tracking.openObservations + tracking.openNotes;
              const state = tracking.state === "unwritten" ? tr("non rédigé", "not written", "не написана")
                : tracking.state === "revised" ? tr("révisé", "revised", "отредактирована")
                  : tracking.state === "open" ? plural(open, tr("ouverte", "open", "открыто"), tr("ouvertes", "open", "открыто"))
                    : tr("à réviser", "to revise", "к редактуре");
              return (
                <button
                  key={chapter.id}
                  type="button"
                  className={styles.pill}
                  aria-current={tab === "chapter" && chapter.id === current}
                  title={`${chapter.title} — ${chapterStateLabel(tr, tracking)}`}
                  onClick={() => openChapter(chapter.id)}
                >
                  <span className={styles.pillDot} data-state={tracking.state} aria-hidden="true" />
                  <span className={styles.pillName}>{chapter.number}. {chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</span>
                  <span className={styles.pillState}>{state}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className={styles.tabs}>
        <Segmented
          label={tr("Vue de la révision", "Revision view", "Вид редактуры")}
          value={tab}
          onChange={setTab}
          options={[
            { value: "chapter", label: tr("Chapitre", "Chapter", "Глава") },
            { value: "book", label: tr("Roman", "Novel", "Роман"), badge: (project.bookReview?.observations || []).filter((item) => item.status === "open").length },
            { value: "coherence", label: tr("Cohérence", "Coherence", "Связность"), badge: totals.issues },
          ]}
        />
      </div>

      {tab === "chapter" && <ChapterTab chapterId={current} onChapterChange={openChapter} />}
      {tab === "book" && <BookTab onOpenChapter={openChapter} />}
      {tab === "coherence" && <CoherenceTab />}
    </div>
  );
}
