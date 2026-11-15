"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronDown, Eye, Languages, LoaderCircle, MessageSquarePlus, Pencil, Save, Sparkles, Trash2, Type, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, SceneAnnotation } from "@/lib/types";
import { relocateTextAnnotations } from "@/lib/text-annotations";

const MANUSCRIPT_KEY = "__manuscript__";

type AnnotationAnchorDraft = { documentId: string; start: number; end: number; quote: string; prefix: string; suffix: string; annotationId?: string };
type TranslationPath = Array<string | number>;
type TranslationUnit = { path: TranslationPath; parts: string[] };

function splitTranslationText(value: string, maxLength = 4400): string[] {
  if (value.length <= maxLength) return [value];
  const chunks: string[] = [];
  let start = 0;
  while (start < value.length) {
    let end = Math.min(start + maxLength, value.length);
    if (end < value.length) {
      const paragraphBreak = value.lastIndexOf("\n\n", end);
      const wordBreak = value.lastIndexOf(" ", end);
      const preferred = paragraphBreak > start + 1800 ? paragraphBreak + 2 : wordBreak > start + 1800 ? wordBreak + 1 : end;
      end = preferred;
    }
    if (end > start && /[\\uD800-\\uDBFF]/.test(value[end - 1])) end -= 1;
    if (end <= start) end = Math.min(start + maxLength, value.length);
    chunks.push(value.slice(start, end));
    start = end;
  }
  return chunks;
}

function buildTranslationUnits(project: BookProject): TranslationUnit[] {
  const units: TranslationUnit[] = [];
  const add = (path: TranslationPath, value: unknown) => {
    if (typeof value !== "string" || !value.trim()) return;
    units.push({ path, parts: splitTranslationText(value) });
  };

  const draftFields = [
    "title", "subtitle", "pitch", "synopsis", "genre", "subgenre", "themes", "tone",
    "pointOfView", "tense", "setting", "era", "targetAudience", "protagonistProfession",
    "centralConflict", "ending", "styleNotes", "originalIdea",
  ];
  for (const field of draftFields) add([field], (project as unknown as Record<string, unknown>)[field]);

  add(["manuscript"], project.manuscript);

  const characterFields = ["role", "profession", "appearance", "personality", "motivation", "fear", "flaw", "secret", "arc", "voice", "notes"];
  project.characters.forEach((character, index) => {
    for (const field of characterFields) add(["characters", index, field], (character as unknown as Record<string, unknown>)[field]);
  });

  const locationFields = ["type", "description", "atmosphere", "history", "rules", "notes"];
  project.locations.forEach((location, index) => {
    for (const field of locationFields) add(["locations", index, field], (location as unknown as Record<string, unknown>)[field]);
  });

  project.chapters.forEach((chapter, chapterIndex) => {
    for (const field of ["title", "summary", "objective", "turningPoint"]) {
      add(["chapters", chapterIndex, field], (chapter as unknown as Record<string, unknown>)[field]);
    }
    chapter.scenes.forEach((scene, sceneIndex) => {
      for (const field of ["title", "summary", "objective", "text"]) {
        add(["chapters", chapterIndex, "scenes", sceneIndex, field], (scene as unknown as Record<string, unknown>)[field]);
      }
    });
  });

  project.plotThreads.forEach((thread, index) => {
    for (const field of ["title", "description", "targetResolution"]) {
      add(["plotThreads", index, field], (thread as unknown as Record<string, unknown>)[field]);
    }
  });

  project.timelineEvents.forEach((event, index) => {
    for (const field of ["label", "description"]) {
      add(["timelineEvents", index, field], (event as unknown as Record<string, unknown>)[field]);
    }
  });

  return units;
}

function setTranslatedValue(root: unknown, path: TranslationPath, value: string) {
  let current = root as Record<string, unknown> | unknown[];
  for (const key of path.slice(0, -1)) {
    const next = Array.isArray(current) ? current[key as number] : current[key as string];
    if (!next || typeof next !== "object") throw new Error("TRANSLATION_PATH_INVALID");
    current = next as Record<string, unknown> | unknown[];
  }
  const last = path[path.length - 1];
  if (Array.isArray(current)) current[last as number] = value;
  else current[last as string] = value;
}

function languageCode(value: string): "fr" | "en" | "ru" {
  const normalized = value.trim().toLowerCase();
  if (normalized.startsWith("en") || normalized.startsWith("анг")) return "en";
  if (normalized.startsWith("ru") || normalized.startsWith("рус")) return "ru";
  return "fr";
}


export default function ProjectStudioPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [view, setView] = useState<"write" | "book">("write");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const [error, setError] = useState("");
  const [instruction, setInstruction] = useState("");
  const [rewriteProposal, setRewriteProposal] = useState<{ start: number; end: number; original: string; text: string; baseText: string; documentId: string } | null>(null);
  const [annotationAnchor, setAnnotationAnchor] = useState<AnnotationAnchorDraft | null>(null);
  const [annotationNote, setAnnotationNote] = useState("");
  const [selectedSceneId, setSelectedSceneId] = useState(MANUSCRIPT_KEY);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationTarget, setTranslationTarget] = useState<"fr" | "en" | "ru">("en");
  const [translationProgress, setTranslationProgress] = useState<{ done: number; total: number } | null>(null);
  const [translationMessage, setTranslationMessage] = useState("");
  const cancelTranslationRef = useRef(false);
  const manuscriptRef = useRef<HTMLTextAreaElement>(null);
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => {
    getProject(params.id).then((value) => {
      if (!value) { setProject(null); return; }
      setProject(value);
      const sourceLanguage = languageCode(value.storyLanguage || "");
      setTranslationTarget(sourceLanguage === "fr" ? "en" : "fr");
      const sceneFromLink = new URLSearchParams(window.location.search).get("scene");
      const linkedScene = sceneFromLink
        ? value.chapters?.flatMap((chapter) => chapter.scenes).find((scene) => scene.id === sceneFromLink)
        : undefined;
      const firstWritten = value.chapters?.flatMap((chapter) => chapter.scenes).find((scene) => scene.text?.trim());
      const firstPlanned = value.chapters?.flatMap((chapter) => chapter.scenes)[0];
      if (linkedScene || firstWritten || firstPlanned) setSelectedSceneId((linkedScene || firstWritten || firstPlanned)!.id);
    }).finally(() => setLoaded(true));
  }, [params.id]);

  const activeChapter = project?.chapters?.find((chapter) => chapter.scenes.some((scene) => scene.id === selectedSceneId));
  const activeScene = activeChapter?.scenes.find((scene) => scene.id === selectedSceneId);
  const activeAnnotations = activeScene?.annotations || [];
  const openAnnotationCount = activeChapter?.scenes.reduce((sum, scene) => sum + (scene.annotations || []).filter((annotation) => annotation.status === "open").length, 0) || 0;
  const currentText = selectedSceneId === MANUSCRIPT_KEY ? (project?.manuscript || "") : (activeScene?.text || "");
  const totalWords = useMemo(() => {
    if (!project) return 0;
    const sceneText = (project.chapters || []).flatMap((chapter) => chapter.scenes).map((scene) => scene.text || "").join(" ");
    return [project.manuscript || "", sceneText].join(" ").trim().split(/\s+/).filter(Boolean).length;
  }, [project]);
  const currentWords = currentText.trim().split(/\s+/).filter(Boolean).length;

  useEffect(() => {
    if (!loaded || saved || !project) return;
    const timer = window.setTimeout(async () => {
      try {
        await saveProject({ ...project, wordCount: totalWords, updatedAt: new Date().toISOString() });
        setSaved(true);
      } catch {
        setError(tr("La sauvegarde automatique a échoué. Cliquez sur Enregistrer.", "Automatic saving failed. Click Save.", "Автосохранение не удалось. Нажмите «Сохранить»."));
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [project, saved, loaded, totalWords, locale]);

  function update<K extends keyof BookProject>(key: K, value: BookProject[K]) {
    setProject((current) => current ? { ...current, [key]: value, updatedAt: new Date().toISOString() } : current);
    setSaved(false);
  }

  function updateCurrentText(text: string) {
    if (!project) return;
    setRewriteProposal(null);
    if (selectedSceneId === MANUSCRIPT_KEY) {
      const annotations = relocateTextAnnotations(project.manuscript || "", text, project.manuscriptAnnotations || []);
      setProject({ ...project, manuscript: text, manuscriptAnnotations: annotations, updatedAt: new Date().toISOString() });
      setSaved(false);
      return;
    }
    const chapters = project.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => scene.id === selectedSceneId ? {
        ...scene,
        text,
        annotations: relocateTextAnnotations(scene.text || "", text, scene.annotations || []),
        status: text.trim() ? "draft" as const : "planned" as const,
        wordCount: text.trim().split(/\s+/).filter(Boolean).length,
      } : scene),
    }));
    update("chapters", chapters);
  }

  function captureAnnotationSelection() {
    const editor = manuscriptRef.current;
    if (!editor || view !== "write" || busy || !activeScene) return;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (end <= start) {
      setAnnotationAnchor(null);
      setAnnotationNote("");
      return;
    }
    const quote = editor.value.slice(start, end);
    if (!quote.trim()) return;
    if (quote.length > 5000) {
      setError(tr("La sélection est trop longue pour une note ciblée (5 000 caractères maximum). Sélectionne un passage plus précis.", "The selection is too long for a targeted note (5,000 characters maximum). Select a more focused passage.", "Выделенный фрагмент слишком длинный для заметки (максимум 5 000 символов). Выберите более короткий фрагмент."));
      setAnnotationAnchor(null);
      return;
    }
    setAnnotationAnchor({
      documentId: selectedSceneId,
      start,
      end,
      quote,
      prefix: editor.value.slice(Math.max(0, start - 120), start),
      suffix: editor.value.slice(end, Math.min(editor.value.length, end + 120)),
    });
    setAnnotationNote("");
  }

  function openAnnotationEditor(annotation: SceneAnnotation) {
    if (!activeScene) return;
    setAnnotationAnchor({
      documentId: selectedSceneId,
      start: annotation.start,
      end: annotation.end,
      quote: annotation.quote,
      prefix: annotation.prefix,
      suffix: annotation.suffix,
      annotationId: annotation.id,
    });
    setAnnotationNote(annotation.note);
    const editor = manuscriptRef.current;
    if (editor) {
      editor.focus();
      editor.setSelectionRange(annotation.start, annotation.end);
    }
  }

  function saveAnnotation() {
    if (!project || !activeScene || !annotationAnchor || !annotationNote.trim()) return;
    if (annotationAnchor.documentId !== selectedSceneId || currentText.slice(annotationAnchor.start, annotationAnchor.end) !== annotationAnchor.quote) {
      setError(tr("Le passage sélectionné a changé. Sélectionne-le à nouveau avant d'enregistrer la note.", "The selected passage has changed. Select it again before saving the note.", "Выбранный фрагмент изменился. Выделите его снова перед сохранением заметки."));
      setAnnotationAnchor(null);
      return;
    }
    const existing = activeScene.annotations || [];
    const replacingExisting = Boolean(annotationAnchor.annotationId);
    const openCount = existing.filter((item) => item.status === "open" && item.id !== annotationAnchor.annotationId).length;
    if (!replacingExisting && openCount >= 12) {
      setError(tr("Limite de 12 notes ouvertes par scène. Traite ou supprime certaines notes avant d'en ajouter d'autres.", "A scene can have up to 12 open notes. Process or remove some before adding more.", "В одной сцене может быть не более 12 открытых заметок. Сначала обработайте или удалите некоторые."));
      return;
    }
    const overlaps = existing.some((item) =>
      item.id !== annotationAnchor.annotationId
      && item.status === "open"
      && annotationAnchor.start < item.end
      && item.start < annotationAnchor.end,
    );
    if (overlaps) {
      setError(tr("Ce passage chevauche une note déjà existante. Choisis un extrait distinct ou modifie la note précédente.", "This passage overlaps an existing note. Select a separate excerpt or edit the existing note.", "Этот фрагмент пересекается с существующей заметкой. Выберите другой отрывок или измените предыдущую заметку."));
      return;
    }
    const annotation: SceneAnnotation = {
      id: annotationAnchor.annotationId || crypto.randomUUID(),
      createdAt: existing.find((item) => item.id === annotationAnchor.annotationId)?.createdAt || new Date().toISOString(),
      start: annotationAnchor.start,
      end: annotationAnchor.end,
      quote: annotationAnchor.quote,
      prefix: annotationAnchor.prefix,
      suffix: annotationAnchor.suffix,
      note: annotationNote.trim(),
      status: "open",
    };
    const annotations = annotationAnchor.annotationId
      ? existing.map((item) => item.id === annotation.id ? annotation : item)
      : [...existing, annotation];
    const chapters = project.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => scene.id === activeScene.id ? { ...scene, annotations } : scene),
    }));
    update("chapters", chapters);
    setAnnotationAnchor(null);
    setAnnotationNote("");
    setError("");
  }

  function removeAnnotation(annotationId: string) {
    if (!project || !activeScene) return;
    const chapters = project.chapters.map((chapter) => ({
      ...chapter,
      scenes: chapter.scenes.map((scene) => scene.id === activeScene.id
        ? { ...scene, annotations: (scene.annotations || []).filter((item) => item.id !== annotationId) }
        : scene),
    }));
    update("chapters", chapters);
    if (annotationAnchor?.annotationId === annotationId) {
      setAnnotationAnchor(null);
      setAnnotationNote("");
    }
  }

  function jumpToAnnotation(annotation: SceneAnnotation) {
    const editor = manuscriptRef.current;
    if (!editor || annotation.status === "orphaned") return;
    editor.focus();
    editor.setSelectionRange(annotation.start, annotation.end);
    setAnnotationAnchor(null);
  }

  async function save() {
    if (!project) return;
    try {
      await saveProject({ ...project, wordCount: totalWords, status: totalWords > 0 ? "writing" : project.status, updatedAt: new Date().toISOString() });
      setSaved(true); setError("");
    } catch {
      setError(tr("Impossible d'enregistrer le manuscrit localement.", "Could not save the manuscript locally.", "Не удалось сохранить рукопись локально."));
    }
  }


  async function translateEntireBook() {
    if (!project || busy) return;
    const targetNames = { fr: "French", en: "English", ru: "Russian" } as const;
    const targetLabels = { fr: "Français", en: "English", ru: "Русский" } as const;
    const units = buildTranslationUnits(project);
    if (!units.length) {
      setTranslationMessage(tr("Ce projet ne contient encore aucun texte à traduire.", "There is no text in this project to translate yet.", "В проекте пока нет текста для перевода."));
      return;
    }

    const tasks = units.flatMap((unit, unitIndex) =>
      unit.parts.map((text, partIndex) => ({ id: `u${unitIndex}-p${partIndex}`, unitIndex, partIndex, text }))
    );
    const batches: typeof tasks[] = [];
    let batch: typeof tasks = [];
    let batchSize = 0;
    for (const task of tasks) {
      if (batch.length >= 8 || batchSize + task.text.length > 8200) {
        if (batch.length) batches.push(batch);
        batch = [];
        batchSize = 0;
      }
      batch.push(task);
      batchSize += task.text.length;
    }
    if (batch.length) batches.push(batch);

    cancelTranslationRef.current = false;
    setBusy(true);
    setError("");
    setTranslationMessage("");
    setTranslationProgress({ done: 0, total: batches.length });

    try {
      const savedOriginal = { ...project, updatedAt: new Date().toISOString() };
      await saveProject(savedOriginal);
      setProject(savedOriginal);
      setSaved(true);

      const translatedParts = new Map<string, string>();
      for (let batchIndex = 0; batchIndex < batches.length; batchIndex += 1) {
        if (cancelTranslationRef.current) throw new Error("TRANSLATION_CANCELLED");
        const currentBatch = batches[batchIndex];
        const response = await fetch("/api/ai/translate-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetLanguage: targetNames[translationTarget],
            context: { title: project.title, genre: project.genre, synopsis: project.synopsis },
            items: currentBatch.map(({ id, text }) => ({ id, text })),
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "TRANSLATION_FAILED");
        if (!Array.isArray(data.items)) throw new Error("TRANSLATION_RESPONSE_INVALID");
        for (const item of data.items as Array<{ id?: string; text?: string }>) {
          if (typeof item.id !== "string" || typeof item.text !== "string") throw new Error("TRANSLATION_RESPONSE_INVALID");
          translatedParts.set(item.id, item.text);
        }
        setTranslationProgress({ done: batchIndex + 1, total: batches.length });
      }

      if (cancelTranslationRef.current) throw new Error("TRANSLATION_CANCELLED");
      const translatedProject = structuredClone(savedOriginal);
      for (let unitIndex = 0; unitIndex < units.length; unitIndex += 1) {
        const translatedText = units[unitIndex].parts.map((_, partIndex) => {
          const part = translatedParts.get(`u${unitIndex}-p${partIndex}`);
          if (typeof part !== "string") throw new Error("TRANSLATION_RESPONSE_INCOMPLETE");
          return part;
        }).join("");
        setTranslatedValue(translatedProject, units[unitIndex].path, translatedText);
      }

      translatedProject.id = crypto.randomUUID();
      translatedProject.createdAt = new Date().toISOString();
      translatedProject.updatedAt = translatedProject.createdAt;
      translatedProject.storyLanguage = targetLabels[translationTarget];
      const sceneText = translatedProject.chapters.flatMap((chapter) => chapter.scenes).map((scene) => scene.text || "").join(" ");
      translatedProject.wordCount = [translatedProject.manuscript || "", sceneText].join(" ").trim().split(/\\s+/).filter(Boolean).length;
      await saveProject(translatedProject);
      setTranslationMessage(tr("Traduction terminée. Ouverture de la copie traduite…", "Translation complete. Opening the translated copy…", "Перевод завершён. Открываем переведённую копию…"));
      router.push(`/projects/${translatedProject.id}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "TRANSLATION_FAILED";
      if (message === "TRANSLATION_CANCELLED") {
        setTranslationMessage(tr("Traduction interrompue. L'original est intact et aucune copie partielle n'a été créée.", "Translation stopped. The original is intact and no partial copy was created.", "Перевод остановлен. Оригинал не изменён, неполная копия не создана."));
      } else if (/AI_KEYS_MISSING|GEMINI_API_KEY_MISSING|GROQ_API_KEY_MISSING/.test(message)) {
        setTranslationMessage(tr("Aucune clé IA valide n'est configurée. Vérifiez .env.local.", "No valid AI key is configured. Check .env.local.", "Не настроен действующий ключ ИИ. Проверьте .env.local."));
      } else if (/429|rate.?limit|quota/i.test(message)) {
        setTranslationMessage(tr("Limite ou quota IA atteint. Réessayez plus tard ; l'original n'a pas été modifié.", "The AI rate limit or quota was reached. Try again later; the original was not changed.", "Достигнут лимит ИИ. Попробуйте позже; оригинал не изменён."));
      } else {
        setTranslationMessage(`${tr("La traduction a échoué. L'original est intact. Détail :", "Translation failed. The original is intact. Details:", "Перевод не удался. Оригинал не изменён. Подробности:")} ${message}`);
      }
    } finally {
      setBusy(false);
      cancelTranslationRef.current = false;
    }
  }

  function requestTranslationCancel() {
    cancelTranslationRef.current = true;
    setTranslationMessage(tr("Arrêt demandé : le segment en cours va se terminer.", "Stop requested: the current segment will finish first.", "Запрошена остановка: текущий сегмент будет завершён."));
  }

  async function continueWithAI() {
    if (!project) return;
    setBusy(true); setError("");
    try {
      const context = activeChapter
        ? activeChapter.scenes.filter((scene) => scene.id !== selectedSceneId && scene.text).map((scene) => scene.text).join("\n\n")
        : project.manuscript;
      const response = await fetch("/api/ai/continue-text", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, excerpt: `${context}\n\n${currentText}`.slice(-12000), instruction: `${activeScene ? `Current scene: ${activeScene.title}. ${activeScene.objective}. ` : ""}${instruction || "Continue naturally for approximately 350 words."}`, locale }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      updateCurrentText(`${currentText}${currentText ? "\n\n" : ""}${data.text}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  async function rewriteSelection() {
    if (!project || view !== "write" || !manuscriptRef.current) return;
    const editor = manuscriptRef.current;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (end <= start) {
      setError(tr("Sélectionnez d'abord un passage dans le manuscrit.", "Select a passage in the manuscript first.", "Сначала выделите фрагмент рукописи."));
      return;
    }
    const selectedText = currentText.slice(start, end);
    setBusy(true); setError(""); setRewriteProposal(null);
    try {
      const response = await fetch("/api/ai/rewrite-selection", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          project,
          selectedText,
          before: currentText.slice(Math.max(0, start - 3500), start),
          after: currentText.slice(end, end + 3500),
          instruction: instruction || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "REWRITE_ERROR");
      setRewriteProposal({ start, end, original: selectedText, text: String(data.text || "").trim(), baseText: currentText, documentId: selectedSceneId });
    } catch (err) {
      const message = err instanceof Error ? err.message : "REWRITE_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  function applyRewrite() {
    if (!rewriteProposal) return;
    if (selectedSceneId !== rewriteProposal.documentId || currentText !== rewriteProposal.baseText || currentText.slice(rewriteProposal.start, rewriteProposal.end) !== rewriteProposal.original) {
      setError(tr("Le texte a changé depuis la sélection. Relancez la réécriture pour éviter de remplacer le mauvais passage.", "The text changed after the selection. Run the rewrite again to avoid replacing the wrong passage.", "Текст изменился после выделения. Запустите переписывание ещё раз, чтобы не заменить не тот фрагмент."));
      setRewriteProposal(null);
      return;
    }
    const nextText = currentText.slice(0, rewriteProposal.start) + rewriteProposal.text + currentText.slice(rewriteProposal.end);
    updateCurrentText(nextText);
    setRewriteProposal(null);
    setError("");
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Retour", "Back", "Назад")}</Link></div>;

  return (
    <div className="studio-page">
      <ProjectTabs projectId={project.id} />
      <div className="studio-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <div className="studio-save-state">{saved ? <><Check size={14} /> {tr("Enregistré automatiquement", "Saved automatically", "Автоматически сохранено")}</> : <span className="unsaved-dot">● {tr("Sauvegarde en cours…", "Saving…", "Сохранение…")}</span>}</div>
      </div>
      <div className="studio-project-heading">
        <div>
          <div className="eyebrow">{project.genre || tr("NOUVEAU PROJET", "NEW PROJECT", "НОВЫЙ ПРОЕКТ")}</div>
          <input className="studio-title-input" value={project.title} onChange={(e) => update("title", e.target.value)} aria-label={tr("Titre du roman", "Novel title", "Название романа")} />
          <div className="studio-subtitle">{project.pitch}</div>
        </div>
        <div className="studio-heading-actions">
          <button className="button button-secondary" onClick={() => { setShowTranslation(true); setTranslationMessage(""); setTranslationProgress(null); }} disabled={busy}><Languages size={15} /> {tr("Traduire le livre", "Translate book", "Перевести книгу")}</button>
          <button className="button button-primary" onClick={save} disabled={busy}><Save size={15} /> {tr("Enregistrer", "Save", "Сохранить")}</button>
        </div>
      </div>

      <div className="studio-document-picker">
        <label><span>{tr("Document en cours", "Current document", "Текущий документ")}</span><select value={selectedSceneId} disabled={busy} onChange={(e) => { setSelectedSceneId(e.target.value); setRewriteProposal(null); setAnnotationAnchor(null); setAnnotationNote(""); }}>
          <option value={MANUSCRIPT_KEY}>{tr("Manuscrit libre", "Free manuscript", "Свободная рукопись")}</option>
          {(project.chapters || []).map((chapter) => <optgroup key={chapter.id} label={`${String(chapter.number).padStart(2, "0")} · ${chapter.title}`}>
            {chapter.scenes.map((scene) => <option key={scene.id} value={scene.id}>{scene.title}{scene.text?.trim() ? ` · ${tr("rédigée", "written", "написано")}` : ` · ${tr("à rédiger", "to write", "не написано")}`}</option>)}
          </optgroup>)}
        </select></label>
        {activeScene && <div className="studio-active-scene"><strong>{activeChapter?.title}</strong><span>{activeScene.summary}</span></div>}
        <Link className="text-link" href={`/projects/${project.id}/generate`}>{tr("Ouvrir le moteur de génération", "Open the generation engine", "Открыть генератор")}</Link>
      </div>

      <div className="studio-toolbar">
        <div className="view-switch">
          <button className={view === "write" ? "active" : ""} onClick={() => setView("write")}><Type size={15} /> {tr("Manuscrit", "Manuscript", "Рукопись")}</button>
          <button className={view === "book" ? "active" : ""} onClick={() => setView("book")}><Eye size={15} /> {tr("Vue livre", "Book view", "Вид книги")}</button>
        </div>
        <div className="word-counter"><BookOpen size={14} /> {currentWords.toLocaleString(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US")} {tr("mots dans ce document", "words in this document", "слов в документе")} · {totalWords.toLocaleString()} {tr("au total", "total", "всего")}</div>
      </div>

      <div className={`manuscript-stage ${view === "book" ? "book-preview-stage" : ""}`}>
        {view === "write" ? (
          <textarea ref={manuscriptRef} className="manuscript-textarea" value={currentText} readOnly={busy} onMouseUp={captureAnnotationSelection} onKeyUp={captureAnnotationSelection} onTouchEnd={captureAnnotationSelection} onChange={(e) => updateCurrentText(e.target.value)} placeholder={tr("Votre histoire commence ici… Écrivez librement ou demandez à l'IA de continuer.", "Your story begins here… Write freely or ask AI to continue.", "Ваша история начинается здесь… Пишите сами или попросите ИИ продолжить.")} />
        ) : (
          <article className="book-preview">
            <div className="book-chapter-label">{activeChapter ? `${tr("CHAPITRE", "CHAPTER", "ГЛАВА")} ${activeChapter.number}` : tr("MANUSCRIT", "MANUSCRIPT", "РУКОПИСЬ")}</div>
            <h2>{activeChapter?.title || project.title}</h2>
            {activeScene && <h3>{activeScene.title}</h3>}
            {!activeChapter && project.subtitle && <h3>{project.subtitle}</h3>}
            <div className="book-preview-rule" />
            <div className="book-preview-text">{currentText || tr("Le texte de votre roman apparaîtra ici.", "Your novel text will appear here.", "Здесь появится текст вашего романа.")}</div>
          </article>
        )}
      </div>

      {view === "write" && activeScene && (
        <section className="scene-annotations-panel">
          {annotationAnchor && annotationAnchor.documentId === selectedSceneId && (
            <div className="scene-annotation-popover">
              <div className="scene-annotation-popover-heading">
                <strong>{annotationAnchor.annotationId ? tr("Modifier la note", "Edit note", "Изменить заметку") : tr("Ajouter une note sur ce passage", "Add a note to this passage", "Добавить заметку к фрагменту")}</strong>
                <button type="button" className="icon-button" onClick={() => { setAnnotationAnchor(null); setAnnotationNote(""); }} aria-label={tr("Fermer", "Close", "Закрыть")}><X size={14}/></button>
              </div>
              <blockquote>{annotationAnchor.quote}</blockquote>
              <textarea rows={3} maxLength={2000} value={annotationNote} onChange={(event) => setAnnotationNote(event.target.value)} placeholder={tr("Ex. : Rendre cette réaction plus crédible. Jennifer devrait hésiter avant de répondre, car elle vient de comprendre le risque…", "e.g. Make this reaction more believable. Jennifer should hesitate before answering because she has just realized the risk…", "Например: Сделать эту реакцию убедительнее. Дженнифер должна замешкаться, прежде чем ответить…")} />
              <div className="scene-annotation-actions">
                <button type="button" className="button button-secondary" onClick={() => { setAnnotationAnchor(null); setAnnotationNote(""); }}>{tr("Annuler", "Cancel", "Отмена")}</button>
                <button
                  type="button"
                  className="button button-ai"
                  disabled={busy}
                  onClick={() => {
                    const editor = manuscriptRef.current;
                    if (!editor || !annotationAnchor || annotationAnchor.documentId !== selectedSceneId) return;
                    editor.focus();
                    editor.setSelectionRange(annotationAnchor.start, annotationAnchor.end);
                    setAnnotationAnchor(null);
                    setAnnotationNote("");
                    void rewriteSelection();
                  }}
                >
                  <Sparkles size={13}/>{tr("Réécrire ce passage", "Rewrite this passage", "Переписать этот фрагмент")}
                </button>
                <button type="button" className="button button-primary" onClick={saveAnnotation} disabled={!annotationNote.trim()}><Save size={13}/>{tr("Enregistrer la note", "Save note", "Сохранить заметку")}</button>
              </div>
            </div>
          )}
          {activeAnnotations.length > 0 && (
            <div className="scene-annotation-list">
              <div className="scene-annotation-list-heading">
                <div><strong><MessageSquarePlus size={15}/> {tr("Notes sur ce texte", "Notes on this text", "Заметки к тексту")}</strong><span>{activeAnnotations.filter((item) => item.status === "open").length} {tr("à traiter", "to review", "к обработке")}</span></div>
                {activeChapter && openAnnotationCount > 0 && (
                  <button type="button" className="button button-ai" onClick={() => router.push("/projects/" + project.id + "/revision?chapter=" + activeChapter.id)}>
                    <Sparkles size={14}/>{tr("Réviser toutes les notes du chapitre", "Revise all chapter notes", "Обработать все заметки главы")}
                  </button>
                )}
              </div>
              {activeAnnotations.map((annotation) => (
                <article className={"scene-annotation-item status-" + annotation.status} key={annotation.id}>
                  <button type="button" className="scene-annotation-quote" onClick={() => jumpToAnnotation(annotation)} disabled={annotation.status !== "open"}>{annotation.quote}</button>
                  <p>{annotation.note}</p>
                  <div className="scene-annotation-item-actions">
                    <span>{annotation.status === "open" ? tr("À traiter", "Pending", "Ожидает") : annotation.status === "applied" ? tr("Traité", "Applied", "Обработано") : tr("Passage à retrouver", "Passage not found", "Фрагмент не найден")}</span>
                    {annotation.status === "open" && <button type="button" onClick={() => openAnnotationEditor(annotation)}><Pencil size={12}/>{tr("Modifier", "Edit", "Изменить")}</button>}
                    {annotation.status === "orphaned" && <span className="scene-annotation-reanchor-hint">{tr("Supprime cette note, puis sélectionne à nouveau le passage.", "Delete this note, then select the passage again.", "Удалите заметку, затем снова выделите фрагмент.")}</span>}
                    <button type="button" onClick={() => removeAnnotation(annotation.id)}><Trash2 size={12}/>{tr("Supprimer", "Delete", "Удалить")}</button>
                  </div>
                </article>
              ))}
            </div>
          )}
          {!activeAnnotations.length && !annotationAnchor && (
            <div className="scene-annotation-empty">
              <p className="scene-annotation-hint">{tr("Sélectionne un passage dans le texte pour ajouter une note destinée à l'assistant IA.", "Select a passage in the text to add a note for the AI writing assistant.", "Выделите фрагмент текста, чтобы добавить заметку для ИИ-помощника.")}</p>
              {activeChapter && openAnnotationCount > 0 && (
                <button type="button" className="button button-ai" onClick={() => router.push("/projects/" + project.id + "/revision?chapter=" + activeChapter.id)}>
                  <Sparkles size={14}/>{tr("Réviser les " + openAnnotationCount + " notes du chapitre", "Review all " + openAnnotationCount + " chapter notes", "Обработать заметки главы: " + openAnnotationCount)}
                </button>
              )}
            </div>
          )}
        </section>
      )}

      <section className="ai-writing-bar">
        <div className="ai-writing-icon"><Sparkles size={18} /></div>
        <div className="ai-writing-fields">
          <strong>{tr("Assistant d'écriture", "Writing assistant", "Помощник писателя")}</strong>
          <input value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={tr("Ex. : continue sur 500 mots, avec une tension plus forte…", "e.g. Continue for 500 words, building more tension…", "Например: продолжи на 500 слов, усиливая напряжение…")} />
        </div>
        <div className="ai-writing-actions">
          <button className="button button-secondary" onClick={rewriteSelection} disabled={busy || view !== "write"}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{tr("Réécrire la sélection", "Rewrite selection", "Переписать выделенное")}</button>
          <button className="button button-ai" onClick={continueWithAI} disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{busy ? tr("Génération…", "Generating…", "Генерация…") : tr("Continuer avec l'IA", "Continue with AI", "Продолжить с ИИ")}</button>
        </div>
      </section>
      {rewriteProposal && <section className="rewrite-proposal"><div className="rewrite-proposal-heading"><div><span className="eyebrow">{tr("PROPOSITION DE RÉÉCRITURE", "REWRITE PROPOSAL", "ПРЕДЛОЖЕНИЕ ПЕРЕПИСЫВАНИЯ")}</span><h3>{tr("Comparer avant de remplacer", "Compare before replacing", "Сравните перед заменой")}</h3></div><button className="icon-button" onClick={() => setRewriteProposal(null)} aria-label={tr("Fermer", "Close", "Закрыть")}>×</button></div><div className="rewrite-comparison"><div><span>{tr("ORIGINAL", "ORIGINAL", "ОРИГИНАЛ")}</span><p>{rewriteProposal.original}</p></div><div><span>{tr("PROPOSITION DE L'IA", "AI PROPOSAL", "ПРЕДЛОЖЕНИЕ ИИ")}</span><p>{rewriteProposal.text}</p></div></div><div className="rewrite-proposal-actions"><button className="button button-secondary" onClick={() => setRewriteProposal(null)}>{tr("Garder l'original", "Keep original", "Оставить оригинал")}</button><button className="button button-primary" onClick={applyRewrite}>{tr("Remplacer uniquement la sélection", "Replace selected passage only", "Заменить только выделенный фрагмент")}</button></div></section>}
      {showTranslation && (
        <div className="translation-overlay">
          <section className="translation-dialog" role="dialog" aria-modal="true" aria-labelledby="translation-title">
            <div className="translation-dialog-topline"><span className="eyebrow">{tr("OUTIL DE TRADUCTION", "TRANSLATION TOOL", "ИНСТРУМЕНТ ПЕРЕВОДА")}</span><Languages size={20} /></div>
            <h2 id="translation-title">{tr("Traduire le livre entier", "Translate the entire book", "Перевести всю книгу")}</h2>
            <p>{tr("Une copie indépendante sera créée dans la bibliothèque. Le roman original ne sera jamais remplacé.", "A separate copy will be created in your library. The original novel will never be overwritten.", "В библиотеке будет создана отдельная копия. Оригинальный роман не будет изменён.")}</p>
            <label className="translation-language-label">
              {tr("Langue de destination", "Target language", "Целевой язык")}
              <select value={translationTarget} disabled={busy} onChange={(event) => setTranslationTarget(event.target.value as "fr" | "en" | "ru")}>
                <option value="fr" disabled={languageCode(project.storyLanguage) === "fr"}>Français</option>
                <option value="en" disabled={languageCode(project.storyLanguage) === "en"}>English</option>
                <option value="ru" disabled={languageCode(project.storyLanguage) === "ru"}>Русский</option>
              </select>
            </label>
            <div className="translation-note">{tr("La traduction couvre le manuscrit, les scènes, les chapitres, le synopsis, les personnages, les lieux et les éléments narratifs. Les noms propres et les dates sont conservés.", "Translation covers the manuscript, scenes, chapters, synopsis, characters, places and story elements. Proper names and dates are preserved.", "Перевод охватывает рукопись, сцены, главы, синопсис, персонажей, места и сюжетные элементы. Имена собственные и даты сохраняются.")}</div>
            {translationProgress && (
              <div className="translation-progress">
                <div className="translation-progress-label"><span>{tr("Progression", "Progress", "Прогресс")}</span><strong>{translationProgress.done} / {translationProgress.total}</strong></div>
                <div className="translation-progress-track"><div style={{ width: `${Math.round((translationProgress.done / Math.max(translationProgress.total, 1)) * 100)}%` }} /></div>
              </div>
            )}
            {translationMessage && <p className="translation-message">{translationMessage}</p>}
            <div className="translation-dialog-actions">
              {busy ? (
                <button className="button button-secondary" onClick={requestTranslationCancel}>{tr("Arrêter après ce segment", "Stop after this segment", "Остановить после этого сегмента")}</button>
              ) : (
                <button className="button button-secondary" onClick={() => setShowTranslation(false)}>{tr("Fermer", "Close", "Закрыть")}</button>
              )}
              <button className="button button-primary" onClick={() => void translateEntireBook()} disabled={busy || languageCode(project.storyLanguage) === translationTarget}>
                {busy ? <><LoaderCircle size={15} className="spin" /> {tr("Traduction…", "Translating…", "Перевод…")}</> : tr("Créer la copie traduite", "Create translated copy", "Создать переведённую копию")}
              </button>
            </div>
          </section>
        </div>
      )}
      {error && <div className="message message-error">{error}</div>}
      <div className="studio-footnote">{tr("Les modifications sont sauvegardées automatiquement dans ce navigateur.", "Changes are automatically saved in this browser.", "Изменения автоматически сохраняются в этом браузере.")}</div>
    </div>
  );
}
