"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle, AlertTriangle, ArrowLeft, BookOpen, Check, CheckCircle2,
  Clock3, FileText, LoaderCircle, MessageSquareText, RotateCcw, Save, Search,
  ShieldCheck, Sparkles, WandSparkles, X,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, SceneAnnotation, SceneRevision } from "@/lib/types";
import { relocateTextAnnotations, resolveAnnotationRange } from "@/lib/text-annotations";

type ReviewIssue = {
  severity: "priority" | "consider" | "optional";
  category: string;
  title: string;
  evidence: string;
  analysis: string;
  suggestion: string;
};

type ReviewReport = {
  overallAssessment: string;
  strengths: string[];
  issues: ReviewIssue[];
  continuityChecks: string[];
  revisionPriorities: string[];
};

type ChapterReviewState = {
  chapterId: string;
  report: ReviewReport;
  inputTruncated: boolean;
};

type ProposedScene = {
  chapterId: string;
  sceneId: string;
  title: string;
  originalText: string;
  proposedText: string;
  selected: boolean;
  applied: boolean;
  stale: boolean;
  source: "full" | "annotations";
  annotationIds?: string[];
  annotationSnapshot?: Array<{ id: string; quote: string; note: string }>;
};

type RevisionIntensity = "light" | "deep" | "bold";
type RevisionLength = "shorter" | "similar" | "longer";

function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).filter(Boolean).length : 0;
}

function compactProjectContext(project: BookProject, chapterId: string): BookProject {
  const selected = project.chapters.find((chapter) => chapter.id === chapterId);
  return {
    ...project,
    manuscript: "",
    chapters: project.chapters.map((chapter) => {
      if (chapter.id === chapterId) return chapter;
      const distance = Math.abs(chapter.number - (selected?.number || 0));
      if (distance === 1) {
        return {
          ...chapter,
          scenes: chapter.scenes.map((scene) => ({
            ...scene,
            text: scene.text.slice(-900),
          })),
        };
      }
      return { ...chapter, scenes: [] };
    }),
  };
}

function isStoredProposal(value: unknown): value is ProposedScene {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.chapterId === "string"
    && typeof item.sceneId === "string"
    && typeof item.title === "string"
    && typeof item.originalText === "string"
    && typeof item.proposedText === "string"
    && typeof item.selected === "boolean"
    && typeof item.applied === "boolean"
    && typeof item.stale === "boolean"
    && (item.source === "full" || item.source === "annotations")
    && (item.annotationIds === undefined || Array.isArray(item.annotationIds))
    && (item.annotationSnapshot === undefined || Array.isArray(item.annotationSnapshot));
}

function isProposalStale(project: BookProject, proposal: ProposedScene): boolean {
  const scene = project.chapters
    .find((chapter) => chapter.id === proposal.chapterId)
    ?.scenes.find((item) => item.id === proposal.sceneId);
  if (!scene || scene.text !== proposal.originalText) return true;
  if (proposal.source === "annotations") {
    return (proposal.annotationSnapshot || []).some((snapshot) => {
      const annotation = (scene.annotations || []).find((item) => item.id === snapshot.id);
      return !annotation || annotation.status !== "open"
        || annotation.quote !== snapshot.quote || annotation.note !== snapshot.note;
    });
  }
  return false;
}

function loadSessionProposals(projectId: string): ProposedScene[] {
  try {
    const raw = sessionStorage.getItem("atelier-revision-proposals:" + projectId);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isStoredProposal).filter((item) => !item.applied).slice(0, 80) : [];
  } catch {
    return [];
  }
}

function dateLabel(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(locale === "ru" ? "ru-RU" : locale === "en" ? "en-GB" : "fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export default function ChapterRevisionPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [chapterId, setChapterId] = useState("");
  const [authorNotes, setAuthorNotes] = useState("");
  const [preserveNotes, setPreserveNotes] = useState("");
  const [intensity, setIntensity] = useState<RevisionIntensity>("deep");
  const [length, setLength] = useState<RevisionLength>("similar");
  const [useDiagnosis, setUseDiagnosis] = useState(true);
  const [selectedSceneIds, setSelectedSceneIds] = useState<string[]>([]);
  const [reviewState, setReviewState] = useState<ChapterReviewState | null>(null);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [rewriteBusy, setRewriteBusy] = useState(false);
  const [rewriteProgress, setRewriteProgress] = useState("");
  const [rewriteError, setRewriteError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [notice, setNotice] = useState("");
  const [proposals, setProposals] = useState<ProposedScene[]>([]);
  const [proposalsHydrated, setProposalsHydrated] = useState(false);
  const [applying, setApplying] = useState(false);
  const [restoringSceneId, setRestoringSceneId] = useState<string | null>(null);
  const stopRef = useRef(false);
  const busyRef = useRef(false);

  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    const requestedChapterId = new URLSearchParams(window.location.search).get("chapter") || "";
    getProject(params.id).then((value) => {
      if (!value) {
        setProject(null);
        return;
      }
      setProject(value);
      setProposals(loadSessionProposals(value.id).map((proposal) => ({ ...proposal, stale: proposal.stale || isProposalStale(value, proposal) })));
      setProposalsHydrated(true);
      const requestedChapter = value.chapters.find((chapter) => chapter.id === requestedChapterId);
      const firstWrittenChapter = value.chapters.find((chapter) => chapter.scenes.some((scene) => scene.text?.trim()));
      const firstChapter = requestedChapter || firstWrittenChapter || value.chapters[0];
      if (firstChapter) {
        setChapterId(firstChapter.id);
        setSelectedSceneIds(firstChapter.scenes.filter((scene) => scene.text?.trim()).map((scene) => scene.id));
      }
    }).finally(() => setLoaded(true));
  }, [params.id]);

  useEffect(() => {
    if (!project || !proposalsHydrated) return;
    const pending = proposals.filter((proposal) => !proposal.applied);
    try {
      if (pending.length) sessionStorage.setItem("atelier-revision-proposals:" + project.id, JSON.stringify(pending));
      else sessionStorage.removeItem("atelier-revision-proposals:" + project.id);
    } catch {
      // The proposal remains available in page memory even when session storage is unavailable.
    }
  }, [project?.id, proposals, proposalsHydrated]);

  const chapter = useMemo(
    () => project?.chapters.find((item) => item.id === chapterId) || null,
    [project, chapterId],
  );

  const writtenScenes = useMemo(
    () => (chapter?.scenes || []).filter((scene) => scene.text?.trim()),
    [chapter],
  );

  const chapterWordCount = useMemo(
    () => writtenScenes.reduce((sum, scene) => sum + wordCount(scene.text), 0),
    [writtenScenes],
  );

  const currentReview = reviewState?.chapterId === chapterId ? reviewState.report : null;
  const currentProposals = proposals.filter((item) => item.chapterId === chapterId && !item.applied);
  const selectedProposals = currentProposals.filter((item) => item.selected && !item.stale);
  const appliedProposals = proposals.filter((item) => item.chapterId === chapterId && item.applied);
  const selectedWrittenCount = writtenScenes.filter((scene) => selectedSceneIds.includes(scene.id)).length;
  const chapterAnnotations = (chapter?.scenes || []).flatMap((scene) =>
    (scene.annotations || []).filter((annotation) => annotation.status !== "applied").map((annotation) => ({
      chapterId: chapter!.id,
      sceneId: scene.id,
      sceneTitle: scene.title,
      annotation,
      resolvable: annotation.status === "open" && Boolean(resolveAnnotationRange(scene.text || "", annotation)),
    })),
  );
  const pendingAnnotationCount = chapterAnnotations.filter((item) => item.annotation.status === "open" && item.resolvable).length;
  const unresolvedAnnotationCount = chapterAnnotations.filter((item) => !item.resolvable).length;

  function changeChapter(nextChapterId: string) {
    const nextChapter = project?.chapters.find((item) => item.id === nextChapterId);
    setChapterId(nextChapterId);
    setSelectedSceneIds(nextChapter?.scenes.filter((scene) => scene.text?.trim()).map((scene) => scene.id) || []);
    setReviewState(null);
    setAuthorNotes("");
    setPreserveNotes("");
    setUseDiagnosis(true);
    setNotice("");
    setRewriteError("");
    setSaveError("");
  }

  function toggleScene(sceneId: string, checked: boolean) {
    setSelectedSceneIds((current) => checked
      ? [...current, sceneId]
      : current.filter((id) => id !== sceneId));
  }

  async function analyzeChapter() {
    if (!project || !chapter || reviewBusy || rewriteBusy) return;
    if (!writtenScenes.length) {
      setSaveError(tr("Ce chapitre ne contient pas encore de scène rédigée à analyser.", "This chapter has no written scene to review yet.", "В этой главе пока нет написанных сцен для анализа."));
      return;
    }
    setReviewBusy(true);
    setSaveError("");
    setNotice("");
    try {
      const response = await fetch("/api/ai/review-chapter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project: compactProjectContext(project, chapter.id), chapterId: chapter.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "CHAPTER_REVIEW_FAILED");
      setReviewState({
        chapterId: chapter.id,
        report: data.review as ReviewReport,
        inputTruncated: Boolean(data.inputTruncated),
      });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "CHAPTER_REVIEW_FAILED");
    } finally {
      setReviewBusy(false);
    }
  }

  async function prepareRewrite(targetIds = selectedSceneIds) {
    if (!project || !chapter || busyRef.current || !targetIds.length) return;
    if (targetIds.some((sceneId) => !chapter.scenes.find((scene) => scene.id === sceneId)?.text.trim())) {
      setRewriteError(tr("Seules les scènes contenant déjà du texte peuvent être réécrites.", "Only scenes that already contain text can be rewritten.", "Переписывать можно только сцены с уже написанным текстом."));
      return;
    }
    const replacingIds = targetIds.filter((sceneId) => currentProposals.some((item) => item.sceneId === sceneId));
    if (replacingIds.length && !window.confirm(tr(
      "Une proposition existe déjà pour au moins une de ces scènes. La nouvelle proposition remplacera l'ancienne, sans toucher au texte original. Continuer ?",
      "A proposal already exists for at least one selected scene. The new proposal will replace it without touching the original text. Continue?",
      "Для одной или нескольких выбранных сцен уже есть предложение. Новое предложение заменит его, не затрагивая исходный текст. Продолжить?",
    ))) return;

    busyRef.current = true;
    stopRef.current = false;
    setRewriteBusy(true);
    setRewriteError("");
    setSaveError("");
    setNotice("");

    const baseProject = project;
    const baseChapter = chapter;
    const orderedIds = baseChapter.scenes.filter((scene) => targetIds.includes(scene.id)).map((scene) => scene.id);
    const initialProposals = new Map(
      proposals.filter((item) => item.chapterId === chapter.id && !item.applied).map((item) => [item.sceneId, item]),
    );

    try {
      for (let index = 0; index < orderedIds.length; index += 1) {
        if (stopRef.current) break;
        const sceneId = orderedIds[index];
        const scene = baseChapter.scenes.find((item) => item.id === sceneId);
        if (!scene) continue;

        setRewriteProgress(tr(
          "Réécriture de la scène " + (index + 1) + " / " + orderedIds.length + " : " + scene.title,
          "Rewriting scene " + (index + 1) + " / " + orderedIds.length + ": " + scene.title,
          "Переписывание сцены " + (index + 1) + " / " + orderedIds.length + ": " + scene.title,
        ));

        const contextScenes = baseChapter.scenes.map((item) => {
          const pendingProposal = initialProposals.get(item.id);
          const newProposal = proposals.find((proposal) => proposal.chapterId === chapter.id && proposal.sceneId === item.id && !proposal.applied);
          return {
            id: item.id,
            title: item.title,
            summary: item.summary,
            objective: item.objective,
            text: item.id === sceneId
              ? item.text
              : newProposal?.proposedText || pendingProposal?.proposedText || item.text,
          };
        });

        const response = await fetch("/api/ai/rewrite-chapter-scene", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project: compactProjectContext(baseProject, baseChapter.id),
            chapterId: baseChapter.id,
            sceneId,
            authorNotes,
            preserveNotes,
            intensity,
            length,
            contextScenes,
            editorialReview: useDiagnosis && reviewState?.chapterId === baseChapter.id ? reviewState.report : undefined,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "SCENE_REWRITE_FAILED");
        const proposedText = String(data.text || "").trim();
        if (!proposedText) throw new Error("EMPTY_AI_RESPONSE");

        const proposal: ProposedScene = {
          chapterId: baseChapter.id,
          sceneId,
          title: scene.title,
          originalText: scene.text,
          proposedText,
          selected: true,
          applied: false,
          stale: false,
          source: "full",
        };
        initialProposals.set(sceneId, proposal);
        setProposals((current) => [
          ...current.filter((item) => !(item.chapterId === baseChapter.id && item.sceneId === sceneId && !item.applied)),
          proposal,
        ]);
      }

      if (stopRef.current) {
        setNotice(tr(
          "Réécriture mise en pause. Les propositions déjà obtenues restent disponibles pour comparaison et validation.",
          "Rewrite paused. Proposals already prepared remain available for comparison and approval.",
          "Переписывание приостановлено. Уже подготовленные предложения доступны для сравнения и подтверждения.",
        ));
      } else {
        setNotice(tr(
          "Les propositions sont prêtes. Le texte original n'a pas été modifié.",
          "The proposals are ready. The original text has not been changed.",
          "Предложения готовы. Исходный текст не изменён.",
        ));
      }
    } catch (error) {
      setRewriteError(error instanceof Error ? error.message : "SCENE_REWRITE_FAILED");
      setNotice(tr(
        "Les propositions déjà préparées sont conservées. Tu peux corriger les consignes ou relancer uniquement les scènes restantes.",
        "Proposals already prepared have been kept. You can adjust your instructions or run only the remaining scenes.",
        "Уже подготовленные предложения сохранены. Можно изменить инструкции или запустить только оставшиеся сцены.",
      ));
    } finally {
      setRewriteBusy(false);
      setRewriteProgress("");
      busyRef.current = false;
      stopRef.current = false;
    }
  }

  async function rewriteAnnotatedPassages(targetSceneIds?: string[]) {
    if (!project || !chapter || busyRef.current || !pendingAnnotationCount) return;
    const scenesToRewrite = chapter.scenes.filter((scene) =>
      (!targetSceneIds || targetSceneIds.includes(scene.id)) &&
      (scene.annotations || []).some((annotation) =>
        annotation.status === "open" && Boolean(resolveAnnotationRange(scene.text || "", annotation)),
      ),
    );
    if (!scenesToRewrite.length) return;

    const replacingIds = scenesToRewrite.filter((scene) =>
      currentProposals.some((proposal) => proposal.sceneId === scene.id),
    );
    if (replacingIds.length && !window.confirm(tr(
      "Une proposition existe déjà pour certaines scènes annotées. Les nouvelles propositions remplaceront les anciennes, sans modifier le texte original. Continuer ?",
      "Some annotated scenes already have proposals. New proposals will replace them without changing the original text. Continue?",
      "Для некоторых сцен с заметками уже есть предложения. Новые предложения заменят их, не изменяя исходный текст. Продолжить?",
    ))) return;

    busyRef.current = true;
    setRewriteBusy(true);
    setRewriteError("");
    setSaveError("");
    setNotice("");
    const baseProject = project;
    const baseChapter = chapter;

    try {
      for (let index = 0; index < scenesToRewrite.length; index += 1) {
        if (stopRef.current) break;
        const scene = scenesToRewrite[index];
        setRewriteProgress(tr(
          "Traitement des notes " + (index + 1) + " / " + scenesToRewrite.length + " : " + scene.title,
          "Rewriting annotated passages " + (index + 1) + " / " + scenesToRewrite.length + ": " + scene.title,
          "Обработка заметок " + (index + 1) + " / " + scenesToRewrite.length + ": " + scene.title,
        ));

        const response = await fetch("/api/ai/rewrite-annotations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            project: compactProjectContext(baseProject, baseChapter.id),
            chapterId: baseChapter.id,
            sceneId: scene.id,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          if (data.error === "ANNOTATION_ANCHOR_UNRESOLVED") {
            throw new Error(tr(
              "Un passage annoté a changé et ne peut plus être retrouvé avec certitude. Ouvre sa note dans le Studio, puis sélectionne à nouveau le passage.",
              "An annotated passage has changed and can no longer be located safely. Open its note in the Studio and select the passage again.",
              "Аннотированный фрагмент изменился и не может быть найден однозначно. Откройте заметку в Студии и выделите фрагмент заново.",
            ));
          }
          if (data.error === "ANNOTATIONS_OVERLAP") {
            throw new Error(tr(
              "Deux notes concernent des passages qui se chevauchent. Sépare les sélections dans le Studio avant de relancer le traitement.",
              "Two notes overlap. Separate their selections in the Studio before running the rewrite again.",
              "Две заметки относятся к пересекающимся фрагментам. Разделите выделения в Студии и повторите обработку.",
            ));
          }
          if (data.error === "ANNOTATION_REWRITE_INCOMPLETE") {
            throw new Error(tr(
              "L'IA n'a pas fourni une proposition complète pour toutes les notes. Le texte original est intact ; tu peux relancer le traitement.",
              "The AI did not return a complete proposal for every note. The original text is intact; you can run the process again.",
              "ИИ не подготовил полное предложение для всех заметок. Исходный текст не изменён; можно повторить обработку.",
            ));
          }
          throw new Error(data.message || data.error || "ANNOTATED_REWRITE_FAILED");
        }
        const proposedText = String(data.text || "").trim();
        const annotationIds = Array.isArray(data.annotationIds) ? data.annotationIds.filter((id: unknown): id is string => typeof id === "string") : [];
        const annotationSnapshot = Array.isArray(data.annotationSnapshot)
          ? data.annotationSnapshot.filter((item: unknown): item is { id: string; quote: string; note: string } =>
              Boolean(item && typeof item === "object"
                && typeof (item as { id?: unknown }).id === "string"
                && typeof (item as { quote?: unknown }).quote === "string"
                && typeof (item as { note?: unknown }).note === "string"))
          : [];
        if (!proposedText || !annotationIds.length || annotationSnapshot.length !== annotationIds.length) throw new Error("ANNOTATED_REWRITE_INCOMPLETE");

        const proposal: ProposedScene = {
          chapterId: baseChapter.id,
          sceneId: scene.id,
          title: scene.title,
          originalText: scene.text,
          proposedText,
          selected: true,
          applied: false,
          stale: false,
          source: "annotations",
          annotationIds,
          annotationSnapshot,
        };
        setProposals((current) => [
          ...current.filter((item) => !(item.chapterId === baseChapter.id && item.sceneId === scene.id && !item.applied)),
          proposal,
        ]);
      }

      setNotice(stopRef.current
        ? tr("Traitement interrompu. Les propositions déjà préparées restent disponibles.", "Processing paused. Proposals already prepared remain available.", "Обработка приостановлена. Подготовленные предложения сохранены.")
        : tr("Toutes les propositions liées aux notes sont prêtes. Seuls les extraits annotés ont été modifiés dans les propositions ; le texte original reste intact.", "All note-based proposals are ready. Only annotated passages were changed in the proposals; the original text remains untouched.", "Все предложения по заметкам готовы. В предложениях изменены только отмеченные фрагменты; исходный текст не затронут."));
    } catch (error) {
      setRewriteError(error instanceof Error ? error.message : "ANNOTATED_REWRITE_FAILED");
      setNotice(tr(
        "Les propositions déjà préparées sont conservées. Corrige les notes concernées puis relance le traitement.",
        "Proposals already prepared have been kept. Fix the affected notes and run the process again.",
        "Уже подготовленные предложения сохранены. Исправьте проблемные заметки и запустите обработку снова.",
      ));
    } finally {
      setRewriteBusy(false);
      setRewriteProgress("");
      busyRef.current = false;
      stopRef.current = false;
    }
  }

  function rejectProposal(sceneId: string) {
    const rejected = currentProposals.find((proposal) => proposal.sceneId === sceneId);
    if (!rejected) return;
    setProposals((current) => current.filter((proposal) =>
      !(proposal.chapterId === chapterId && proposal.sceneId === sceneId && !proposal.applied),
    ));
    setNotice(tr(
      "Proposition refusée. Le texte original est conservé et les notes restent disponibles.",
      "Proposal dismissed. The original text is preserved and the notes remain available.",
      "Предложение отклонено. Исходный текст сохранён, заметки остаются доступными.",
    ));
  }

  function requestStopRewrite() {
    stopRef.current = true;
    setRewriteProgress(tr(
      "Arrêt demandé : la scène en cours sera terminée avant la pause.",
      "Stop requested: the current scene will finish before pausing.",
      "Запрошена остановка: текущая сцена будет завершена перед паузой.",
    ));
  }

  function toggleProposal(sceneId: string, checked: boolean) {
    setProposals((current) => current.map((item) =>
      item.chapterId === chapterId && item.sceneId === sceneId && !item.applied
        ? { ...item, selected: checked }
        : item,
    ));
  }

  async function applyProposals(sceneIds = selectedProposals.map((item) => item.sceneId)) {
    if (!project || !sceneIds.length || applying) return;
    setApplying(true);
    setSaveError("");
    setNotice("");
    try {
      const chosen = currentProposals.filter((item) => sceneIds.includes(item.sceneId) && (item.selected || sceneIds.length === 1) && !item.stale);
      if (!chosen.length) return;

      // Re-read IndexedDB immediately before applying. This prevents a stale
      // revision page from overwriting an edit made in another tab.
      const latestProject = await getProject(project.id);
      if (!latestProject) throw new Error("PROJECT_NOT_FOUND");
      const latestChapter = latestProject.chapters.find((item) => item.id === chapterId);
      if (!latestChapter) throw new Error("CHAPTER_NOT_FOUND");

      const staleIds = chosen.filter((proposal) => {
        const currentScene = latestChapter.scenes.find((scene) => scene.id === proposal.sceneId);
        if (!currentScene || currentScene.text !== proposal.originalText) return true;
        if (proposal.source === "annotations") {
          return (proposal.annotationSnapshot || []).some((snapshot) => {
            const currentAnnotation = (currentScene.annotations || []).find((annotation) => annotation.id === snapshot.id);
            return !currentAnnotation
              || currentAnnotation.status !== "open"
              || currentAnnotation.quote !== snapshot.quote
              || currentAnnotation.note !== snapshot.note;
          });
        }
        return false;
      }).map((item) => item.sceneId);
      const validIds = chosen.filter((proposal) => !staleIds.includes(proposal.sceneId)).map((item) => item.sceneId);
      const timestamp = new Date().toISOString();

      if (!validIds.length) {
        setProject(latestProject);
        setProposals((current) => current.map((item) => staleIds.includes(item.sceneId) && item.chapterId === chapterId ? { ...item, stale: true, selected: false } : item));
        setSaveError(tr(
          "Aucune proposition n'a été appliquée : le texte ou les notes ont changé depuis la génération. Relance le traitement pour cette scène.",
          "Nothing was applied: the text or author notes changed after generation. Run the process again for that scene.",
          "Предложения не применены: текст или заметки изменились после генерации. Запустите обработку этой сцены снова.",
        ));
        return;
      }

      const updatedChapters = latestProject.chapters.map((item) => item.id !== latestChapter.id ? item : {
        ...item,
        status: "draft" as const,
        scenes: item.scenes.map((scene) => {
          const proposal = chosen.find((candidate) => candidate.sceneId === scene.id && validIds.includes(candidate.sceneId));
          if (!proposal) return scene;
          const annotationIds = proposal.annotationIds || [];
          const annotationNotes = (scene.annotations || [])
            .filter((annotation) => annotationIds.includes(annotation.id))
            .map((annotation) => "• " + annotation.quote + " — " + annotation.note)
            .join("\\n");
          const revision: SceneRevision = {
            id: crypto.randomUUID(),
            createdAt: timestamp,
            originalText: scene.text,
            revisedText: proposal.proposedText,
            authorNotes: proposal.source === "annotations" ? annotationNotes : authorNotes,
            preserveNotes: proposal.source === "annotations"
              ? "All text outside the annotated passages was preserved exactly."
              : preserveNotes,
            intensity,
            length,
            action: proposal.source === "annotations" ? "annotation" : "rewrite",
            appliedAnnotationIds: annotationIds,
            annotationState: (scene.annotations || []).map((annotation) => ({
              id: annotation.id,
              start: annotation.start,
              end: annotation.end,
              status: annotation.status,
            })),
          };
          return {
            ...scene,
            text: proposal.proposedText,
            status: "draft" as const,
            wordCount: wordCount(proposal.proposedText),
            annotations: proposal.source === "annotations"
              ? relocateTextAnnotations(scene.text, proposal.proposedText, scene.annotations || []).map((annotation) =>
                  annotationIds.includes(annotation.id)
                    ? { ...annotation, status: "applied" as const }
                    : annotation,
                )
              : relocateTextAnnotations(scene.text, proposal.proposedText, scene.annotations || []),
            revisionHistory: [...(scene.revisionHistory || []), revision].slice(-5),
          };
        }),
      });

      const sceneText = updatedChapters.flatMap((item) => item.scenes).map((scene) => scene.text || "").join(" ");
      const wordTotal = [latestProject.manuscript || "", sceneText].join(" ").trim().split(/\\s+/).filter(Boolean).length;
      const updated: BookProject = {
        ...latestProject,
        chapters: updatedChapters,
        wordCount: wordTotal,
        status: "editing",
        updatedAt: timestamp,
      };
      await saveProject(updated);
      setProject(updated);
      setProposals((current) => current.map((item) => validIds.includes(item.sceneId) && item.chapterId === latestChapter.id
        ? { ...item, applied: true, selected: false }
        : staleIds.includes(item.sceneId) && item.chapterId === latestChapter.id
          ? { ...item, stale: true, selected: false }
          : item));
      setReviewState(null);
      setNotice(tr(
        validIds.length + " scène(s) enregistrée(s). Les versions précédentes sont conservées dans l'historique de chaque scène.",
        validIds.length + " scene(s) saved. Previous versions are preserved in each scene's history.",
        "Сохранено сцен: " + validIds.length + ". Предыдущие версии сохранены в истории каждой сцены.",
      ));
      if (staleIds.length) {
        setSaveError(tr(
          staleIds.length + " proposition(s) ignorée(s), car le texte source ne correspondait plus.",
          staleIds.length + " proposal(s) skipped because the source text no longer matched.",
          "Пропущено предложений: " + staleIds.length + ", поскольку исходный текст больше не совпадал.",
        ));
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "REVISION_SAVE_FAILED");
    } finally {
      setApplying(false);
    }
  }

  async function restorePreviousVersion(sceneId: string, revision: SceneRevision) {
    if (!project || restoringSceneId) return;
    if (!window.confirm(tr(
      "Restaurer le texte qui précédait cette révision ? Le texte actuel sera lui aussi conservé dans l'historique.",
      "Restore the text that existed before this revision? The current text will also be preserved in history.",
      "Восстановить текст, который был до этой редакции? Текущий текст также будет сохранён в истории.",
    ))) return;

    setRestoringSceneId(sceneId);
    setSaveError("");
    try {
      const latestProject = await getProject(project.id);
      if (!latestProject) throw new Error("PROJECT_NOT_FOUND");
      const latestChapter = latestProject.chapters.find((item) => item.id === chapterId);
      if (!latestChapter) throw new Error("CHAPTER_NOT_FOUND");
      const scene = latestChapter.scenes.find((item) => item.id === sceneId);
      const latestRevision = scene?.revisionHistory?.find((item) => item.id === revision.id);
      if (!scene || !latestRevision) throw new Error("REVISION_NOT_FOUND");

      const timestamp = new Date().toISOString();
      const historyEntry: SceneRevision = {
        id: crypto.randomUUID(),
        createdAt: timestamp,
        originalText: scene.text,
        revisedText: latestRevision.originalText,
        authorNotes: tr("Restauration de la version précédente.", "Restored previous version.", "Восстановлена предыдущая версия."),
        preserveNotes: "",
        intensity: "light",
        length: "similar",
        action: "restore",
        appliedAnnotationIds: [],
        annotationState: (scene.annotations || []).map((annotation) => ({
          id: annotation.id,
          start: annotation.start,
          end: annotation.end,
          status: annotation.status,
        })),
      };
      const updatedChapters = latestProject.chapters.map((item) => item.id !== latestChapter.id ? item : {
        ...item,
        scenes: item.scenes.map((currentScene) => currentScene.id !== sceneId ? currentScene : {
          ...currentScene,
          text: latestRevision.originalText,
          status: "draft" as const,
          wordCount: wordCount(latestRevision.originalText),
          annotations: relocateTextAnnotations(
            currentScene.text,
            latestRevision.originalText,
            (currentScene.annotations || []).map((annotation) => {
              const savedState = latestRevision.annotationState?.find((item) => item.id === annotation.id);
              if (savedState) {
                return {
                  ...annotation,
                  start: savedState.start,
                  end: savedState.end,
                  status: savedState.status,
                };
              }
              return {
                ...annotation,
                start: -1,
                end: -1,
                status: (latestRevision.appliedAnnotationIds || []).includes(annotation.id) ? "open" as const : annotation.status,
              };
            }),
          ),
          revisionHistory: [...(currentScene.revisionHistory || []), historyEntry].slice(-5),
        }),
      });
      const allText = updatedChapters.flatMap((item) => item.scenes).map((item) => item.text || "").join(" ");
      const updated: BookProject = {
        ...latestProject,
        chapters: updatedChapters,
        wordCount: [latestProject.manuscript || "", allText].join(" ").trim().split(/\\s+/).filter(Boolean).length,
        updatedAt: timestamp,
      };
      await saveProject(updated);
      setProject(updated);
      setReviewState(null);
      setProposals((current) => current.map((item) => item.sceneId === sceneId && item.chapterId === chapterId && !item.applied
        ? { ...item, stale: true, selected: false }
        : item));
      setNotice(tr("Version précédente restaurée. Le texte remplacé reste dans l'historique.", "Previous version restored. The replaced text remains in history.", "Предыдущая версия восстановлена. Заменённый текст остался в истории."));
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "RESTORE_FAILED");
    } finally {
      setRestoringSceneId(null);
    }
  }

  function selectAllWritten(checked: boolean) {
    setSelectedSceneIds(checked ? writtenScenes.map((scene) => scene.id) : []);
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  const intensityLabel = {
    light: tr("Retouches ciblées", "Light edits", "Лёгкая редактура"),
    deep: tr("Réécriture approfondie", "Deep rewrite", "Глубокая переработка"),
    bold: tr("Réécriture audacieuse", "Bold rewrite", "Смелая переработка"),
  };
  const lengthLabel = {
    shorter: tr("Plus court", "Shorter", "Короче"),
    similar: tr("Longueur similaire", "Similar length", "Примерно та же длина"),
    longer: tr("Plus développé", "Longer", "Более подробно"),
  };

  return (
    <div className="project-page revision-page">
      <div className="page-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <span className="eyebrow">{project.title}</span>
      </div>
      <ProjectTabs projectId={project.id} />

      <div className="project-page-heading revision-heading">
        <div>
          <div className="eyebrow">{tr("ATELIER ÉDITORIAL", "EDITORIAL WORKSPACE", "РЕДАКТОРСКАЯ МАСТЕРСКАЯ")}</div>
          <h1>{tr("Révision de chapitre", "Chapter revision", "Редактура главы")}</h1>
          <p>{tr("Analyse ton chapitre, explique ce que tu veux changer, puis compare les propositions scène par scène. Rien n'est remplacé sans validation.", "Review your chapter, explain what you want to change, then compare suggestions scene by scene. Nothing is replaced without approval.", "Проанализируйте главу, объясните, что хотите изменить, и сравните предложения по сценам. Ничего не заменяется без подтверждения.")}</p>
        </div>
      </div>

      {!project.chapters.length ? (
        <div className="empty-state">
          <div className="empty-icon"><BookOpen size={24} /></div>
          <h3>{tr("Aucun chapitre à réviser", "No chapter to revise yet", "Пока нет глав для редактирования")}</h3>
          <p>{tr("Commence par créer ton plan et rédiger au moins une scène.", "Create your outline and write at least one scene first.", "Сначала создайте план и напишите хотя бы одну сцену.")}</p>
          <Link className="button button-primary" href={"/projects/" + project.id + "/planning"}>{tr("Ouvrir le plan du roman", "Open story plan", "Открыть план романа")}</Link>
        </div>
      ) : (
        <>
          <section className="revision-chapter-picker">
            <div className="revision-picker-title">
              <div><span>{tr("CHAPITRE À TRAVAILLER", "CHAPTER TO WORK ON", "ГЛАВА ДЛЯ РАБОТЫ")}</span><strong>{chapter ? tr("Chapitre " + chapter.number, "Chapter " + chapter.number, "Глава " + chapter.number) : ""}</strong></div>
              <label>
                <span>{tr("Sélectionner un chapitre", "Select a chapter", "Выберите главу")}</span>
                <select value={chapterId} disabled={reviewBusy || rewriteBusy || applying} onChange={(event) => changeChapter(event.target.value)}>
                  {project.chapters.map((item) => <option key={item.id} value={item.id}>{String(item.number).padStart(2, "0")} · {item.title}</option>)}
                </select>
              </label>
            </div>
            {chapter && (
              <div className="revision-chapter-meta">
                <span><FileText size={14} /> {chapter.scenes.length} {tr("scène(s)", "scene(s)", "сцен")}</span>
                <span><BookOpen size={14} /> {chapterWordCount.toLocaleString()} {tr("mots rédigés", "written words", "написано слов")}</span>
                <span><CheckCircle2 size={14} /> {writtenScenes.length} / {chapter.scenes.length} {tr("scène(s) écrite(s)", "scene(s) written", "сцен написано")}</span>
              </div>
            )}
            {chapter?.summary && <p className="revision-chapter-summary">{chapter.summary}</p>}
            {chapter?.objective && <p className="revision-chapter-objective"><strong>{tr("Objectif du chapitre :", "Chapter objective:", "Цель главы:")}</strong> {chapter.objective}</p>}
          </section>

          {chapter && (
            <>
              <section className="revision-panel">
                <div className="revision-section-heading">
                  <div><span className="eyebrow">{tr("ÉTAPE 1", "STEP 1", "ШАГ 1")}</span><h2>{tr("Ton regard sur le chapitre", "Your view of the chapter", "Ваш взгляд на главу")}</h2></div>
                  <MessageSquareText size={19} />
                </div>
                <p className="revision-help">{tr("Dis à l'IA ce qui fonctionne, ce qui te gêne et l'effet que tu recherches. Tu peux écrire librement, comme tu le ferais à un éditeur.", "Tell the AI what works, what bothers you and the effect you want. Write freely, as you would to an editor.", "Расскажите ИИ, что работает, что мешает и какого эффекта вы хотите. Пишите свободно, как редактору.")}</p>
                <label className="revision-field">
                  <span>{tr("Tes remarques et intentions", "Your feedback and intentions", "Ваши замечания и намерения")}</span>
                  <textarea
                    rows={5}
                    value={authorNotes}
                    disabled={reviewBusy || rewriteBusy || applying}
                    onChange={(event) => setAuthorNotes(event.target.value)}
                    placeholder={tr("Ex. : J'aime la scène d'ouverture, mais Jennifer semble trop passive. Je veux plus de tension, des dialogues plus naturels et une montée en puissance progressive. Le braquage doit rester crédible et ne pas devenir une scène d'action hollywoodienne…", "e.g. I like the opening scene, but Jennifer feels too passive. I want more tension, more natural dialogue and a gradual build-up. Keep the heist believable; don't turn it into a Hollywood action scene…", "Например: Мне нравится начало, но Дженнифер кажется слишком пассивной. Хочу больше напряжения, естественные диалоги и постепенное нарастание событий…")}
                  />
                </label>
                <label className="revision-field">
                  <span>{tr("À préserver absolument (facultatif)", "Must be preserved (optional)", "Обязательно сохранить (необязательно)")}</span>
                  <textarea
                    rows={2}
                    value={preserveNotes}
                    disabled={reviewBusy || rewriteBusy || applying}
                    onChange={(event) => setPreserveNotes(event.target.value)}
                    placeholder={tr("Ex. : La révélation finale, le ton ironique de Jennifer, l'ordre des événements et le dialogue avec Solène.", "e.g. The final reveal, Jennifer's ironic voice, event order and the dialogue with Solène.", "Например: Финальное раскрытие, ироничный тон Дженнифер, порядок событий и диалог с Солен.") }
                  />
                </label>

                {currentReview && (
                  <label className="revision-diagnosis-toggle">
                    <input type="checkbox" checked={useDiagnosis} disabled={reviewBusy || rewriteBusy || applying} onChange={(event) => setUseDiagnosis(event.target.checked)} />
                    <span>{tr("Tenir compte du diagnostic éditorial dans la réécriture", "Use the editorial diagnosis when rewriting", "Учитывать редакторский разбор при переписывании")}</span>
                  </label>
                )}
                <div className="revision-options">
                  <label>
                    <span>{tr("Intensité de la révision", "Revision intensity", "Глубина переработки")}</span>
                    <select value={intensity} disabled={reviewBusy || rewriteBusy || applying} onChange={(event) => setIntensity(event.target.value as RevisionIntensity)}>
                      <option value="light">{intensityLabel.light}</option>
                      <option value="deep">{intensityLabel.deep}</option>
                      <option value="bold">{intensityLabel.bold}</option>
                    </select>
                  </label>
                  <label>
                    <span>{tr("Longueur souhaitée", "Target length", "Желаемый объём")}</span>
                    <select value={length} disabled={reviewBusy || rewriteBusy || applying} onChange={(event) => setLength(event.target.value as RevisionLength)}>
                      <option value="shorter">{lengthLabel.shorter}</option>
                      <option value="similar">{lengthLabel.similar}</option>
                      <option value="longer">{lengthLabel.longer}</option>
                    </select>
                  </label>
                </div>
                <div className="revision-controls">
                  <button className="button button-secondary" onClick={analyzeChapter} disabled={reviewBusy || rewriteBusy || !writtenScenes.length}>
                    {reviewBusy ? <LoaderCircle size={15} className="spin" /> : <Search size={15} />}
                    {reviewBusy ? tr("Analyse du chapitre…", "Reviewing chapter…", "Анализ главы…") : tr("Analyser le chapitre", "Review chapter", "Анализировать главу")}
                  </button>
                  <button className="button button-ai" onClick={() => prepareRewrite()} disabled={reviewBusy || rewriteBusy || !selectedSceneIds.length}>
                    {rewriteBusy ? <LoaderCircle size={15} className="spin" /> : <WandSparkles size={15} />}
                    {rewriteBusy ? tr("Réécriture en cours…", "Rewriting…", "Переписывание…") : tr("Préparer la réécriture", "Prepare rewrite", "Подготовить переписывание")}
                  </button>
                  {rewriteBusy && <button className="button button-ghost" onClick={requestStopRewrite}><X size={14} /> {tr("Pause après la scène", "Pause after this scene", "Пауза после сцены")}</button>}
                </div>
                {rewriteProgress && <div className="revision-progress"><LoaderCircle size={15} className="spin" />{rewriteProgress}<span>{tr("Les propositions sont créées une par une et ne remplacent pas le texte original.", "Proposals are prepared one at a time and never replace the original text.", "Предложения создаются по одному и не заменяют исходный текст.")}</span></div>}
              </section>

              {reviewBusy && <div className="revision-loading"><LoaderCircle size={17} className="spin" /> {tr("Lecture du chapitre et de son contexte narratif…", "Reading the chapter and its narrative context…", "Чтение главы и её сюжетного контекста…")}</div>}
              {rewriteError && <div className="message message-error">{rewriteError}</div>}
              {saveError && <div className="message message-error">{saveError}</div>}
              {notice && <div className="message message-success">{notice}</div>}

              {currentReview && (
                <section className="revision-panel revision-report">
                  <div className="revision-section-heading">
                    <div><span className="eyebrow">{tr("ÉTAPE 2", "STEP 2", "ШАГ 2")}</span><h2>{tr("Diagnostic éditorial", "Editorial assessment", "Редакторский разбор")}</h2></div>
                    <ShieldCheck size={20} />
                  </div>
                  {reviewState?.inputTruncated && <div className="revision-warning">{tr("Le chapitre dépasse la taille analysée en une seule requête. L'IA a reçu les premières parties du texte et les informations structurelles de toutes les scènes.", "The chapter exceeds the amount that can be reviewed in one request. The AI received the opening text and the structural information for all scenes.", "Глава превышает объём одной проверки. ИИ получил начальные части текста и структурную информацию обо всех сценах.")}</div>}
                  <div className="revision-assessment">{currentReview.overallAssessment}</div>
                  <div className="revision-report-grid">
                    <div className="revision-report-block">
                      <h3><CheckCircle2 size={15} /> {tr("Ce qui fonctionne", "What works", "Что работает")}</h3>
                      {currentReview.strengths.length ? <ul>{currentReview.strengths.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p>{tr("Aucun point fort détaillé n'a été remonté.", "No specific strengths were identified.", "Конкретные сильные стороны не указаны.")}</p>}
                    </div>
                    <div className="revision-report-block">
                      <h3><AlertTriangle size={15} /> {tr("Points à travailler", "Areas to improve", "Что улучшить")}</h3>
                      {currentReview.issues.length ? currentReview.issues.map((issue, index) => (
                        <article className={"revision-issue severity-" + issue.severity} key={index}>
                          <div className="revision-issue-label"><span>{issue.category}</span><strong>{issue.severity === "priority" ? tr("Prioritaire", "Priority", "Приоритет") : issue.severity === "optional" ? tr("Optionnel", "Optional", "Необязательно") : tr("À considérer", "Consider", "Рассмотреть")}</strong></div>
                          <h4>{issue.title}</h4>
                          {issue.evidence && <blockquote>{issue.evidence}</blockquote>}
                          <p>{issue.analysis}</p>
                          <small>{tr("Piste :", "Direction:", "Направление:")} {issue.suggestion}</small>
                        </article>
                      )) : <p>{tr("Aucun problème précis n'a été identifié. L'IA recommande de préserver les éléments qui fonctionnent.", "No specific problem was identified. The AI recommends preserving what already works.", "Конкретных проблем не выявлено. ИИ рекомендует сохранить удачные элементы.")}</p>}
                    </div>
                  </div>
                  {currentReview.continuityChecks.length > 0 && (
                    <div className="revision-report-block">
                      <h3><AlertCircle size={15} /> {tr("Continuité à vérifier", "Continuity checks", "Проверка непрерывности")}</h3>
                      <ul>{currentReview.continuityChecks.map((item, index) => <li key={index}>{item}</li>)}</ul>
                    </div>
                  )}
                  {currentReview.revisionPriorities.length > 0 && (
                    <div className="revision-priorities">
                      <strong>{tr("Ordre de révision conseillé", "Suggested revision order", "Рекомендуемый порядок правок")}</strong>
                      <ol>{currentReview.revisionPriorities.map((item, index) => <li key={index}>{item}</li>)}</ol>
                    </div>
                  )}
                  <p className="revision-report-note">{tr("Ce diagnostic est un avis éditorial, pas une vérité absolue. Tu peux garder un choix stylistique même si l'IA le déconseille.", "This assessment is editorial advice, not an absolute truth. You can keep a stylistic choice even if the AI recommends against it.", "Этот разбор — редакторское мнение, а не абсолютная истина. Вы можете сохранить стилистическое решение, даже если ИИ советует обратное.")}</p>
                </section>
              )}

              <section className="revision-panel revision-annotations-panel">
                <div className="revision-section-heading">
                  <div><span className="eyebrow">{tr("ÉTAPE 3 · COMMENTAIRES CIBLÉS", "STEP 3 · TARGETED COMMENTS", "ШАГ 3 · ТОЧЕЧНЫЕ ЗАМЕТКИ")}</span><h2>{tr("Notes sur les passages", "Passage notes", "Заметки к фрагментам")}</h2></div>
                  <MessageSquareText size={19} />
                </div>
                <p className="revision-help">{tr("Ces notes viennent directement de tes sélections dans le Studio. L'IA traite uniquement les extraits annotés ; le reste de chaque scène est conservé à l'identique.", "These notes come directly from your selections in the Studio. The AI only edits annotated excerpts; all other text in each scene stays exactly as it is.", "Эти заметки созданы для выделенных фрагментов в Студии. ИИ изменяет только отмеченные отрывки; остальной текст каждой сцены сохраняется без изменений.")}</p>
                <div className="revision-annotation-summary">
                  <div><strong>{pendingAnnotationCount}</strong><span>{tr("passage(s) prêt(s) à traiter", "passage(s) ready to process", "фрагментов готовы к обработке")}</span></div>
                  <div><strong>{unresolvedAnnotationCount}</strong><span>{tr("note(s) à retrouver", "note(s) to relocate", "заметок нужно найти заново")}</span></div>
                  <button className="button button-ai" onClick={() => rewriteAnnotatedPassages()} disabled={!pendingAnnotationCount || rewriteBusy || applying || reviewBusy}>
                    {rewriteBusy ? <LoaderCircle size={14} className="spin"/> : <WandSparkles size={14}/>}
                    {tr("Traiter toutes les notes du chapitre", "Rewrite all annotated passages", "Обработать все заметки главы")}
                  </button>
                </div>
                {chapterAnnotations.length ? (
                  <div className="revision-annotation-list">
                    {chapterAnnotations.map(({ sceneId, sceneTitle, annotation, resolvable }) => (
                      <article className={"revision-annotation-card " + (resolvable ? "" : "is-unresolved")} key={annotation.id}>
                        <div className="revision-annotation-top">
                          <span>{sceneTitle}</span>
                          <strong>{resolvable ? tr("Ancrage retrouvé", "Passage located", "Фрагмент найден") : tr("À retrouver", "Needs relocation", "Нужно найти")}</strong>
                        </div>
                        <blockquote>{annotation.quote}</blockquote>
                        <p>{annotation.note}</p>
                        <div className="revision-annotation-actions">
                          <span>{tr("Note d'auteur", "Author note", "Заметка автора")}</span>
                          <Link href={"/projects/" + project.id + "?scene=" + sceneId}>{tr("Ouvrir dans le Studio", "Open in Studio", "Открыть в Студии")}</Link>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="revision-no-annotations">
                    <MessageSquareText size={20}/>
                    <p>{tr("Aucune note en attente dans ce chapitre. Dans le Studio, sélectionne une phrase ou un paragraphe, puis ajoute une note.", "No pending notes in this chapter. In the Studio, select a sentence or paragraph, then add a note.", "В этой главе нет ожидающих заметок. В Студии выделите предложение или абзац и добавьте заметку.")}</p>
                    {chapter.scenes[0] && <Link className="text-link" href={"/projects/" + project.id + "?scene=" + chapter.scenes[0].id}>{tr("Ouvrir le Studio", "Open Studio", "Открыть Студию")}</Link>}
                  </div>
                )}
                {unresolvedAnnotationCount > 0 && <div className="revision-warning">{tr("Certaines notes ne sont plus attachées à un passage identifiable. Ouvre la scène concernée dans le Studio, retrouve le passage, puis réenregistre la note. Elles ne seront jamais appliquées à un texte approximatif.", "Some notes are no longer attached to an identifiable passage. Open the scene in the Studio, select the passage again and save the note. They will never be applied to an approximate match.", "Некоторые заметки больше не привязаны к определённому фрагменту. Откройте сцену в Студии, выделите фрагмент заново и сохраните заметку. Они никогда не будут применены к приблизительно совпадающему тексту.")}</div>}
              </section>

              <section className="revision-panel">
                <div className="revision-section-heading">
                  <div><span className="eyebrow">{tr("ÉTAPE 4", "STEP 4", "ШАГ 4")}</span><h2>{tr("Choisir les scènes à retravailler", "Choose scenes to revise", "Выберите сцены для переработки")}</h2></div>
                  <FileText size={19} />
                </div>
                <div className="revision-scene-selection-bar">
                  <span>{selectedWrittenCount} / {writtenScenes.length} {tr("scène(s) sélectionnée(s)", "scene(s) selected", "сцен выбрано")}</span>
                  <div>
                    <button type="button" onClick={() => selectAllWritten(true)} disabled={!writtenScenes.length || rewriteBusy || applying}>{tr("Tout sélectionner", "Select all", "Выбрать все")}</button>
                    <button type="button" onClick={() => selectAllWritten(false)} disabled={!writtenScenes.length || rewriteBusy || applying}>{tr("Tout désélectionner", "Clear selection", "Снять выбор")}</button>
                  </div>
                </div>
                {chapter.scenes.map((scene, index) => (
                  <label className={"revision-scene-choice " + (!scene.text?.trim() ? "is-empty" : "")} key={scene.id}>
                    <input
                      type="checkbox"
                      checked={selectedSceneIds.includes(scene.id)}
                      disabled={!scene.text?.trim() || rewriteBusy || applying}
                      onChange={(event) => toggleScene(scene.id, event.target.checked)}
                    />
                    <span className="revision-scene-choice-number">{String(index + 1).padStart(2, "0")}</span>
                    <span className="revision-scene-choice-copy"><strong>{scene.title}</strong><small>{scene.text?.trim() ? wordCount(scene.text).toLocaleString() + " " + tr("mots rédigés", "words written", "слов написано") : tr("Pas encore rédigée", "Not written yet", "Ещё не написана")}</small></span>
                    {proposals.some((item) => item.chapterId === chapter.id && item.sceneId === scene.id && !item.applied) && <span className="revision-proposal-indicator">{tr("Proposition prête", "Proposal ready", "Предложение готово")}</span>}
                  </label>
                ))}
                {!writtenScenes.length && <p className="revision-muted">{tr("Rédige d'abord au moins une scène dans le moteur de rédaction. Tu pourras ensuite la retravailler ici.", "Write at least one scene in the writing engine first. You can then revise it here.", "Сначала напишите хотя бы одну сцену в редакторе. Затем её можно будет переработать здесь.")}</p>}
              </section>

              {(currentProposals.length > 0 || appliedProposals.length > 0) && (
                <section className="revision-panel revision-proposals">
                  <div className="revision-section-heading">
                    <div><span className="eyebrow">{tr("ÉTAPE 5", "STEP 5", "ШАГ 5")}</span><h2>{tr("Comparer les versions", "Compare versions", "Сравните версии")}</h2></div>
                    <Clock3 size={19} />
                  </div>
                  <p className="revision-help">{tr("Chaque proposition est séparée du manuscrit. Coche uniquement les scènes dont tu préfères la nouvelle version.", "Every proposal is separate from the manuscript. Select only the scenes whose new version you prefer.", "Каждое предложение отделено от рукописи. Отметьте только те сцены, в которых новая версия вам больше нравится.")}</p>
                  {currentProposals.map((proposal) => (
                    <article className={"revision-compare-card " + (proposal.stale ? "is-stale" : "")} key={proposal.sceneId}>
                      <div className="revision-compare-heading">
                        <label className="revision-approve-check">
                          <input type="checkbox" checked={proposal.selected} disabled={proposal.stale || applying || rewriteBusy} onChange={(event) => toggleProposal(proposal.sceneId, event.target.checked)} />
                          <strong>{proposal.title}</strong>
                        </label>
                        <span>{proposal.stale
                          ? tr("Source modifiée", "Source changed", "Источник изменён")
                          : proposal.source === "annotations"
                            ? tr("Réécriture ciblée · " + (proposal.annotationIds?.length || 0) + " note(s)", "Targeted rewrite · " + (proposal.annotationIds?.length || 0) + " note(s)", "Точечная правка · " + (proposal.annotationIds?.length || 0) + " заметок")
                            : tr("Réécriture complète", "Full scene rewrite", "Полная переработка сцены")}</span>
                      </div>
                      {proposal.source === "annotations" && (
                        <div className="revision-annotation-applied-preview">
                          <strong>{tr("Consignes prises en compte", "Notes addressed", "Учтённые заметки")}</strong>
                          {(chapter.scenes.find((scene) => scene.id === proposal.sceneId)?.annotations || [])
                            .filter((annotation) => (proposal.annotationIds || []).includes(annotation.id))
                            .map((annotation) => (
                              <div key={annotation.id}>
                                <blockquote>{annotation.quote}</blockquote>
                                <p>{annotation.note}</p>
                              </div>
                            ))}
                        </div>
                      )}
                      {proposal.stale && <p className="revision-stale-note">{tr("Le texte original a changé depuis la génération. Cette proposition ne peut plus être appliquée ; génère-en une nouvelle.", "The original text changed after generation. This proposal cannot be applied; prepare a new one.", "Исходный текст изменился после генерации. Это предложение нельзя применить; создайте новое.")}</p>}
                      <div className="revision-compare-columns">
                        <div className="revision-version original"><div><span>{tr("VERSION ACTUELLE", "CURRENT VERSION", "ТЕКУЩАЯ ВЕРСИЯ")}</span><small>{wordCount(proposal.originalText).toLocaleString()} {tr("mots", "words", "слов")}</small></div><p>{proposal.originalText}</p></div>
                        <div className="revision-version proposed"><div><span>{tr("PROPOSITION DE L'IA", "AI PROPOSAL", "ПРЕДЛОЖЕНИЕ ИИ")}</span><small>{wordCount(proposal.proposedText).toLocaleString()} {tr("mots", "words", "слов")}</small></div><p>{proposal.proposedText}</p></div>
                      </div>
                      <div className="revision-scene-actions">
                        <button className="button button-secondary" onClick={() => proposal.source === "annotations" ? rewriteAnnotatedPassages([proposal.sceneId]) : prepareRewrite([proposal.sceneId])} disabled={rewriteBusy || applying || proposal.stale}>
                          <RefreshIcon/> {proposal.source === "annotations" ? tr("Retraiter les notes", "Reprocess these notes", "Повторить обработку заметок") : tr("Régénérer cette scène", "Rewrite this scene again", "Переписать эту сцену ещё раз")}
                        </button>
                        <button className="button button-primary" onClick={() => applyProposals([proposal.sceneId])} disabled={applying || rewriteBusy || proposal.stale}>
                          <Check size={14}/> {tr("Accepter cette scène", "Accept this scene", "Принять эту сцену")}
                        </button>
                        <button className="button button-ghost" onClick={() => rejectProposal(proposal.sceneId)} disabled={applying || rewriteBusy}>
                          <X size={13}/> {tr("Refuser", "Dismiss", "Отклонить")}
                        </button>
                      </div>
                    </article>
                  ))}
                  {selectedProposals.length > 0 && (
                    <div className="revision-apply-bar">
                      <span>{selectedProposals.length} {tr("scène(s) prête(s) à être enregistrée(s)", "scene(s) ready to save", "сцен готовы к сохранению")}</span>
                      <button className="button button-primary" onClick={() => applyProposals()} disabled={applying || rewriteBusy}>
                        {applying ? <LoaderCircle size={15} className="spin" /> : <Save size={15}/>}
                        {tr("Appliquer les scènes sélectionnées", "Apply selected scenes", "Применить выбранные сцены")}
                      </button>
                    </div>
                  )}
                  {appliedProposals.length > 0 && <p className="revision-applied-note"><CheckCircle2 size={14}/> {appliedProposals.length} {tr("proposition(s) appliquée(s) lors de cette session.", "proposal(s) applied in this session.", "предложений применено в этой сессии.")}</p>}
                </section>
              )}

              <section className="revision-panel revision-history-panel">
                <div className="revision-section-heading">
                  <div><span className="eyebrow">{tr("SÉCURITÉ", "SAFETY NET", "ИСТОРИЯ ВЕРСИЙ")}</span><h2>{tr("Historique des révisions", "Revision history", "История редакций")}</h2></div>
                  <ShieldCheck size={19} />
                </div>
                <p className="revision-help">{tr("Après validation, les cinq dernières versions de chaque scène sont conservées localement. Tu peux revenir au texte qui précédait une réécriture.", "After approval, the last five revisions of each scene are stored locally. You can restore the text that existed before a rewrite.", "После подтверждения последние пять редакций каждой сцены сохраняются локально. Можно восстановить текст до переписывания.")}</p>
                {chapter.scenes.filter((scene) => (scene.revisionHistory || []).length > 0).map((scene) => (
                  <details className="revision-history-scene" key={scene.id}>
                    <summary><strong>{scene.title}</strong><span>{scene.revisionHistory?.length} {tr("version(s)", "version(s)", "версий")}</span></summary>
                    <div className="revision-history-list">
                      {[...(scene.revisionHistory || [])].reverse().map((revision) => (
                        <div className="revision-history-item" key={revision.id}>
                          <div><strong>{revision.action === "restore" ? tr("Restauration", "Restore", "Восстановление") : revision.action === "annotation" ? tr("Réécriture de notes annotées", "Annotated passage rewrite", "Переработка отмеченных фрагментов") : tr("Réécriture acceptée", "Accepted rewrite", "Принятая редакция")}</strong><small>{dateLabel(revision.createdAt, locale)} · {wordCount(revision.revisedText).toLocaleString()} {tr("mots après modification", "words after revision", "слов после редакции")}</small></div>
                          <button className="button button-secondary" onClick={() => restorePreviousVersion(scene.id, revision)} disabled={restoringSceneId !== null || applying || rewriteBusy}>
                            {restoringSceneId === scene.id ? <LoaderCircle size={13} className="spin"/> : <RotateCcw size={13}/>}
                            {tr("Restaurer avant cette modification", "Restore previous text", "Восстановить предыдущий текст")}
                          </button>
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
                {!chapter.scenes.some((scene) => (scene.revisionHistory || []).length > 0) && <p className="revision-muted">{tr("Aucune révision acceptée pour ce chapitre. Les propositions refusées ne modifient pas ton manuscrit.", "No approved revisions for this chapter yet. Dismissed proposals do not change your manuscript.", "Для этой главы ещё нет подтверждённых редакций. Отклонённые предложения не меняют рукопись.")}</p>}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}


function RefreshIcon() {
  return <RotateCcw size={13} />;
}
