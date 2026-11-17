"use client";

import Link from "@/components/AppLink";
import { useAppRouter } from "@/components/AppLink";
import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FileText, ListTree, MessageSquareText, Minimize2, MoreHorizontal, PenLine, Sparkles, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useShell } from "@/components/AppShell";
import { useProject } from "@/components/project/ProjectProvider";
import { EmptyState, Menu, Segmented, useConfirm, useToast } from "@/components/ui";
import { applyProposal, locatePassage, parseAssistantMessage, type ChatMessage, type ProposalStatus } from "@/lib/chat";
import { resolveAnnotationRange } from "@/lib/text-annotations";
import { withSceneRevision } from "@/lib/revisions";
import { FREE_DRAFT_ID, allScenes, bookLanguageCode, chapterWordCount, countWords, findScene } from "@/lib/text";
import type { Chapter, Scene, SceneAnnotation, SceneStatus } from "@/lib/types";
import { AssistantPanel, type ProposalHandlers } from "./assistant/AssistantPanel";
import type { Proposal, ProposalState } from "./assistant/ProposalCard";
import { useAssistant } from "./assistant/useAssistant";
import { documentOrder, resolveDocument, useDocumentActions } from "./documents";
import { Editor, type EditorHandle, type PassageAnchor, type TextSize } from "./Editor";
import { NoteComposer, SelectionToolbar } from "./Floating";
import { HistoryDialog } from "./HistoryDialog";
import type { Highlight } from "./mirror";
import { Navigator } from "./Navigator";
import { NotesPanel } from "./NotesPanel";
import { readPref, usePref, writePref } from "./prefs";
import { ReadingView } from "./ReadingView";
import { EmptyScene, SceneHeader } from "./SceneHeader";
import { StudioToolbar } from "./StudioToolbar";
import styles from "./Studio.module.css";

type Layout = "wide" | "medium" | "narrow";
type SideTab = "assistant" | "notes";
type Range = { start: number; end: number };
type Attached = Range & { documentId: string; text: string };
type ComposerState = Range & { documentId: string; quote: string; prefix: string; suffix: string; error: string };
type Flash = { documentId: string; ranges: Range[]; key: string };

/** Workspace widths (not viewport widths): the app sidebar takes its share first. */
const WIDE = 1180;
const MEDIUM = 820;
const MAX_NOTE_LENGTH = 5000;

/** Records of one accepted proposal, enough to undo it later without touching the author's other edits. */
type AppliedRecord = { index: number; kind: Proposal["kind"]; replaced: string; inserted: string; start: number };

export function Studio() {
  const { project, update, updateScene, stats } = useProject();
  const { tr, locale } = useLocale();
  const { setImmersive } = useShell();
  const { toast } = useToast();
  const { confirm } = useConfirm();
  const router = useAppRouter();
  const { writeText, writeNotes } = useDocumentActions();

  const projectRef = useRef(project);
  projectRef.current = project;
  // The assistant reads the novel through its memory: version histories would only weigh down each request.
  const getChatProject = useCallback(() => {
    const current = projectRef.current;
    return {
      ...current,
      editorialHistory: undefined,
      chapters: current.chapters.map((item) => ({ ...item, scenes: item.scenes.map((entry) => ({ ...entry, revisionHistory: undefined })) })),
    };
  }, []);
  const assistant = useAssistant(project.id, getChatProject, locale);

  const [documentId, setDocumentId] = useState<string | null>(null);
  const [navPref, setNavPref] = usePref<boolean>("navigator", true);
  const [sidePref, setSidePref] = usePref<boolean>("assistant", true);
  const [sideTab, setSideTab] = usePref<SideTab>("side-tab", "assistant");
  const [textSize, setTextSize] = usePref<TextSize>("text-size", "m");
  const [spacing, setSpacing] = usePref<"indent" | "spacing">("paragraphs", "indent");
  const [frenchHelpers, setFrenchHelpers] = usePref<boolean>("french-typography", true);
  const [lastPane, setLastPane] = useState<"nav" | "side">("side");
  const [sheet, setSheet] = useState<"nav" | "side" | null>(null);
  const [width, setWidth] = useState(1400);
  const [focusMode, setFocusMode] = useState(false);
  const [reading, setReading] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [selection, setSelection] = useState<Range | null>(null);
  const [toolbarDismissed, setToolbarDismissed] = useState(false);
  const [toolbarAnchor, setToolbarAnchor] = useState<PassageAnchor | null>(null);
  const [composer, setComposer] = useState<ComposerState | null>(null);
  const [composerAnchor, setComposerAnchor] = useState<PassageAnchor | null>(null);
  const [attached, setAttached] = useState<Attached | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [draft, setDraft] = useState("");
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [freeStart, setFreeStart] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<EditorHandle>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  const doc = resolveDocument(project, documentId);
  const scene = doc?.kind === "scene" ? doc.scene : null;
  const chapter = doc?.kind === "scene" ? doc.chapter : null;
  const text = doc?.text ?? "";
  const notes = useMemo(() => doc?.annotations ?? [], [doc?.annotations]);
  const order = documentOrder(project);
  const position = documentId ? order.indexOf(documentId) : -1;
  const frenchBook = bookLanguageCode(project.storyLanguage) === "fr";
  const planHref = `/projects/${project.id}/plan`;
  const documentTitle = useCallback((id: string) => {
    if (id === FREE_DRAFT_ID) return tr("Brouillon libre", "Free draft", "Свободный черновик");
    const found = findScene(projectRef.current, id);
    return found ? found.scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия") : tr("Scène supprimée", "Deleted scene", "Удалённая сцена");
  }, [tr]);
  const currentTitle = doc ? documentTitle(doc.id) : null;

  // ---------- Layout ----------
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(root);
    return () => observer.disconnect();
  }, []);
  const layout: Layout = width >= WIDE ? "wide" : width >= MEDIUM ? "medium" : "narrow";
  const navDocked = !focusMode && layout !== "narrow" && navPref && (layout === "wide" || !sidePref || lastPane === "nav");
  const sideDocked = !focusMode && layout !== "narrow" && sidePref && (layout === "wide" || !navPref || lastPane === "side");
  const navVisible = navDocked || (layout === "narrow" && sheet === "nav");
  const sideVisible = sideDocked || (layout === "narrow" && sheet === "side");
  useEffect(() => { if (layout !== "narrow") setSheet(null); }, [layout]);

  useEffect(() => {
    setImmersive(focusMode);
  }, [focusMode, setImmersive]);
  useEffect(() => () => setImmersive(false), [setImmersive]);

  // ---------- Opening documents ----------
  const openDocument = useCallback((id: string) => {
    setDocumentId(id);
    setSelection(null);
    setComposer(null);
    setActiveNoteId(null);
    setSheet((current) => (current === "nav" ? null : current));
    writePref(`last-${projectRef.current.id}`, id);
    const params = new URLSearchParams(window.location.search);
    params.set("scene", id);
    params.delete("ask");
    window.history.replaceState(null, "", `?${params.toString()}`);
    mainRef.current?.scrollTo({ top: 0 });
  }, []);

  // First document: ?scene=, then the last one opened, then where the writing stopped.
  useEffect(() => {
    if (documentId) return;
    const current = projectRef.current;
    const params = new URLSearchParams(window.location.search);
    const candidates = [params.get("scene"), readPref(`last-${current.id}`)];
    const scenes = allScenes(current);
    const lastWritten = [...scenes].reverse().find((item) => item.text?.trim());
    const fallback = lastWritten?.id || scenes[0]?.id || FREE_DRAFT_ID;
    const chosen = candidates.find((id): id is string => Boolean(id && resolveDocument(current, id))) || fallback;
    openDocument(chosen);
    const ask = params.get("ask");
    if (ask) {
      setDraft(ask);
      setSidePref(true);
      setSideTab("assistant");
      setLastPane("side");
      if (window.innerWidth < 860) setSheet("side");
    }
  }, [documentId, openDocument, setSidePref, setSideTab]);

  // The open scene was deleted elsewhere: fall back to the first document.
  useEffect(() => {
    if (documentId && !doc) openDocument(documentOrder(projectRef.current)[0] || FREE_DRAFT_ID);
  }, [documentId, doc, openDocument]);

  // A passage attached to the assistant belongs to one document.
  useEffect(() => {
    setAttached((current) => (current && current.documentId !== documentId ? null : current));
  }, [documentId]);

  // ---------- Panes ----------
  const toggleNavigator = () => {
    if (layout === "narrow") { setSheet((current) => (current === "nav" ? null : "nav")); return; }
    if (focusMode) setFocusMode(false);
    if (navVisible) setNavPref(false);
    else { setNavPref(true); setLastPane("nav"); }
  };
  const showSide = useCallback((tab?: SideTab) => {
    if (tab) setSideTab(tab);
    setFocusMode(false);
    if (layout === "narrow") setSheet("side");
    else { setSidePref(true); setLastPane("side"); }
  }, [layout, setSidePref, setSideTab]);
  const toggleSide = () => {
    if (layout === "narrow") { setSheet((current) => (current === "side" ? null : "side")); return; }
    if (sideVisible) setSidePref(false);
    else showSide();
  };
  const focusInput = () => window.requestAnimationFrame(() => inputRef.current?.focus());

  // ---------- Text ----------
  const changeText = useCallback((value: string) => {
    if (!documentId) return;
    writeText(documentId, value);
  }, [documentId, writeText]);

  const changeScene = (fields: Partial<Pick<Scene, "title" | "summary" | "objective">>) => {
    if (scene) updateScene(scene.id, (current) => ({ ...current, ...fields }));
  };

  const showFlash = useCallback((id: string, ranges: Range[]) => {
    if (!ranges.length) return;
    // The changed passage is shown in the editor, so reading mode gives way to it.
    setReading(false);
    setFlash({ documentId: id, ranges, key: crypto.randomUUID() });
    window.requestAnimationFrame(() => editorRef.current?.reveal(ranges[0].start, ranges[0].end));
  }, []);
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), 2800);
    return () => window.clearTimeout(timer);
  }, [flash]);

  // ---------- Selection toolbar and note composer ----------
  useEffect(() => { setToolbarDismissed(false); }, [selection?.start, selection?.end]);
  const toolbarVisible = Boolean(selection && !toolbarDismissed && !composer && !reading && doc);
  useLayoutEffect(() => {
    setToolbarAnchor(toolbarVisible && selection ? editorRef.current?.anchor(selection.start, selection.end) ?? null : null);
  }, [toolbarVisible, selection, text, textSize, width]);
  useLayoutEffect(() => {
    setComposerAnchor(composer && composer.documentId === documentId ? editorRef.current?.anchor(composer.start, composer.end) ?? null : null);
  }, [composer, documentId, text, textSize, width]);

  const currentSelection = (): Attached | null => {
    const range = editorRef.current?.selection() ?? selection;
    if (!range || !doc || reading) return null;
    const passage = text.slice(range.start, range.end);
    return passage.trim() ? { ...range, documentId: doc.id, text: passage } : null;
  };

  // ---------- Assistant ----------
  const send = useCallback((content: string, passage: Attached | null) => {
    const context = doc ? { documentId: doc.id, documentTitle: documentTitle(doc.id), selection: passage?.text } : undefined;
    assistant.send({ content, context, selection: passage ? { text: passage.text, start: passage.start, end: passage.end } : null });
    setDraft("");
    setAttached(null);
  }, [assistant, doc, documentTitle]);

  const askAssistant = () => {
    const passage = currentSelection();
    if (passage) setAttached(passage);
    setSelection(null);
    showSide("assistant");
    focusInput();
  };

  const quickRequest = (request: string) => {
    const passage = currentSelection();
    if (!passage) return;
    setSelection(null);
    editorRef.current?.select(passage.end, passage.end);
    showSide("assistant");
    send(request, passage);
  };

  const nearOf = (message: ChatMessage, documentText: string) => {
    const selected = message.context?.selection;
    return selected ? locatePassage(documentText, selected)?.start ?? 0 : 0;
  };

  // The assistant panel follows the text with a lower priority than typing (it may hold many proposals to check).
  const deferredText = useDeferredValue(text);
  const handlerImpl: ProposalHandlers = {
    stateOf: (message: ChatMessage, proposal: Proposal): ProposalState => {
      if (!proposal.complete) return "incomplete";
      const id = message.context?.documentId;
      if (!id || !resolveDocument(project, id)) return "stale";
      if (id !== documentId) return "elsewhere";
      // Decided cards do not need the (costly) search of their passage on every keystroke.
      const decision = message.decisions?.[proposal.index];
      if (proposal.kind !== "replace" || decision === "accepted" || decision === "rejected") return "ready";
      return applyProposal(deferredText, proposal, nearOf(message, deferredText)) ? "ready" : "stale";
    },
    documentText: (id) => (id === documentId ? deferredText : resolveDocument(project, id)?.text ?? ""),
    documentTitle,
    accept: (message, indexes, replacement) => {
      const id = message.context?.documentId;
      if (!id || id !== documentId) return;
      const chosen = parseAssistantMessage(message.content)
        .filter((segment): segment is Proposal => segment.type === "proposal" && segment.complete && indexes.includes(segment.index));
      const records: AppliedRecord[] = [];
      const change = writeText(id, (current) => {
        records.length = 0;
        let next = current;
        for (const proposal of chosen) {
          const replacementText = chosen.length === 1 && replacement !== undefined ? replacement : proposal.replacement;
          const result = applyProposal(next, { ...proposal, replacement: replacementText }, nearOf(message, next));
          if (!result) continue;
          records.push({ index: proposal.index, kind: proposal.kind, replaced: result.replaced, inserted: result.text.slice(result.range.start, result.range.end), start: result.range.start });
          next = result.text;
        }
        return records.length ? next : null;
      }, {
        action: "assistant",
        resolveNotes: (before, _after, annotations) => {
          const ranges = records.filter((record) => record.kind === "replace").map((record) => locatePassage(before, record.replaced, record.start)).filter((range): range is Range => Boolean(range));
          return annotations.filter((note) => {
            if (note.status !== "open") return false;
            const noteRange = resolveAnnotationRange(before, note);
            return Boolean(noteRange && ranges.some((range) => noteRange.start < range.end && range.start < noteRange.end));
          }).map((note) => note.id);
        },
      });
      if (!change) {
        toast(tr("Le passage a changé depuis cette proposition : rien n'a été modifié.", "The passage changed since this proposal: nothing was modified.", "Фрагмент изменился после предложения: ничего не изменено."), { tone: "error" });
        return;
      }
      const decided: Record<number, ProposalStatus> = {};
      for (const record of records) decided[record.index] = "accepted";
      assistant.decide(message.id, decided);
      const ranges = records.map((record) => locatePassage(change.after, record.inserted, record.start)).filter((range): range is Range => Boolean(range));
      showFlash(id, ranges);
      // On a phone the assistant sheet covers the text: close it so the change can be seen.
      if (layout === "narrow") setSheet(null);

      const undo = () => {
        const reverted = writeText(id, (current) => {
          if (current === change.after) return change.before;
          let next = current;
          for (const record of [...records].reverse()) {
            if (record.kind === "rewrite") return null;
            if (record.kind === "append") {
              const at = next.lastIndexOf(record.inserted);
              if (at < 0) return null;
              next = next.slice(0, at).replace(/\s+$/, "") + next.slice(at + record.inserted.length);
              continue;
            }
            const found = locatePassage(next, record.inserted, record.start);
            if (!found) return null;
            next = next.slice(0, found.start) + record.replaced + next.slice(found.end);
          }
          return next;
        }, { action: "restore", reopenNoteIds: change.appliedNoteIds });
        if (!reverted) {
          toast(tr("Impossible d'annuler : le passage a été retravaillé depuis. Les versions de la scène permettent de revenir en arrière.", "Cannot undo: the passage was reworked since. The scene versions let you go back.", "Нельзя отменить: фрагмент с тех пор изменён. Вернуться можно через версии сцены."), { tone: "error" });
          return;
        }
        const reopened: Record<number, ProposalStatus> = {};
        for (const record of records) reopened[record.index] = "pending";
        assistant.decide(message.id, reopened);
      };
      toast(
        records.length > 1
          ? tr(`${records.length} propositions acceptées`, `${records.length} proposals accepted`, `Принято предложений: ${records.length}`)
          : tr("Proposition acceptée", "Proposal accepted", "Предложение принято"),
        { tone: "success", description: change.appliedNoteIds.length ? tr("Notes correspondantes marquées comme traitées.", "Matching notes marked as done.", "Соответствующие заметки отмечены как выполненные.") : undefined, action: { label: tr("Annuler", "Undo", "Отменить"), onClick: undo } },
      );
    },
    reject: (message, index) => assistant.decide(message.id, { [index]: "rejected" }),
    reopen: (message, index) => assistant.decide(message.id, { [index]: "pending" }),
    openDocument: (id) => { if (resolveDocument(project, id)) openDocument(id); },
    askAgain: () => send(tr(
      "Je ne retrouve pas ce passage dans le texte actuel. Refais ta proposition à partir de la version actuelle de la scène, en citant exactement le passage.",
      "I cannot find that passage in the current text. Please redo your proposal from the current version, quoting the passage exactly.",
      "Я не нахожу этот фрагмент в текущем тексте. Сделай предложение заново по текущей версии, точно процитировав фрагмент.",
    ), null),
    reveal: (proposal) => {
      const found = locatePassage(text, proposal.replacement);
      if (!found || !doc) {
        toast(tr("Ce texte a été retravaillé depuis : il n'apparaît plus tel quel dans la scène.", "This text was reworked since: it no longer appears as is in the scene.", "Этот текст с тех пор изменён и больше не встречается в сцене в таком виде."));
        return;
      }
      showFlash(doc.id, [found]);
      if (layout === "narrow") setSheet(null);
    },
  };
  const handlersRef = useRef(handlerImpl);
  handlersRef.current = handlerImpl;
  const handlers = useMemo<ProposalHandlers>(() => ({
    stateOf: (message, proposal) => handlersRef.current.stateOf(message, proposal),
    documentText: (id) => handlersRef.current.documentText(id),
    documentTitle: (id) => handlersRef.current.documentTitle(id),
    accept: (message, indexes, replacement) => handlersRef.current.accept(message, indexes, replacement),
    reject: (message, index) => handlersRef.current.reject(message, index),
    reopen: (message, index) => handlersRef.current.reopen(message, index),
    openDocument: (id) => handlersRef.current.openDocument(id),
    askAgain: () => handlersRef.current.askAgain(),
    reveal: (proposal) => handlersRef.current.reveal(proposal),
  }), []);
  const sendFromPanel = useRef<(content: string) => void>(() => undefined);
  sendFromPanel.current = (content: string) => send(content, attached && attached.documentId === documentId ? attached : null);
  const onPanelSend = useCallback((content: string) => sendFromPanel.current(content), []);
  const onDetach = useCallback(() => setAttached(null), []);
  const hasText = Boolean(text.trim());

  const suggestions = useMemo(() => {
    if (!doc?.kind) return [];
    if (attached) {
      return [
        tr("Améliore ce passage.", "Improve this passage.", "Улучши этот фрагмент."),
        tr("Propose deux variantes de ce passage.", "Suggest two variations of this passage.", "Предложи два варианта этого фрагмента."),
        tr("Ce passage est-il clair et crédible ?", "Is this passage clear and believable?", "Ясен и убедителен ли этот фрагмент?"),
      ];
    }
    if (!hasText) {
      return doc.kind === "scene"
        ? [
          tr("Écris cette scène d'après le plan.", "Write this scene from the outline.", "Напиши эту сцену по плану."),
          tr("Propose trois façons d'ouvrir cette scène.", "Suggest three ways to open this scene.", "Предложи три варианта начала сцены."),
          tr("Que doit accomplir cette scène dans le roman ?", "What must this scene achieve in the novel?", "Что эта сцена должна дать роману?"),
        ]
        : [
          tr("Aide-moi à trouver la première phrase du roman.", "Help me find the novel's first sentence.", "Помоги найти первую фразу романа."),
          tr("Quelles sont les forces et les faiblesses de mon idée ?", "What are the strengths and weaknesses of my idea?", "Каковы сильные и слабые стороны моей идеи?"),
        ];
    }
    return [
      tr("Que penses-tu de cette scène ?", "What do you think of this scene?", "Что ты думаешь об этой сцене?"),
      tr("Continue la scène.", "Continue the scene.", "Продолжи сцену."),
      tr("Resserre les dialogues.", "Tighten the dialogue.", "Сделай диалоги плотнее."),
      tr("Vérifie la cohérence avec ce qui précède.", "Check consistency with what came before.", "Проверь согласованность с предыдущим."),
    ];
  }, [doc?.kind, attached, hasText, tr]);

  // ---------- Notes ----------
  const openComposer = () => {
    const passage = currentSelection();
    if (!passage) return;
    if (passage.text.length > MAX_NOTE_LENGTH) {
      toast(tr("Ce passage est trop long pour une note (5 000 caractères au plus). Sélectionnez un extrait plus précis.", "This passage is too long for a note (5,000 characters at most). Select a shorter excerpt.", "Фрагмент слишком длинный для заметки (не более 5 000 символов). Выделите более короткий отрывок."), { tone: "error" });
      return;
    }
    setComposer({
      documentId: passage.documentId,
      start: passage.start,
      end: passage.end,
      quote: passage.text,
      prefix: text.slice(Math.max(0, passage.start - 120), passage.start),
      suffix: text.slice(passage.end, passage.end + 120),
      error: "",
    });
    setSelection(null);
  };

  const saveNote = (noteText: string) => {
    if (!composer || !doc) return;
    if (composer.documentId !== doc.id || text.slice(composer.start, composer.end) !== composer.quote) {
      setComposer({ ...composer, error: tr("Le passage a changé : sélectionnez-le à nouveau.", "The passage changed: select it again.", "Фрагмент изменился: выделите его снова.") });
      return;
    }
    const overlaps = notes.some((note) => note.status === "open" && composer.start < note.end && note.start < composer.end);
    if (overlaps) {
      setComposer({ ...composer, error: tr("Ce passage chevauche une note existante. Choisissez un autre extrait ou modifiez cette note.", "This passage overlaps an existing note. Choose another excerpt or edit that note.", "Фрагмент пересекается с существующей заметкой. Выберите другой отрывок или измените ту заметку.") });
      return;
    }
    const note: SceneAnnotation = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      start: composer.start,
      end: composer.end,
      quote: composer.quote,
      prefix: composer.prefix,
      suffix: composer.suffix,
      note: noteText,
      status: "open",
    };
    writeNotes(doc.id, (current) => [...current, note]);
    setComposer(null);
    setActiveNoteId(note.id);
    editorRef.current?.select(composer.end, composer.end);
    toast(tr("Note ajoutée", "Note added", "Заметка добавлена"), { tone: "success", action: { label: tr("Afficher", "Show", "Показать"), onClick: () => showSide("notes") } });
  };

  const jumpToNote = (note: SceneAnnotation) => {
    const range = resolveAnnotationRange(text, note);
    if (!range) return;
    setActiveNoteId(note.id);
    setReading(false);
    setSheet((current) => (current === "side" ? null : current));
    window.requestAnimationFrame(() => editorRef.current?.select(range.start, range.end));
  };

  const deleteNote = (note: SceneAnnotation) => {
    if (!doc) return;
    const id = doc.id;
    writeNotes(id, (current) => current.filter((item) => item.id !== note.id));
    toast(tr("Note supprimée", "Note deleted", "Заметка удалена"), {
      action: { label: tr("Annuler", "Undo", "Отменить"), onClick: () => writeNotes(id, (current) => (current.some((item) => item.id === note.id) ? current : [...current, note])) },
    });
  };

  const processNotes = (selected: SceneAnnotation[]) => {
    if (!selected.length || !doc) return;
    const label = tr("Note", "Note", "Заметка");
    const items = [...selected].sort((a, b) => a.start - b.start).map((note, index) => `${index + 1}. « ${note.quote} »\n   ${label} : ${note.note}`);
    const request = tr(
      "Traite ces notes que j'ai laissées sur le texte : pour chaque passage cité, propose une modification qui suit la note, en reprenant exactement le passage cité.",
      "Work on these notes I left on the text: for each quoted passage, propose an edit that follows the note, quoting the passage exactly.",
      "Обработай заметки, которые я оставил в тексте: для каждого процитированного фрагмента предложи правку по заметке, точно воспроизводя фрагмент.",
    );
    showSide("assistant");
    send(`${request}\n\n${items.join("\n\n")}`, null);
  };

  // ---------- Status, navigation, history ----------
  const go = (step: number) => {
    const next = order[position + step];
    if (next) openDocument(next);
  };
  const setStatus = (status: SceneStatus) => { if (scene) updateScene(scene.id, (current) => ({ ...current, status })); };

  const createScene = (chapterId: string, title: string) => {
    const created: Scene = { id: crypto.randomUUID(), title, summary: "", objective: "", text: "", status: "planned", wordCount: 0, annotations: [] };
    update((current) => ({ ...current, chapters: current.chapters.map((item) => (item.id === chapterId ? { ...item, scenes: [...item.scenes, created] } : item)) }));
    openDocument(created.id);
  };
  const createChapter = (title: string) => {
    const number = Math.max(0, ...projectRef.current.chapters.map((item) => item.number)) + 1;
    const first: Scene = { id: crypto.randomUUID(), title: tr("Scène 1", "Scene 1", "Сцена 1"), summary: "", objective: "", text: "", status: "planned", wordCount: 0, annotations: [] };
    const created: Chapter = { id: crypto.randomUUID(), number, title, summary: "", objective: "", turningPoint: "", wordTarget: 2500, status: "planned", scenes: [first] };
    update((current) => ({ ...current, chapters: [...current.chapters, created] }));
    openDocument(first.id);
    window.requestAnimationFrame(() => titleRef.current?.select());
  };

  const restoreVersion = (target: string) => {
    if (!scene) return;
    const change = writeText(scene.id, target, { action: "restore" });
    setHistoryOpen(false);
    if (!change) return;
    showFlash(scene.id, [{ start: 0, end: Math.min(target.length, 400) }]);
    toast(tr("Version restaurée", "Version restored", "Версия восстановлена"), {
      tone: "success",
      action: { label: tr("Annuler", "Undo", "Отменить"), onClick: () => writeText(scene.id, (current) => (current === change.after ? change.before : null), { action: "restore" }) },
    });
  };
  const snapshot = () => {
    if (!scene) return;
    const history = scene.revisionHistory || [];
    const previous = history.length ? history[history.length - 1].revisedText : "";
    if (previous === scene.text) {
      toast(tr("Cette version est déjà enregistrée", "This version is already saved", "Эта версия уже сохранена"));
      return;
    }
    updateScene(scene.id, (current) => withSceneRevision(current, { originalText: previous, revisedText: current.text, action: "manual" }));
    toast(tr("Version enregistrée", "Version saved", "Версия сохранена"), { tone: "success" });
  };

  const newConversation = async () => {
    const ok = await confirm({
      title: tr("Commencer une nouvelle conversation ?", "Start a new conversation?", "Начать новый разговор?"),
      description: tr("La conversation actuelle sera effacée. Le manuscrit n'est pas touché.", "The current conversation will be erased. The manuscript is not affected.", "Текущий разговор будет удалён. Рукопись не изменится."),
      confirmLabel: tr("Effacer la conversation", "Erase the conversation", "Удалить разговор"),
      destructive: true,
    });
    if (ok) assistant.clear();
  };

  // ---------- Keyboard ----------
  const keyHandler = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keyHandler.current = (event: KeyboardEvent) => {
    const mod = event.metaKey || event.ctrlKey;
    const key = event.key.toLowerCase();
    if (mod && !event.shiftKey && !event.altKey && key === "k") {
      event.preventDefault();
      askAssistant();
    } else if (mod && event.shiftKey && key === "f") {
      event.preventDefault();
      setFocusMode((value) => !value);
    } else if (event.altKey && !mod && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      go(event.key === "ArrowUp" ? -1 : 1);
    } else if (event.key === "Escape") {
      if (event.defaultPrevented || document.querySelector("dialog[open], .menu-popover")) return;
      if (composer) { setComposer(null); editorRef.current?.select(composer.end, composer.end); }
      else if (toolbarVisible) setToolbarDismissed(true);
      else if (sheet) setSheet(null);
      else if (focusMode) setFocusMode(false);
    }
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => keyHandler.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  // ---------- Highlights ----------
  const highlights = useMemo(() => {
    const items: Highlight[] = [];
    for (const note of notes) {
      const range = resolveAnnotationRange(text, note);
      if (range) items.push({ ...range, kind: note.id === activeNoteId ? "note-active" : "note", id: note.id });
    }
    if (composer && composer.documentId === documentId) items.push({ start: composer.start, end: composer.end, kind: "attached" });
    if (attached && attached.documentId === documentId && text.slice(attached.start, attached.end) === attached.text) items.push({ start: attached.start, end: attached.end, kind: "attached" });
    if (flash && flash.documentId === documentId) for (const range of flash.ranges) items.push({ ...range, kind: "flash", id: flash.key });
    return items;
  }, [notes, text, activeNoteId, composer, attached, flash, documentId]);

  // ---------- Render ----------
  const openNotes = notes.filter((note) => note.status === "open").length;
  const busy = Boolean(assistant.streamingId);
  const emptyNovel = !project.chapters.length && !project.manuscript.trim() && !freeStart;
  const reviewHref = chapter ? `/projects/${project.id}/review?tab=chapter&chapter=${chapter.id}` : null;

  const sidePane = (
    <aside className={`${styles.side}${layout === "narrow" ? ` ${styles.sheetRight}` : ""}`} aria-label={tr("Assistant et notes", "Assistant and notes", "Помощник и заметки")}>
      <div className={styles.sideHead}>
        <Segmented
          size="sm"
          label={tr("Panneau", "Panel", "Панель")}
          value={sideTab}
          onChange={setSideTab}
          options={[
            { value: "assistant", label: tr("Assistant", "Assistant", "Помощник"), icon: <Sparkles size={13} /> },
            { value: "notes", label: tr("Notes", "Notes", "Заметки"), icon: <MessageSquareText size={13} />, badge: openNotes },
          ]}
        />
        <span className="grow" />
        {sideTab === "assistant" && (
          <Menu
            label={tr("Conversation", "Conversation", "Разговор")}
            trigger={<MoreHorizontal size={16} />}
            triggerClassName="btn btn-ghost btn-icon btn-sm"
            items={[{ label: tr("Nouvelle conversation", "New conversation", "Новый разговор"), onSelect: () => { void newConversation(); }, disabled: !assistant.messages.length }]}
          />
        )}
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={toggleSide} aria-label={tr("Fermer le panneau", "Close the panel", "Закрыть панель")} title={tr("Fermer", "Close", "Закрыть")}><X size={16} /></button>
      </div>
      {sideTab === "assistant" ? (
        <AssistantPanel
          ref={inputRef}
          assistant={assistant}
          handlers={handlers}
          draft={draft}
          onDraftChange={setDraft}
          onSend={onPanelSend}
          visibleText={deferredText}
          documentId={documentId}
          documentTitle={currentTitle}
          attached={attached?.text ?? null}
          onDetach={onDetach}
          suggestions={suggestions}
        />
      ) : (
        <NotesPanel
          notes={notes}
          activeNoteId={activeNoteId}
          assistantBusy={busy}
          reviewHref={reviewHref}
          onJump={jumpToNote}
          onEdit={(id, value) => doc && writeNotes(doc.id, (current) => current.map((item) => (item.id === id ? { ...item, note: value } : item)))}
          onDelete={deleteNote}
          onProcess={processNotes}
        />
      )}
    </aside>
  );

  return (
    <div ref={rootRef} className={styles.root} data-focus={focusMode || undefined} data-layout={layout}>
      <StudioToolbar
        crumbs={{ chapter: chapter ? chapter.title || tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`) : null, document: currentTitle || "" }}
        status={scene ? scene.status : null}
        canChooseStatus={Boolean(scene?.text?.trim())}
        onStatus={setStatus}
        words={countWords(text)}
        chapterWords={chapter ? chapterWordCount(chapter) : null}
        hasPrevious={position > 0}
        hasNext={position >= 0 && position < order.length - 1}
        onPrevious={() => go(-1)}
        onNext={() => go(1)}
        canShowHistory={Boolean(scene)}
        onHistory={() => setHistoryOpen(true)}
        reading={reading}
        onReading={() => { setReading((value) => !value); mainRef.current?.scrollTo({ top: 0 }); }}
        focus={focusMode}
        onFocus={() => setFocusMode((value) => !value)}
        navigatorOpen={navVisible}
        onNavigator={toggleNavigator}
        assistantOpen={sideVisible}
        onAssistant={toggleSide}
        textSize={textSize}
        onTextSize={setTextSize}
        spacing={spacing}
        onSpacing={setSpacing}
        frenchBook={frenchBook}
        frenchHelpers={frenchHelpers}
        onFrenchHelpers={setFrenchHelpers}
        onOpenPlan={() => router.push(planHref)}
      />
      <div className={styles.body}>
        {navVisible && (
          <aside className={`${styles.navPane}${layout === "narrow" ? ` ${styles.sheetLeft}` : ""}`}>
            <Navigator
              project={project}
              currentId={documentId}
              totalWords={stats.words}
              onOpen={openDocument}
              onCreateScene={createScene}
              onCreateChapter={createChapter}
            />
          </aside>
        )}

        <div ref={mainRef} className={styles.main}>
          {reading ? (
            <ReadingView
              chapter={chapter}
              draft={doc?.kind === "draft" ? text : null}
              bookTitle={project.title}
              spacing={spacing}
              textSize={textSize}
              onOpenScene={(id) => { setReading(false); openDocument(id); }}
            />
          ) : emptyNovel ? (
            <EmptyState
              icon={<PenLine size={26} />}
              title={tr("Le manuscrit est encore vierge", "The manuscript is still blank", "Рукопись пока пуста")}
              description={tr(
                "Écrivez librement dès maintenant, ou construisez d'abord le plan : chaque scène du plan aura ensuite sa page ici.",
                "Write freely right now, or build the outline first: each scene of the outline will then have its page here.",
                "Пишите свободно прямо сейчас или сначала составьте план: тогда у каждой сцены здесь будет своя страница.",
              )}
              actions={(
                <>
                  <button type="button" className="btn btn-primary" onClick={() => { setFreeStart(true); window.requestAnimationFrame(() => editorRef.current?.focus()); }}><FileText size={15} />{tr("Écrire librement", "Write freely", "Писать свободно")}</button>
                  <Link href={planHref} className="btn btn-secondary"><ListTree size={15} />{tr("Construire le plan", "Build the outline", "Составить план")}</Link>
                </>
              )}
            />
          ) : doc ? (
            <div className={styles.page} data-size={textSize}>
              {doc.kind === "scene" ? (
                <SceneHeader ref={titleRef} chapter={doc.chapter} scene={doc.scene} onChange={changeScene} onTitleDone={() => editorRef.current?.focus()} />
              ) : (
                <header className={styles.sceneHeader}>
                  <div className="eyebrow">{project.title}</div>
                  <h1 className={styles.draftTitle}>{tr("Brouillon libre", "Free draft", "Свободный черновик")}</h1>
                  <p className="caption">{tr("Un espace pour écrire hors du plan.", "A space to write outside the outline.", "Место, чтобы писать вне плана.")}</p>
                </header>
              )}
              {doc.kind === "scene" && !text.trim() && (
                <EmptyScene
                  scene={doc.scene}
                  planHref={planHref}
                  onStartTyping={() => editorRef.current?.focus()}
                  onWriteWithAssistant={() => {
                    setDraft(tr("Écris cette scène d'après le plan.", "Write this scene from the outline.", "Напиши эту сцену по плану."));
                    showSide("assistant");
                    focusInput();
                  }}
                />
              )}
              <Editor
                ref={editorRef}
                text={text}
                highlights={highlights}
                textSize={textSize}
                frenchHelpers={frenchBook && frenchHelpers}
                avoid={{ dashes: project.writingRules?.avoidEmDash, ellipsis: project.writingRules?.avoidEllipsisChar }}
                placeholder={doc.kind === "scene" ? tr("La scène commence ici…", "The scene begins here…", "Сцена начинается здесь…") : tr("Écrivez librement…", "Write freely…", "Пишите свободно…")}
                label={tr("Texte du manuscrit", "Manuscript text", "Текст рукописи")}
                lang={bookLanguageCode(project.storyLanguage)}
                scroller={mainRef}
                onChangeText={changeText}
                onSelectionChange={(range) => {
                  setSelection(range);
                  if (!range) return;
                  const inside = notes.find((note) => note.status === "open" && note.start <= range.start && range.end <= note.end);
                  setActiveNoteId(inside?.id ?? null);
                }}
              >
                {toolbarVisible && toolbarAnchor && (
                  <SelectionToolbar anchor={toolbarAnchor} disabled={busy} onAsk={askAssistant} onQuick={quickRequest} onNote={openComposer} />
                )}
                {composer && composerAnchor && (
                  <NoteComposer key={`${composer.start}-${composer.end}`} anchor={composerAnchor} quote={composer.quote} error={composer.error} onSave={saveNote} onCancel={() => { setComposer(null); editorRef.current?.select(composer.end, composer.end); }} />
                )}
              </Editor>
              <button type="button" className={styles.pageEnd} tabIndex={-1} aria-hidden="true" onClick={() => editorRef.current?.select(text.length, text.length)} />
            </div>
          ) : null}
        </div>

        {sideVisible && sidePane}
        {layout === "narrow" && sheet && <div className={styles.scrim} onClick={() => setSheet(null)} aria-hidden="true" />}
      </div>

      {focusMode && (
        <button type="button" className={`btn btn-secondary btn-icon btn-sm ${styles.focusExit}`} onClick={() => setFocusMode(false)} aria-label={tr("Quitter le mode concentration", "Leave focus mode", "Выйти из режима концентрации")} title={tr("Quitter le mode concentration (Échap)", "Leave focus mode (Esc)", "Выйти из режима концентрации (Esc)")}>
          <Minimize2 size={15} />
        </button>
      )}

      <HistoryDialog
        open={historyOpen && Boolean(scene)}
        onClose={() => setHistoryOpen(false)}
        scene={scene}
        onRestore={restoreVersion}
        onSnapshot={snapshot}
      />
    </div>
  );
}
