"use client";

import { useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LoaderCircle, Plus, Save, Sparkles, Trash2, UserRound } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, Character } from "@/lib/types";
import { getCharacterFullName, normalizeCharacterForEditing, synchronizeCharacterRename } from "@/lib/characters";

type CharacterFieldKey = Exclude<keyof Character, "id" | "name" | "nameHistory">;

const emptyCharacter = (): Character => ({ id: crypto.randomUUID(), name: "", firstName: "", lastName: "", role: "", age: "", gender: "", profession: "", appearance: "", personality: "", motivation: "", fear: "", flaw: "", secret: "", arc: "", voice: "", notes: "" });

const characterFields: Array<{ key: CharacterFieldKey; label: string; multiline?: boolean }> = [
  { key: "firstName", label: "Prénom" },
  { key: "lastName", label: "Nom de famille" },
  { key: "role", label: "Rôle narratif" },
  { key: "age", label: "Âge" },
  { key: "gender", label: "Sexe / identité" },
  { key: "profession", label: "Profession" },
  { key: "appearance", label: "Apparence", multiline: true },
  { key: "personality", label: "Personnalité", multiline: true },
  { key: "motivation", label: "Motivation", multiline: true },
  { key: "fear", label: "Peur", multiline: true },
  { key: "flaw", label: "Défaut", multiline: true },
  { key: "secret", label: "Secret", multiline: true },
  { key: "arc", label: "Arc narratif", multiline: true },
  { key: "voice", label: "Voix et manière de parler", multiline: true },
  { key: "notes", label: "Notes", multiline: true },
];

export default function CharactersPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Character | null>(null);
  const originalCharacterRef = useRef<Character | null>(null);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [savedReferenceCount, setSavedReferenceCount] = useState(0);
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  useEffect(() => { getProject(params.id).then((p) => setProject(p ?? null)).finally(() => setLoaded(true)); }, [params.id]);

  function update(key: CharacterFieldKey, value: string) {
    setDraft((current) => {
      if (!current) return current;
      // Editing the name fields must not mutate descriptive text while the user
      // is still typing. The complete rename is applied once, on Save.
      if (key === "firstName") return { ...current, firstName: value, name: [value, current.lastName || ""].filter(Boolean).join(" ") };
      if (key === "lastName") return { ...current, lastName: value, name: [current.firstName || "", value].filter(Boolean).join(" ")};
      return { ...current, [key]: value };
    });
    setSaved(false);
  }

  async function generateCharacter() {
    if (!project || !draft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/generate-character", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, draft, instruction, existing: project.characters || [] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      setDraft((current) => {
        if (!current) return current;
        let next = { ...current };
        for (const key of ["firstName", "lastName", "role", "age", "gender", "profession", "appearance", "personality", "motivation", "fear", "flaw", "secret", "arc", "voice", "notes"] as const) {
          if (!String(current[key] || "").trim() && data.character?.[key]) {
            if (key === "firstName") next = { ...next, firstName: String(data.character[key]), name: [String(data.character[key]), next.lastName || ""].filter(Boolean).join(" ") };
            else if (key === "lastName") next = { ...next, lastName: String(data.character[key]), name: [next.firstName || "", String(data.character[key])].filter(Boolean).join(" ")};
            else next = { ...next, [key]: String(data.character[key]) };
          }
        }
        return next;
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }


  async function suggestField(key: CharacterFieldKey, label: string) {
    if (!project || !draft) return;
    setBusyField(key); setError("");
    try {
      const response = await fetch("/api/ai/suggest-entity-field", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entity: "character", fieldKey: key, fieldLabel: label, project, draft, instruction }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      update(key, String(data.value || "").trim());
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusyField(null); }
  }

  async function saveCharacter() {
    if (!project || !draft) return;
    const normalized: Character = {
      ...draft,
      name: [draft.firstName || "", draft.lastName || ""].filter(Boolean).join(" ").trim(),
    };
    if (!normalized.firstName?.trim()) {
      setError(tr("Le prénom est nécessaire pour enregistrer le personnage.", "A first name is required to save this character.", "Для сохранения персонажа необходимо имя."));
      return;
    }
    const previous = (project.characters || []).find((character) => character.id === normalized.id);
    const synchronized = synchronizeCharacterRename(project, previous, normalized);
    const updated = { ...synchronized.project, updatedAt: new Date().toISOString() };
    await saveProject(updated);
    setProject(updated);
    setDraft(null);
    originalCharacterRef.current = null;
    setSavedReferenceCount(synchronized.changedReferences);
    setSaved(true);
    setError("");
  }

  async function removeCharacter(id: string) {
    if (!project || !window.confirm(tr("Supprimer ce personnage ?", "Delete this character?", "Удалить этого персонажа?"))) return;
    const updated = { ...project, characters: (project.characters || []).filter((c) => c.id !== id), updatedAt: new Date().toISOString() };
    await saveProject(updated); setProject(updated);
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  const field = (key: CharacterFieldKey, label: string, multiline = false) => (
    <div className="form-field" key={key}><div className="field-heading"><label htmlFor={`character-${key}`}>{label}</label><button type="button" className="field-ai-button" disabled={busyField !== null || busy} onClick={() => suggestField(key, label)}>{busyField === key ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}{String(draft?.[key] || "").trim() ? tr("Remplacer avec l'IA", "Replace with AI", "Заменить с помощью ИИ") : tr("Proposer avec l'IA", "Suggest with AI", "Предложить с ИИ")}</button></div>{multiline ? <textarea id={`character-${key}`} rows={3} value={draft?.[key] || ""} onChange={(e) => update(key, e.target.value)} /> : <input id={`character-${key}`} value={draft?.[key] || ""} onChange={(e) => update(key, e.target.value)} />}</div>
  );

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      {saved && <div className="message message-success">{savedReferenceCount > 0
        ? tr(
            `Fiche enregistrée. ${savedReferenceCount} champ(s) du projet ont été mis à jour.`,
            `Character sheet saved. ${savedReferenceCount} project field(s) updated.`,
            `Карточка сохранена. Обновлено полей проекта: ${savedReferenceCount}.`,
          )
        : tr(
            "Fiche enregistrée. Aucun autre champ ne contenait l'ancien nom.",
            "Character sheet saved. No other field contained the previous name.",
            "Карточка сохранена. Другие поля не содержали прежнего имени.",
          )}</div>}
      <div className="project-page-heading"><div><div className="eyebrow">{tr("BIBLE NARRATIVE", "CHARACTER BIBLE", "БИБЛИЯ ПЕРСОНАЖЕЙ")}</div><h1>{tr("Personnages", "Characters", "Персонажи")}</h1><p>{tr("Créez des personnages profonds et suivez leurs motivations, secrets et évolutions.", "Build layered characters and track their motivations, secrets and arcs.", "Создавайте многогранных персонажей и отслеживайте их мотивы, секреты и развитие.")}</p></div><button className="button button-secondary" onClick={() => { originalCharacterRef.current = null; setDraft(emptyCharacter()); setSaved(false); setError(""); }}><Plus size={15} /> {tr("Ajouter", "Add character", "Добавить")}</button></div>

      {draft && (
        <section className="entity-editor">
          <div className="entity-editor-top"><div><h2>{tr("Nouvelle fiche personnage", "New character sheet", "Новая карточка персонажа")}</h2><p>{tr("Remplissez les champs ou demandez à l'IA de proposer une fiche complète.", "Fill in the fields or ask AI to propose a complete character.", "Заполните поля или попросите ИИ создать полную карточку.")}</p></div><button className="button button-ai" onClick={generateCharacter} disabled={busy || busyField !== null}>{busy ? <LoaderCircle size={15} className="spin" /> : <Sparkles size={15} />}{tr("Compléter les champs vides", "Fill empty fields", "Заполнить пустые поля")}</button></div>
          <label className="form-field"><span>{tr("Consigne pour l'IA", "AI direction", "Указание для ИИ")}</span><input value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={tr("Ex. : antagoniste ambigu, ancien médecin…", "e.g. morally ambiguous antagonist, former doctor…", "Например: неоднозначный антагонист, бывший врач…")} /></label>
          <div className="form-grid character-fields">
            {characterFields.map((item) => field(item.key, item.key === "firstName"
              ? tr("Prénom", "First name", "Имя")
              : item.key === "lastName"
                ? tr("Nom de famille", "Last name", "Фамилия")
                : item.key === "role"
                  ? tr("Rôle narratif", "Narrative role", "Роль в сюжете")
                  : item.key === "age"
                    ? tr("Âge", "Age", "Возраст")
                    : item.key === "gender"
                      ? tr("Sexe / identité", "Sex / identity", "Пол / идентичность")
                      : item.key === "profession"
                        ? tr("Profession", "Profession", "Профессия")
                        : item.key === "appearance"
                          ? tr("Apparence", "Appearance", "Внешность")
                          : item.key === "personality"
                            ? tr("Personnalité", "Personality", "Характер")
                            : item.key === "motivation"
                              ? tr("Motivation", "Motivation", "Мотивация")
                              : item.key === "fear"
                                ? tr("Peur", "Fear", "Страх")
                                : item.key === "flaw"
                                  ? tr("Défaut", "Flaw", "Недостаток")
                                  : item.key === "secret"
                                    ? tr("Secret", "Secret", "Секрет")
                                    : item.key === "arc"
                                      ? tr("Arc narratif", "Character arc", "Арка персонажа")
                                      : item.key === "voice"
                                        ? tr("Voix et manière de parler", "Voice and speech", "Речь и манера общения")
                                        : tr("Notes", "Notes", "Заметки"), Boolean(item.multiline)))}
          </div>
          {error && <div className="message message-error">{error}</div>}
          <div className="entity-editor-footer"><button className="button button-ghost" onClick={() => { setDraft(null); originalCharacterRef.current = null; }}>{tr("Annuler", "Cancel", "Отмена")}</button><button className="button button-primary" onClick={saveCharacter}><Save size={14} /> {tr("Enregistrer le personnage", "Save character", "Сохранить персонажа")}</button></div>
        </section>
      )}

      <div className="entity-grid">
        {(project.characters || []).map((character) => (
          <article className="entity-card" key={character.id}>
            <div className="entity-card-icon"><UserRound size={20} /></div><div className="entity-card-body"><h3>{getCharacterFullName(character) || character.name}</h3><span>{character.role || character.profession}</span><p>{character.motivation || character.personality || character.appearance}</p><div className="entity-card-tags">{character.age && <small>{character.age}</small>}{character.profession && <small>{character.profession}</small>}</div></div>
            <div className="entity-card-actions"><button onClick={() => { originalCharacterRef.current = character; setDraft(normalizeCharacterForEditing(character)); }}>{tr("Modifier", "Edit", "Изменить")}</button><button onClick={() => removeCharacter(character.id)} aria-label={tr("Supprimer", "Delete", "Удалить")}><Trash2 size={14} /></button></div>
          </article>
        ))}
      </div>
      {!project.characters?.length && !draft && <div className="empty-state"><div className="empty-icon"><UserRound size={24} /></div><h3>{tr("Aucun personnage enregistré", "No characters yet", "Персонажей пока нет")}</h3><p>{tr("Ajoutez votre premier personnage ou laissez l'IA en imaginer un à partir du pitch.", "Add your first character or let AI create one from the story pitch.", "Добавьте первого персонажа или попросите ИИ создать его по описанию истории.")}</p><button className="button button-primary" onClick={() => { originalCharacterRef.current = null; setDraft(emptyCharacter()); }}><Plus size={15} /> {tr("Créer un personnage", "Create character", "Создать персонажа")}</button></div>}
    </div>
  );
}
