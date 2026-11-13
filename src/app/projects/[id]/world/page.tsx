"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LoaderCircle, MapPin, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProjectTabs } from "@/components/ProjectTabs";
import { getProject, saveProject } from "@/lib/storage";
import type { BookProject, Location } from "@/lib/types";

const emptyLocation = (): Location => ({ id: crypto.randomUUID(), name: "", type: "", description: "", atmosphere: "", history: "", rules: "", notes: "" });

export default function WorldPage() {
  const params = useParams<{ id: string }>();
  const { locale } = useLocale();
  const [project, setProject] = useState<BookProject | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [draft, setDraft] = useState<Location | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyField, setBusyField] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;
  useEffect(() => { getProject(params.id).then((p) => setProject(p ?? null)).finally(() => setLoaded(true)); }, [params.id]);

  const update = (key: keyof Location, value: string) => setDraft((d) => d ? { ...d, [key]: value } : d);


  async function generateLocation() {
    if (!project || !draft) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/ai/generate-location", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project, draft, instruction, existing: project.locations || [] }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      setDraft((current) => {
        if (!current) return current;
        const next = { ...current };
        for (const key of ["name", "type", "description", "atmosphere", "history", "rules", "notes"] as const) {
          if (!String(current[key] || "").trim() && data.location?.[key]) next[key] = String(data.location[key]);
        }
        return next;
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusy(false); }
  }

  async function suggestField(key: keyof Location, label: string) {
    if (!project || !draft) return;
    setBusyField(key); setError("");
    try {
      const response = await fetch("/api/ai/suggest-entity-field", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entity: "location", fieldKey: key, fieldLabel: label, project, draft, instruction }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      update(key, String(data.value || "").trim());
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? tr("Ajoutez GEMINI_API_KEY dans .env.local.", "Add GEMINI_API_KEY to .env.local.", "Добавьте GEMINI_API_KEY в .env.local.") : message);
    } finally { setBusyField(null); }
  }

  async function saveLocation() {
    if (!project || !draft || !draft.name.trim()) { setError(tr("Le lieu doit avoir un nom.", "A location must have a name.", "У места должно быть название.")); return; }
    const locations = [...(project.locations || [])];
    const index = locations.findIndex((l) => l.id === draft.id);
    if (index >= 0) locations[index] = draft; else locations.push(draft);
    const updated = { ...project, locations, updatedAt: new Date().toISOString() };
    await saveProject(updated); setProject(updated); setDraft(null); setError("");
  }

  async function removeLocation(id: string) {
    if (!project || !window.confirm(tr("Supprimer ce lieu ?", "Delete this location?", "Удалить это место?"))) return;
    const updated = { ...project, locations: (project.locations || []).filter((l) => l.id !== id), updatedAt: new Date().toISOString() };
    await saveProject(updated); setProject(updated);
  }

  if (!loaded) return <div className="empty-state"><div className="loading-pulse" /></div>;
  if (!project) return <div className="empty-state"><h3>{tr("Projet introuvable", "Project not found", "Проект не найден")}</h3><Link href="/" className="button button-primary">{tr("Bibliothèque", "Library", "Библиотека")}</Link></div>;

  const field = (key: keyof Location, label: string, multiline = false) => <div className="form-field" key={key}><div className="field-heading"><label htmlFor={`location-${key}`}>{label}</label><button type="button" className="field-ai-button" disabled={busy || busyField !== null} onClick={() => suggestField(key, label)}>{busyField === key ? <LoaderCircle size={12} className="spin" /> : <Sparkles size={12} />}{tr("Proposer avec l'IA", "Suggest with AI", "Предложить с ИИ")}</button></div>{multiline ? <textarea id={`location-${key}`} rows={3} value={draft?.[key] || ""} onChange={(e) => update(key, e.target.value)} /> : <input id={`location-${key}`} value={draft?.[key] || ""} onChange={(e) => update(key, e.target.value)} />}</div>;

  return (
    <div className="project-page">
      <div className="page-topline"><Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link><span className="eyebrow">{project.title}</span></div>
      <ProjectTabs projectId={project.id} />
      <div className="project-page-heading"><div><div className="eyebrow">{tr("BIBLE DE L'UNIVERS", "WORLD BIBLE", "БИБЛИЯ МИРА")}</div><h1>{tr("Univers et lieux", "Worldbuilding", "Мир и локации")}</h1><p>{tr("Décrivez les endroits, leur atmosphère, leur histoire et les règles qui s'y appliquent.", "Describe places, their atmosphere, history and the rules that shape them.", "Опишите места, их атмосферу, историю и действующие в них правила.")}</p></div><button className="button button-secondary" onClick={() => setDraft(emptyLocation())}><Plus size={15} /> {tr("Ajouter un lieu", "Add location", "Добавить место")}</button></div>

      {draft && <section className="entity-editor"><div className="entity-editor-top"><div><h2>{tr("Fiche de lieu", "Location sheet", "Карточка места")}</h2><p>{tr("Un lieu réutilisable dans plusieurs scènes et chapitres.", "A location that can be reused across multiple scenes and chapters.", "Место, которое можно использовать в разных сценах и главах.")}</p></div><button className="button button-ai" onClick={generateLocation} disabled={busy || busyField !== null}>{busy ? <LoaderCircle size={14} className="spin" /> : <Sparkles size={14} />}{tr("Compléter les champs vides", "Fill empty fields", "Заполнить пустые поля")}</button></div>
        <label className="form-field"><span>{tr("Consigne pour l'IA", "AI direction", "Указание для ИИ")}</span><input value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={tr("Ex. : vieille ville portuaire, atmosphère inquiétante…", "e.g. old port town, unsettling atmosphere…", "Например: старый портовый город, тревожная атмосфера…")} /></label>
        <div className="form-grid">{field("name", tr("Nom", "Name", "Название"))}{field("type", tr("Type de lieu", "Location type", "Тип места"))}{field("description", tr("Description", "Description", "Описание"), true)}{field("atmosphere", tr("Ambiance", "Atmosphere", "Атмосфера"), true)}{field("history", tr("Histoire du lieu", "Location history", "История места"), true)}{field("rules", tr("Règles et particularités", "Rules and peculiarities", "Правила и особенности"), true)}{field("notes", tr("Notes", "Notes", "Заметки"), true)}</div>
        {error && <div className="message message-error">{error}</div>}
        <div className="entity-editor-footer"><button className="button button-ghost" onClick={() => setDraft(null)}>{tr("Annuler", "Cancel", "Отмена")}</button><button className="button button-primary" onClick={saveLocation}><Save size={14} /> {tr("Enregistrer le lieu", "Save location", "Сохранить место")}</button></div>
      </section>}

      <div className="entity-grid">
        {(project.locations || []).map((location) => <article className="entity-card" key={location.id}><div className="entity-card-icon"><MapPin size={20} /></div><div className="entity-card-body"><h3>{location.name}</h3><span>{location.type}</span><p>{location.description || location.atmosphere}</p><div className="entity-card-tags">{location.history && <small>{tr("Histoire renseignée", "History added", "История добавлена")}</small>}</div></div><div className="entity-card-actions"><button onClick={() => setDraft(location)}>{tr("Modifier", "Edit", "Изменить")}</button><button onClick={() => removeLocation(location.id)}><Trash2 size={14} /></button></div></article>)}
      </div>
      {!project.locations?.length && !draft && <div className="empty-state"><div className="empty-icon"><MapPin size={24} /></div><h3>{tr("Votre univers est encore vide", "Your world is still empty", "Ваш мир пока пуст")}</h3><p>{tr("Ajoutez des lieux récurrents pour que l'IA conserve leurs descriptions et leurs particularités.", "Add recurring locations so AI can retain their descriptions and defining details.", "Добавьте повторяющиеся места, чтобы ИИ сохранял их описания и особенности.")}</p><button className="button button-primary" onClick={() => setDraft(emptyLocation())}><Plus size={15} /> {tr("Créer un lieu", "Create location", "Создать место")}</button></div>}
    </div>
  );
}
