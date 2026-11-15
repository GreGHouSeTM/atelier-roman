"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft, ArrowRight, Check, ChevronRight, Compass,
  FileText, LoaderCircle, MapPin, PenLine, Plus, Save, Sparkles, Trash2, UserRound,
  WandSparkles, X,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, Character, Location } from "@/lib/types";
import { getCharacterFullName, normalizeCharacterForEditing, synchronizeCharacterRename } from "@/lib/characters";

type ModalKind = "characters" | "places" | "plot" | null;

type CharacterFieldKey = Exclude<keyof Character, "id" | "name" | "nameHistory">;

const makeCharacter = (): Character => ({
  id: crypto.randomUUID(), name: "", firstName: "", lastName: "", role: "", age: "", gender: "", profession: "",
  appearance: "", personality: "", motivation: "", fear: "", flaw: "", secret: "",
  arc: "", voice: "", notes: "",
});

const makeLocation = (): Location => ({
  id: crypto.randomUUID(), name: "", type: "", description: "", atmosphere: "",
  history: "", rules: "", notes: "",
});

const characterFields: Array<{ key: CharacterFieldKey; label: [string, string, string]; multiline?: boolean }> = [
  { key: "firstName", label: ["Prénom", "First name", "Имя"] },
  { key: "lastName", label: ["Nom de famille", "Last name", "Фамилия"] },
  { key: "role", label: ["Rôle dans le récit", "Story role", "Роль в истории"] },
  { key: "age", label: ["Âge", "Age", "Возраст"] },
  { key: "gender", label: ["Genre / identité", "Gender / identity", "Пол / идентичность"] },
  { key: "profession", label: ["Profession", "Profession", "Профессия"] },
  { key: "appearance", label: ["Apparence", "Appearance", "Внешность"], multiline: true },
  { key: "personality", label: ["Personnalité", "Personality", "Характер"], multiline: true },
  { key: "motivation", label: ["Motivation profonde", "Core motivation", "Главная мотивация"], multiline: true },
  { key: "fear", label: ["Peur", "Fear", "Страх"], multiline: true },
  { key: "flaw", label: ["Faille / défaut", "Flaw", "Недостаток"], multiline: true },
  { key: "secret", label: ["Secret", "Secret", "Секрет"], multiline: true },
  { key: "arc", label: ["Évolution possible", "Possible character arc", "Возможное развитие"], multiline: true },
  { key: "voice", label: ["Voix et façon de parler", "Voice and speech", "Речь и манера говорить"], multiline: true },
  { key: "notes", label: ["Notes complémentaires", "Additional notes", "Дополнительные заметки"], multiline: true },
];

const locationFields: Array<{ key: keyof Location; label: [string, string, string]; multiline?: boolean }> = [
  { key: "name", label: ["Nom du lieu", "Location name", "Название места"] },
  { key: "type", label: ["Type de lieu", "Location type", "Тип места"] },
  { key: "description", label: ["Description", "Description", "Описание"], multiline: true },
  { key: "atmosphere", label: ["Atmosphère", "Atmosphere", "Атмосфера"], multiline: true },
  { key: "history", label: ["Histoire", "History", "История"], multiline: true },
  { key: "rules", label: ["Règles et particularités", "Rules and peculiarities", "Правила и особенности"], multiline: true },
  { key: "notes", label: ["Notes", "Notes", "Заметки"], multiline: true },
];

const plotFields: Array<{ key: "centralConflict" | "ending" | "themes" | "tone"; label: [string, string, string]; multiline?: boolean }> = [
  { key: "centralConflict", label: ["Conflit central", "Central conflict", "Центральный конфликт"], multiline: true },
  { key: "ending", label: ["Direction de la fin", "Ending direction", "Направление финала"], multiline: true },
  { key: "themes", label: ["Thèmes", "Themes", "Темы"], multiline: true },
  { key: "tone", label: ["Ton et ambiance", "Tone and atmosphere", "Тон и атмосфера"], multiline: true },
];

export default function AtelierPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const languageIndex = locale === "ru" ? 2 : locale === "en" ? 1 : 0;
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [characterDraft, setCharacterDraft] = useState<Character | null>(null);
  const originalCharacterRef = useRef<Character | null>(null);
  const [locationDraft, setLocationDraft] = useState<Location | null>(null);
  const [plotDraft, setPlotDraft] = useState<Pick<BookProject, "centralConflict" | "ending" | "themes" | "tone"> | null>(null);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    getProject(params.id).then((value) => setProject(value ?? null)).finally(() => setLoaded(true));
  }, [params.id]);

  useEffect(() => {
    if (!modal) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy && !busyField) closeModal();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modal, busy, busyField]);

  function closeModal() {
    setModal(null);
    setCharacterDraft(null);
    originalCharacterRef.current = null;
    setLocationDraft(null);
    setPlotDraft(null);
    setInstruction("");
    setError("");
  }

  async function persist(next: BookProject, message?: string) {
    const updated = { ...next, updatedAt: new Date().toISOString() };
    await saveProject(updated);
    setProject(updated);
    setNotice(message || tr("Modifications enregistrées.", "Changes saved.", "Изменения сохранены."));
    window.setTimeout(() => setNotice(""), 2600);
  }

  function openCharacters() {
    setModal("characters"); setCharacterDraft(null); originalCharacterRef.current = null; setError(""); setInstruction("");
  }
  function openPlaces() {
    setModal("places"); setLocationDraft(null); setError(""); setInstruction("");
  }
  function openPlot() {
    if (!project) return;
    setPlotDraft({
      centralConflict: project.centralConflict,
      ending: project.ending,
      themes: project.themes,
      tone: project.tone,
    });
    setModal("plot"); setError(""); setInstruction("");
  }

  function updateCharacter(key: CharacterFieldKey, value: string) {
    setCharacterDraft((current) => {
      if (!current) return current;
      // Keep the author's descriptive fields untouched until Save; this avoids
      // losing the old name when the first-name input is cleared and retyped.
      if (key === "firstName") return { ...current, firstName: value, name: [value, current.lastName || ""].filter(Boolean).join(" ") };
      if (key === "lastName") return { ...current, lastName: value, name: [current.firstName || "", value].filter(Boolean).join(" ") };
      return { ...current, [key]: value };
    });
  }
  function updateLocation(key: keyof Location, value: string) {
    setLocationDraft((current) => current ? { ...current, [key]: value } : current);
  }
  function updatePlot(key: keyof NonNullable<typeof plotDraft>, value: string) {
    setPlotDraft((current) => current ? { ...current, [key]: value } : current);
  }

  async function generateCharacter() {
    if (!project || !characterDraft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/generate-character", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, draft: characterDraft, instruction, existing: project.characters || [] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      setCharacterDraft((current) => {
        if (!current) return current;
        let next = { ...current };
        for (const field of characterFields) {
          const key = field.key;
          if (!String(current[key] || "").trim() && data.character?.[key]) {
            if (key === "firstName") next = { ...next, firstName: String(data.character[key]), name: [String(data.character[key]), next.lastName || ""].filter(Boolean).join(" ") };
            else if (key === "lastName") next = { ...next, lastName: String(data.character[key]), name: [next.firstName || "", String(data.character[key])].filter(Boolean).join(" ") };
            else next = { ...next, [key]: String(data.character[key]) } as Character;
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI_ERROR");
    } finally { setBusy(false); }
  }

  async function suggestCharacterField(key: CharacterFieldKey, label: string) {
    if (!project || !characterDraft) return;
    setBusyField(String(key)); setError("");
    try {
      const response = await fetch("/api/ai/suggest-entity-field", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "character", fieldKey: key, fieldLabel: label, project, draft: characterDraft, instruction }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      updateCharacter(key, String(data.value || "").trim());
    } catch (err) { setError(err instanceof Error ? err.message : "AI_ERROR"); }
    finally { setBusyField(null); }
  }

  async function saveCharacter() {
    if (!project || !characterDraft) return;
    const normalized: Character = {
      ...characterDraft,
      name: [characterDraft.firstName || "", characterDraft.lastName || ""].filter(Boolean).join(" ").trim(),
    };
    if (!normalized.firstName?.trim()) {
      setError(tr("Le prénom est nécessaire pour enregistrer le personnage.", "A first name is required to save this character.", "Для сохранения персонажа необходимо имя."));
      return;
    }
    const previous = (project.characters || []).find((item) => item.id === normalized.id);
    const synchronized = synchronizeCharacterRename(project, previous, normalized);
    const noticeText = synchronized.changedReferences > 0
      ? tr(
          `Personnage enregistré. ${synchronized.changedReferences} champ(s) du projet mis à jour.`,
          `Character saved. ${synchronized.changedReferences} project field(s) updated.`,
          `Персонаж сохранён. Обновлено полей проекта: ${synchronized.changedReferences}.`,
        )
      : tr("Personnage enregistré.", "Character saved.", "Персонаж сохранён.");
    await persist(synchronized.project, noticeText);
    setCharacterDraft(null); originalCharacterRef.current = null; setError("");
  }

  async function deleteCharacter(id: string) {
    if (!project || !window.confirm(tr("Supprimer ce personnage ?", "Delete this character?", "Удалить этого персонажа?"))) return;
    await persist({ ...project, characters: (project.characters || []).filter((item) => item.id !== id) });
  }

  async function generateLocation() {
    if (!project || !locationDraft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/generate-location", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, draft: locationDraft, instruction, existing: project.locations || [] }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      setLocationDraft((current) => {
        if (!current) return current;
        const next = { ...current };
        for (const field of locationFields) {
          const key = field.key;
          if (!String(current[key] || "").trim() && data.location?.[key]) next[key] = String(data.location[key]) as never;
        }
        return next;
      });
    } catch (err) { setError(err instanceof Error ? err.message : "AI_ERROR"); }
    finally { setBusy(false); }
  }

  async function suggestLocationField(key: keyof Location, label: string) {
    if (!project || !locationDraft) return;
    setBusyField(String(key)); setError("");
    try {
      const response = await fetch("/api/ai/suggest-entity-field", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entity: "location", fieldKey: key, fieldLabel: label, project, draft: locationDraft, instruction }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      updateLocation(key, String(data.value || "").trim());
    } catch (err) { setError(err instanceof Error ? err.message : "AI_ERROR"); }
    finally { setBusyField(null); }
  }

  async function saveLocation() {
    if (!project || !locationDraft) return;
    if (!locationDraft.name.trim()) {
      setError(tr("Ajoute au moins un nom pour ce lieu.", "Give this location a name first.", "Сначала укажите название места."));
      return;
    }
    const locations = [...(project.locations || [])];
    const index = locations.findIndex((item) => item.id === locationDraft.id);
    if (index >= 0) locations[index] = locationDraft; else locations.push(locationDraft);
    await persist({ ...project, locations }, tr("Lieu enregistré.", "Location saved.", "Место сохранено."));
    setLocationDraft(null); setError("");
  }

  async function deleteLocation(id: string) {
    if (!project || !window.confirm(tr("Supprimer ce lieu ?", "Delete this location?", "Удалить это место?"))) return;
    await persist({ ...project, locations: (project.locations || []).filter((item) => item.id !== id) });
  }

  async function suggestPlotField(key: keyof NonNullable<typeof plotDraft>, label: string) {
    if (!project || !plotDraft) return;
    setBusyField(String(key)); setError("");
    try {
      const response = await fetch("/api/ai/suggest-field", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fieldKey: key, fieldLabel: label, draft: { ...project, ...plotDraft }, locale, instruction }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      updatePlot(key, String(data.value || "").trim());
    } catch (err) { setError(err instanceof Error ? err.message : "AI_ERROR"); }
    finally { setBusyField(null); }
  }

  async function generatePlot() {
    if (!plotDraft) return;
    for (const field of plotFields) {
      if (String(plotDraft[field.key] || "").trim()) continue;
      await suggestPlotField(field.key, field.label[languageIndex]);
    }
  }

  async function savePlot() {
    if (!project || !plotDraft) return;
    await persist({ ...project, ...plotDraft }, tr("Direction narrative enregistrée.", "Story direction saved.", "Направление истории сохранено."));
    closeModal();
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Retour", "Back", "Назад")}</Link></div>;

  const characterEditorField = (key: CharacterFieldKey, label: string, multiline = false) => (
    <div className="form-field atelier-modal-field" key={key}>
      <div className="field-heading">
        <label htmlFor={`atelier-character-${key}`}>{label}</label>
        <button type="button" className="field-ai-button" disabled={busy || busyField !== null} onClick={() => suggestCharacterField(key, label)}>
          {busyField === key ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}
          {String(characterDraft?.[key] || "").trim() ? tr("Remplacer", "Replace", "Заменить") : tr("Proposer", "Suggest", "Предложить")}
        </button>
      </div>
      {multiline
        ? <textarea id={`atelier-character-${key}`} rows={3} value={characterDraft?.[key] || ""} onChange={(event) => updateCharacter(key, event.target.value)} />
        : <input id={`atelier-character-${key}`} value={characterDraft?.[key] || ""} onChange={(event) => updateCharacter(key, event.target.value)} />}
    </div>
  );

  const locationEditorField = (key: keyof Location, label: string, multiline = false) => (
    <div className="form-field atelier-modal-field" key={key}>
      <div className="field-heading">
        <label htmlFor={`atelier-location-${key}`}>{label}</label>
        <button type="button" className="field-ai-button" disabled={busy || busyField !== null} onClick={() => suggestLocationField(key, label)}>
          {busyField === key ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}
          {tr("Proposer", "Suggest", "Предложить")}
        </button>
      </div>
      {multiline
        ? <textarea id={`atelier-location-${key}`} rows={3} value={locationDraft?.[key] || ""} onChange={(event) => updateLocation(key, event.target.value)} />
        : <input id={`atelier-location-${key}`} value={locationDraft?.[key] || ""} onChange={(event) => updateLocation(key, event.target.value)} />}
    </div>
  );

  const plotEditorField = (key: keyof NonNullable<typeof plotDraft>, label: string, multiline = false) => (
    <div className="form-field atelier-modal-field" key={key}>
      <div className="field-heading">
        <label htmlFor={`atelier-plot-${key}`}>{label}</label>
        <button type="button" className="field-ai-button" disabled={busy || busyField !== null} onClick={() => suggestPlotField(key, label)}>
          {busyField === key ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}
          {tr("Proposer", "Suggest", "Предложить")}
        </button>
      </div>
      {multiline
        ? <textarea id={`atelier-plot-${key}`} rows={4} value={plotDraft?.[key] || ""} onChange={(event) => updatePlot(key, event.target.value)} />
        : <input id={`atelier-plot-${key}`} value={plotDraft?.[key] || ""} onChange={(event) => updatePlot(key, event.target.value)} />}
    </div>
  );

  const completedParts = [
    Boolean(project.characters?.length),
    Boolean(project.locations?.length),
    Boolean(project.synopsis.trim() || project.centralConflict.trim()),
    Boolean(project.chapters?.length),
    Boolean(project.manuscript.trim() || project.wordCount > 0),
  ].filter(Boolean).length;
  const atelierProgress = Math.round((completedParts / 5) * 100);

  const modalTitle = modal === "characters"
    ? tr("Personnages", "Characters", "Персонажи")
    : modal === "places" ? tr("Lieux et univers", "Places and world", "Места и мир")
    : tr("Intrigue", "Story", "Сюжет");

  return (
    <div className="page-shell atelier-home">
      <div className="page-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <span className="eyebrow">{project.title}</span>
      </div>
      <ProjectTabs projectId={project.id} />

      <section className="atelier-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> {tr("TON ESPACE DE CRÉATION", "YOUR CREATIVE SPACE", "ВАШЕ ТВОРЧЕСКОЕ ПРОСТРАНСТВО")}</div>
          <h1>{tr("Construisons ton histoire.", "Let's build your story.", "Давайте создадим вашу историю.")}</h1>
          <p>{project.originalIdea || project.pitch || tr("Développe les éléments de ton roman à ton rythme. Chaque carte est un espace indépendant que tu peux compléter ou faire enrichir par l'IA.", "Develop your novel at your own pace. Each card is an independent space you can fill in or ask AI to enrich.", "Развивайте роман в своём темпе. Каждая карточка — отдельный раздел, который можно заполнить самостоятельно или попросить ИИ дополнить.")}</p>
        </div>
        <div className="atelier-progress">
          <div className="atelier-progress-ring"><span>{atelierProgress}%</span></div>
          <small>{tr("Univers en construction", "World in progress", "Мир создаётся")}</small>
          <Link href={`/projects/${project.id}/brief`} className="button button-ghost atelier-edit-brief">
            <PenLine size={14} /> {tr("Modifier le brief", "Edit novel brief", "Изменить описание")}
          </Link>
        </div>
      </section>

      <div className="atelier-section-label"><span>{tr("LES ÉLÉMENTS DE TON ROMAN", "THE BUILDING BLOCKS", "ЭЛЕМЕНТЫ РОМАНА")}</span><span>{tr("Choisis une carte pour commencer", "Choose a card to begin", "Выберите карточку, чтобы начать")}</span></div>

      <div className="atelier-card-grid">
        <button type="button" className="atelier-card atelier-card-characters" onClick={openCharacters}>
          <div className="atelier-card-art"><img src="/atelier/characters.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">01 · {tr("LES VOIX", "THE VOICES", "ГОЛОСА")}</span><h2>{tr("Personnages", "Characters", "Персонажи")}</h2><p>{tr("Crée des personnages nuancés, avec leurs envies, leurs failles et leurs secrets.", "Create layered characters with desires, flaws and secrets.", "Создавайте многогранных героев с желаниями, недостатками и тайнами.")}</p><div className="atelier-card-footer"><span><UserRound size={14} /> {(project.characters || []).length} {tr("fiches", "sheets", "карточек")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </button>
        <button type="button" className="atelier-card atelier-card-places" onClick={openPlaces}>
          <div className="atelier-card-art"><img src="/atelier/places.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">02 · {tr("LES DÉCORS", "THE SETTINGS", "МЕСТА ДЕЙСТВИЯ")}</span><h2>{tr("Lieux et univers", "Places and world", "Места и мир")}</h2><p>{tr("Imagine les endroits, leur atmosphère, leur histoire et leurs règles.", "Shape locations, their atmosphere, history and rules.", "Создавайте места, их атмосферу, историю и правила.")}</p><div className="atelier-card-footer"><span><MapPin size={14} /> {(project.locations || []).length} {tr("lieux", "places", "мест")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </button>
        <button type="button" className="atelier-card atelier-card-plot" onClick={openPlot}>
          <div className="atelier-card-art"><img src="/atelier/plot.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">03 · {tr("LE FIL ROUGE", "THE THREAD", "СЮЖЕТНАЯ ЛИНИЯ")}</span><h2>{tr("Intrigue et intentions", "Plot and intent", "Сюжет и замысел")}</h2><p>{tr("Pose le conflit, les thèmes et la direction émotionnelle de ton histoire.", "Define the conflict, themes and emotional direction of your story.", "Определите конфликт, темы и эмоциональное направление истории.")}</p><div className="atelier-card-footer"><span><Compass size={14} /> {project.centralConflict ? tr("Direction posée", "Direction set", "Направление задано") : tr("À explorer", "To explore", "Исследовать")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </button>
        <Link href={`/projects/${project.id}/planning`} className="atelier-card atelier-card-planning">
          <div className="atelier-card-art"><img src="/atelier/planning.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">04 · {tr("L'ARCHITECTURE", "THE STRUCTURE", "СТРУКТУРА")}</span><h2>{tr("Plan du roman", "Story plan", "План романа")}</h2><p>{tr("Organise les chapitres et les scènes. L'IA peut proposer un premier déroulé complet.", "Organize chapters and scenes. AI can propose a complete first outline.", "Организуйте главы и сцены. ИИ может предложить первый полный план.")}</p><div className="atelier-card-footer"><span><FileText size={14} /> {(project.chapters || []).length} {tr("chapitres", "chapters", "глав")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </Link>
        <Link href={`/projects/${project.id}/`} className="atelier-card atelier-card-writing">
          <div className="atelier-card-art"><img src="/atelier/writing.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">05 · {tr("LA PAGE BLANCHE", "THE BLANK PAGE", "ЧИСТАЯ СТРАНИЦА")}</span><h2>{tr("Studio d'écriture", "Writing studio", "Студия письма")}</h2><p>{tr("Écris librement, travaille une scène ou demande à l'IA de poursuivre ton manuscrit.", "Write freely, work on a scene or ask AI to continue your manuscript.", "Пишите свободно, работайте над сценой или попросите ИИ продолжить рукопись.")}</p><div className="atelier-card-footer"><span><PenLine size={14} /> {project.wordCount.toLocaleString()} {tr("mots", "words", "слов")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </Link>
        <Link href={`/projects/${project.id}/generate`} className="atelier-card atelier-card-generate">
          <div className="atelier-card-art"><img src="/atelier/generation.svg" alt="" /></div>
          <div className="atelier-card-content"><span className="atelier-card-kicker">06 · {tr("LE PREMIER JET", "THE FIRST DRAFT", "ПЕРВЫЙ ЧЕРНОВИК")}</span><h2>{tr("Générer le roman", "Generate the novel", "Создать роман")}</h2><p>{tr("Lance la rédaction scène par scène et reprends-la quand tu le souhaites.", "Generate scene by scene and resume whenever you like.", "Создавайте текст сцена за сценой и продолжайте в любое время.")}</p><div className="atelier-card-footer"><span><WandSparkles size={14} /> {tr("Progressif", "Step by step", "Постепенно")}</span><span className="atelier-card-open">{tr("Ouvrir", "Open", "Открыть")} <ArrowRight size={15} /></span></div></div>
        </Link>
      </div>

      {notice && <div className="atelier-toast"><Check size={15} /> {notice}</div>}

      {modal && (
        <div className="atelier-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && !busyField) closeModal(); }}>
          <section className="atelier-modal" role="dialog" aria-modal="true" aria-label={modalTitle}>
            <header className="atelier-modal-header">
              <div>
                <span className="atelier-modal-eyebrow">{tr("ATELIER DE CRÉATION", "CREATIVE WORKSHOP", "ТВОРЧЕСКАЯ МАСТЕРСКАЯ")}</span>
                <h2>{modalTitle}</h2>
                <p>{modal === "characters"
                  ? tr("Chaque personnage possède sa propre fiche. Tu peux la construire ou demander une première proposition.", "Each character has their own sheet. Build it yourself or ask AI for a first proposal.", "У каждого персонажа своя карточка. Создайте её сами или попросите ИИ предложить основу.")
                  : modal === "places"
                    ? tr("Construis des lieux mémorables et cohérents avec ton histoire.", "Build memorable places that fit your story.", "Создавайте запоминающиеся места, соответствующие вашей истории.")
                    : tr("Clarifie ce qui fait avancer ton histoire, sans figer les idées trop tôt.", "Clarify what drives your story without locking ideas too early.", "Определите, что движет историей, не закрепляя идеи слишком рано.")}</p>
              </div>
              <button type="button" className="atelier-modal-close" onClick={closeModal} disabled={busy || Boolean(busyField)} aria-label={tr("Fermer", "Close", "Закрыть")}><X size={19} /></button>
            </header>

            {modal === "characters" && (
              <div className="atelier-modal-body">
                {!characterDraft ? (
                  <>
                    <div className="atelier-modal-toolbar">
                      <span>{(project.characters || []).length} {tr("personnage(s)", "character(s)", "персонажей")}</span>
                      <button className="button button-primary" onClick={() => { originalCharacterRef.current = null; setCharacterDraft(makeCharacter()); setInstruction(""); setError(""); }}><Plus size={15} /> {tr("Créer un personnage", "Create character", "Создать персонажа")}</button>
                    </div>
                    {(project.characters || []).length ? (
                      <div className="atelier-entity-grid">
                        {(project.characters || []).map((character) => (
                          <article className="atelier-entity-card" key={character.id}>
                            <div className="atelier-entity-photo"><img src="/atelier/characters.svg" alt="" /></div>
                            <div className="atelier-entity-copy"><strong>{getCharacterFullName(character) || character.name}</strong><span>{character.role || tr("Rôle à définir", "Role to define", "Роль не определена")}</span><p>{character.personality || character.motivation || tr("Fiche à compléter", "Sheet to complete", "Карточка не заполнена")}</p></div>
                            <div className="atelier-entity-actions"><button onClick={() => { originalCharacterRef.current = character; setCharacterDraft(normalizeCharacterForEditing(character)); }}>{tr("Ouvrir la fiche", "Open sheet", "Открыть карточку")} <ChevronRight size={14} /></button><button className="atelier-delete" onClick={() => deleteCharacter(character.id)} aria-label={tr("Supprimer", "Delete", "Удалить")}><Trash2 size={14} /></button></div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="atelier-empty-card"><UserRound size={27} /><h3>{tr("Ton casting commence ici.", "Your cast starts here.", "Ваш состав персонажей начинается здесь.")}</h3><p>{tr("Crée le protagoniste, puis les personnages qui vont le mettre à l'épreuve.", "Create the protagonist, then the characters who will challenge them.", "Создайте главного героя, а затем персонажей, которые будут его испытывать.")}</p><button className="button button-secondary" onClick={() => { originalCharacterRef.current = null; setCharacterDraft(makeCharacter()); }}><Plus size={14} /> {tr("Ajouter le premier personnage", "Add the first character", "Добавить первого персонажа")}</button></div>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="atelier-modal-backlink" onClick={() => { setCharacterDraft(null); originalCharacterRef.current = null; setError(""); }}>{tr("← Retour aux personnages", "← Back to characters", "← Назад к персонажам")}</button>
                    <div className="atelier-ai-helper">
                      <div className="atelier-ai-helper-icon"><Sparkles size={18} /></div>
                      <div><strong>{tr("Besoin d'un coup de main ?", "Need a creative spark?", "Нужна помощь с идеей?")}</strong><span>{tr("Donne une direction, puis laisse l'IA proposer les champs encore vides.", "Give a direction, then let AI suggest the fields that are still empty.", "Задайте направление, и ИИ предложит заполнить пустые поля.")}</span></div>
                      <button type="button" className="button button-ai" disabled={busy || Boolean(busyField)} onClick={generateCharacter}>{busy ? <LoaderCircle size={14} className="spin" /> : <WandSparkles size={14} />}{tr("Compléter la fiche", "Fill the sheet", "Заполнить карточку")}</button>
                    </div>
                    <label className="atelier-instruction"><span>{tr("Consigne personnelle (facultatif)", "Your direction (optional)", "Ваше пожелание (необязательно)")}</span><input value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder={tr("Ex. : un antagoniste charismatique mais imprévisible…", "e.g. A charismatic but unpredictable antagonist…", "Например: харизматичный, но непредсказуемый антагонист…")} /></label>
                    <div className="atelier-modal-form-grid">{characterFields.map((field) => characterEditorField(field.key, field.label[languageIndex], Boolean(field.multiline)))}</div>
                    {error && <div className="message message-error">{error}</div>}
                    <div className="atelier-modal-footer"><button className="button button-ghost" onClick={() => { setCharacterDraft(null); originalCharacterRef.current = null; }}>{tr("Annuler", "Cancel", "Cancel")}</button><button className="button button-primary" onClick={saveCharacter}><Save size={14} /> {tr("Enregistrer le personnage", "Save character", "Сохранить персонажа")}</button></div>
                  </>
                )}
              </div>
            )}

            {modal === "places" && (
              <div className="atelier-modal-body">
                {!locationDraft ? (
                  <>
                    <div className="atelier-modal-toolbar"><span>{(project.locations || []).length} {tr("lieu(x)", "location(s)", "мест")}</span><button className="button button-primary" onClick={() => { setLocationDraft(makeLocation()); setInstruction(""); setError(""); }}><Plus size={15} /> {tr("Créer un lieu", "Create location", "Создать место")}</button></div>
                    {(project.locations || []).length ? (
                      <div className="atelier-entity-grid">
                        {(project.locations || []).map((location) => (
                          <article className="atelier-entity-card" key={location.id}>
                            <div className="atelier-entity-photo"><img src="/atelier/places.svg" alt="" /></div>
                            <div className="atelier-entity-copy"><strong>{location.name}</strong><span>{location.type || tr("Type à définir", "Type to define", "Тип не определён")}</span><p>{location.description || location.atmosphere || tr("Fiche à compléter", "Sheet to complete", "Карточка не заполнена")}</p></div>
                            <div className="atelier-entity-actions"><button onClick={() => setLocationDraft(location)}>{tr("Ouvrir la fiche", "Open sheet", "Открыть карточку")} <ChevronRight size={14} /></button><button className="atelier-delete" onClick={() => deleteLocation(location.id)} aria-label={tr("Supprimer", "Delete", "Удалить")}><Trash2 size={14} /></button></div>
                          </article>
                        ))}
                      </div>
                    ) : (
                      <div className="atelier-empty-card"><MapPin size={27} /><h3>{tr("Donne une géographie à ton récit.", "Give your story a sense of place.", "Придайте истории географию.")}</h3><p>{tr("Un décor peut devenir un personnage à part entière : ses règles, son passé et son atmosphère influencent l'histoire.", "A setting can become a character in its own right: its rules, history and atmosphere shape the story.", "Место действия может стать самостоятельным персонажем: его правила, прошлое и атмосфера влияют на историю.")}</p><button className="button button-secondary" onClick={() => setLocationDraft(makeLocation())}><Plus size={14} /> {tr("Ajouter le premier lieu", "Add the first location", "Добавить первое место")}</button></div>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="atelier-modal-backlink" onClick={() => { setLocationDraft(null); setError(""); }}>{tr("← Retour aux lieux", "← Back to locations", "← Назад к местам")}</button>
                    <div className="atelier-ai-helper"><div className="atelier-ai-helper-icon"><Sparkles size={18} /></div><div><strong>{tr("Construire un lieu cohérent", "Build a coherent setting", "Создать целостное место")}</strong><span>{tr("L'IA respecte les informations déjà renseignées et complète uniquement les champs vides.", "AI preserves existing details and fills only empty fields.", "ИИ сохраняет уже заданные детали и заполняет только пустые поля.")}</span></div><button type="button" className="button button-ai" disabled={busy || Boolean(busyField)} onClick={generateLocation}>{busy ? <LoaderCircle size={14} className="spin" /> : <WandSparkles size={14} />}{tr("Compléter la fiche", "Fill the sheet", "Заполнить карточку")}</button></div>
                    <label className="atelier-instruction"><span>{tr("Consigne personnelle (facultatif)", "Your direction (optional)", "Ваше пожелание (необязательно)")}</span><input value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder={tr("Ex. : un hôtel isolé, figé dans les années 70…", "e.g. A remote hotel frozen in the 1970s…", "Например: уединённый отель, застывший в 1970-х…")} /></label>
                    <div className="atelier-modal-form-grid">{locationFields.map((field) => locationEditorField(field.key, field.label[languageIndex], Boolean(field.multiline)))}</div>
                    {error && <div className="message message-error">{error}</div>}
                    <div className="atelier-modal-footer"><button className="button button-ghost" onClick={() => setLocationDraft(null)}>{tr("Annuler", "Cancel", "Отмена")}</button><button className="button button-primary" onClick={saveLocation}><Save size={14} /> {tr("Enregistrer le lieu", "Save location", "Сохранить место")}</button></div>
                  </>
                )}
              </div>
            )}

            {modal === "plot" && plotDraft && (
              <div className="atelier-modal-body">
                <div className="atelier-ai-helper"><div className="atelier-ai-helper-icon"><Sparkles size={18} /></div><div><strong>{tr("Faire émerger l'intrigue", "Bring the story into focus", "Прояснить сюжет")}</strong><span>{tr("Les suggestions restent indépendantes : tu peux en accepter une sans modifier les autres.", "Each suggestion is independent: accept one without changing the others.", "Каждое предложение независимо: можно принять одно, не меняя остальные.")}</span></div><button type="button" className="button button-ai" disabled={busy || Boolean(busyField)} onClick={generatePlot}>{busy ? <LoaderCircle size={14} className="spin" /> : <WandSparkles size={14} />}{tr("Proposer les champs vides", "Suggest empty fields", "Предложить для пустых полей")}</button></div>
                <label className="atelier-instruction"><span>{tr("Direction supplémentaire (facultatif)", "Additional direction (optional)", "Дополнительное направление (необязательно)")}</span><input value={instruction} onChange={(event) => setInstruction(event.target.value)} placeholder={tr("Ex. : privilégier le mystère plutôt que l'action…", "e.g. Focus on mystery rather than action…", "Например: сделать упор на тайну, а не на действие…")} /></label>
                <div className="atelier-plot-guidance">
                  <span>{tr("Le résumé complet de l'histoire se modifie dans le brief. Ici, tu règles seulement les repères de l'intrigue.", "The complete story summary is edited in the novel brief. Here, you only adjust the story details.", "Полное изложение истории редактируется в описании романа. Здесь настраиваются только дополнительные элементы сюжета.")}</span>
                  <Link href={`/projects/${project.id}/brief`} className="text-link">{tr("Ouvrir le brief du roman", "Open novel brief", "Открыть описание романа")} →</Link>
                </div>
                <div className="atelier-modal-form-grid atelier-modal-form-single">{plotFields.map((field) => plotEditorField(field.key, field.label[languageIndex], Boolean(field.multiline)))}</div>
                {error && <div className="message message-error">{error}</div>}
                <div className="atelier-modal-footer"><button className="button button-ghost" onClick={closeModal}>{tr("Fermer", "Close", "Закрыть")}</button><button className="button button-primary" onClick={savePlot}><Save size={14} /> {tr("Enregistrer l'intrigue", "Save story direction", "Сохранить сюжет")}</button></div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
