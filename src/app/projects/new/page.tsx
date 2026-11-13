"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Sparkles, WandSparkles } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { EMPTY_DRAFT, type BookDraft, type BookProject, type CreationMode } from "@/lib/types";
import { saveProject } from "@/lib/storage";

const fields: Array<{ key: keyof BookDraft; type?: "textarea" | "number"; width?: "full"; group: "basic" | "narrative" | "character" | "world" | "production" }> = [
  { key: "title", group: "basic" },
  { key: "subtitle", group: "basic" },
  { key: "pitch", type: "textarea", width: "full", group: "basic" },
  { key: "genre", group: "basic" },
  { key: "tone", group: "basic" },
  { key: "storyLanguage", group: "basic" },
  { key: "targetWords", type: "number", group: "basic" },
  { key: "synopsis", type: "textarea", width: "full", group: "narrative" },
  { key: "subgenre", group: "narrative" },
  { key: "themes", group: "narrative" },
  { key: "pointOfView", group: "narrative" },
  { key: "tense", group: "narrative" },
  { key: "centralConflict", type: "textarea", width: "full", group: "narrative" },
  { key: "ending", group: "narrative" },
  { key: "protagonistName", group: "character" },
  { key: "protagonistAge", type: "number", group: "character" },
  { key: "protagonistProfession", group: "character" },
  { key: "setting", type: "textarea", width: "full", group: "world" },
  { key: "era", group: "world" },
  { key: "targetAudience", group: "world" },
  { key: "styleNotes", type: "textarea", width: "full", group: "production" },
  { key: "targetChapters", type: "number", group: "production" },
];

const labels: Record<keyof BookDraft, string> = {
  title: "title", subtitle: "subtitle", pitch: "pitch", synopsis: "synopsis", genre: "genre", subgenre: "subgenre", themes: "themes", tone: "tone", pointOfView: "pointOfView", tense: "tense", setting: "setting", era: "era", targetAudience: "targetAudience", protagonistName: "protagonistName", protagonistAge: "protagonistAge", protagonistProfession: "protagonistProfession", centralConflict: "centralConflict", ending: "ending", styleNotes: "styleNotes", targetWords: "targetWords", targetChapters: "targetChapters", storyLanguage: "storyLanguage",
};

const simpleKeys: Array<keyof BookDraft> = ["title", "pitch", "genre", "tone", "storyLanguage", "targetWords"];

export default function NewProjectPage() {
  const router = useRouter();
  const { t, locale } = useLocale();
  const [mode, setMode] = useState<CreationMode>("simple");
  const [draft, setDraft] = useState<BookDraft>(EMPTY_DRAFT);
  const storyLanguageTouched = useRef(false);
  useEffect(() => {
    if (storyLanguageTouched.current) return;
    const language = locale === "ru" ? "Русский" : locale === "en" ? "English" : "Français";
    setDraft((current) => ({ ...current, storyLanguage: language }));
  }, [locale]);
  const [busyField, setBusyField] = useState<keyof BookDraft | "all" | null>(null);
  const [instruction, setInstruction] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState(false);

  const visibleFields = useMemo(() => mode === "simple" ? fields.filter((f) => simpleKeys.includes(f.key)) : fields, [mode]);
  const update = (key: keyof BookDraft, value: string) => {
    if (key === "storyLanguage") storyLanguageTouched.current = true;
    setDraft((old) => ({ ...old, [key]: value }));
  };

  const label = (key: keyof BookDraft) => t(labels[key] as never);

  async function suggestField(key: keyof BookDraft) {
    setError(""); setStatus(""); setBusyField(key);
    try {
      const response = await fetch("/api/ai/suggest-field", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fieldKey: key, fieldLabel: label(key), draft, locale, instruction }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      update(key, String(data.value ?? "").trim());
      setStatus(t("generated"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? t("apiMissing") : `${t("aiError")} ${message}`);
    } finally { setBusyField(null); }
  }

  async function generateMissing() {
    setError(""); setStatus(""); setBusyField("all");
    try {
      const response = await fetch("/api/ai/generate-setup", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft, mode, locale, instruction }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "AI_ERROR");
      const proposed = (data.values ?? {}) as Partial<BookDraft>;
      setDraft((current) => {
        const next = { ...current };
        for (const key of Object.keys(EMPTY_DRAFT) as Array<keyof BookDraft>) {
          if (!String(current[key] ?? "").trim() && proposed[key] !== undefined) {
            next[key] = String(proposed[key] ?? "") as never;
          }
        }
        return next;
      });
      setStatus(t("generated"));
    } catch (err) {
      const message = err instanceof Error ? err.message : "AI_ERROR";
      setError(message === "GEMINI_API_KEY_MISSING" ? t("apiMissing") : `${t("aiError")} ${message}`);
    } finally { setBusyField(null); }
  }

  async function createProject() {
    setError("");
    if (!draft.pitch.trim() && !draft.synopsis.trim()) {
      setError(t("requiredPitch")); return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const project: BookProject = {
        ...draft,
        title: draft.title.trim() || (locale === "ru" ? "Новый роман" : locale === "en" ? "New novel" : "Nouveau roman"),
        id: crypto.randomUUID(), createdAt: now, updatedAt: now,
        mode, wordCount: 0, status: "idea", manuscript: "",
        chapters: [],
        characters: draft.protagonistName.trim() ? [{
          id: crypto.randomUUID(), name: draft.protagonistName.trim(), role: locale === "ru" ? "Главный герой" : locale === "en" ? "Protagonist" : "Protagoniste",
          age: draft.protagonistAge, gender: "", profession: draft.protagonistProfession,
          appearance: "", personality: "", motivation: "", fear: "", flaw: "", secret: "", arc: "", voice: "", notes: "",
        }] : [],
        locations: [], plotThreads: [], timelineEvents: [],
      };
      await saveProject(project);
      router.push(`/projects/${project.id}`);
    } catch {
      setError(t("storageError"));
      setSaving(false);
    }
  }

  function renderField(key: keyof BookDraft, type: "textarea" | "number" | undefined, width?: "full") {
    const fieldBusy = busyField === key || busyField === "all";
    const multiline = type === "textarea";
    const placeholder = key === "pitch" ? t("pitchPlaceholder") : (key === "targetWords" ? "80000" : key === "targetChapters" ? "30" : "");
    return (
      <div key={key} className={`form-field ${width === "full" ? "field-full" : ""}`}>
        <div className="field-heading">
          <label htmlFor={`field-${key}`}>{label(key)}</label>
          <button type="button" className="field-ai-button" onClick={() => suggestField(key)} disabled={busyField !== null}>
            {fieldBusy ? <LoaderCircle size={13} className="spin" /> : <Sparkles size={13} />}
            <span>{t("generateField")}</span>
          </button>
        </div>
        {multiline ? (
          <textarea id={`field-${key}`} rows={key === "pitch" ? 3 : 4} value={draft[key]} placeholder={placeholder} onChange={(e) => update(key, e.target.value)} />
        ) : (
          <input id={`field-${key}`} type={type || "text"} min={type === "number" ? 1 : undefined} value={draft[key]} placeholder={placeholder} onChange={(e) => update(key, e.target.value)} />
        )}
        {key === "pitch" && <span className="field-hint">{t("aiFieldHint")}</span>}
      </div>
    );
  }

  return (
    <div className="page-shell narrow-page">
      <div className="page-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {t("backToLibrary")}</Link>
        <span className="eyebrow">{t("newProjectCode")}</span>
      </div>
      <div className="create-header">
        <div className="eyebrow"><span className="eyebrow-line" /> {t("creativeBrief")}</div>
        <h1>{t("newBook")}</h1>
        <p>{t("chooseMode")}</p>
      </div>

      <div className="mode-switch" role="tablist" aria-label={t("chooseMode")}>
        <button type="button" role="tab" aria-selected={mode === "simple"} className={mode === "simple" ? "selected" : ""} onClick={() => setMode("simple")}>
          <span className="mode-icon"><WandSparkles size={18} /></span><span><strong>{t("simpleMode")}</strong><small>{t("simpleDesc")}</small></span>
          {mode === "simple" && <Check className="mode-check" size={17} />}
        </button>
        <button type="button" role="tab" aria-selected={mode === "advanced"} className={mode === "advanced" ? "selected" : ""} onClick={() => setMode("advanced")}>
          <span className="mode-icon"><SettingsIcon /></span><span><strong>{t("advancedMode")}</strong><small>{t("advancedDesc")}</small></span>
          {mode === "advanced" && <Check className="mode-check" size={17} />}
        </button>
      </div>

      <section className="ai-fill-banner">
        <div className="ai-fill-icon"><Sparkles size={20} /></div>
        <div className="ai-fill-copy"><strong>{t("generateAll")}</strong><span>{t("generateAllHint")}</span></div>
        <button type="button" className="button button-ai" onClick={generateMissing} disabled={busyField !== null}>
          {busyField === "all" ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
          {busyField === "all" ? t("generating") : t("completeEmpty")}
        </button>
      </section>

      <div className="instruction-row">
        <label htmlFor="ai-instruction">{locale === "fr" ? "Consigne supplémentaire pour l'IA (facultatif)" : locale === "ru" ? "Дополнительное указание для ИИ (необязательно)" : "Additional direction for AI (optional)"}</label>
        <input id="ai-instruction" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder={locale === "fr" ? "Ex. : une ambiance nordique, réaliste et mélancolique…" : locale === "ru" ? "Например: северная, реалистичная и меланхоличная атмосфера…" : "e.g. A Nordic, realistic and melancholic atmosphere…"} />
      </div>

      <div className="form-section">
        <div className="form-section-title"><span className="section-number">01</span><div><h2>{t("quickStart")}</h2><p>{locale === "fr" ? "Les fondations de votre histoire." : locale === "ru" ? "Основа вашей истории." : "The foundations of your story."}</p></div></div>
        <div className="form-grid">
          {visibleFields.filter((f) => f.group === "basic").map((f) => renderField(f.key, f.type, f.width))}
        </div>
      </div>

      {mode === "advanced" && (
        <>
          <div className="form-section">
            <div className="form-section-title"><span className="section-number">02</span><div><h2>{t("narrative")}</h2><p>{locale === "fr" ? "Structure, point de vue et intentions dramatiques." : locale === "ru" ? "Структура, точка зрения и драматические задачи." : "Structure, point of view and dramatic intent."}</p></div></div>
            <div className="form-grid">{visibleFields.filter((f) => f.group === "narrative").map((f) => renderField(f.key, f.type, f.width))}</div>
          </div>
          <div className="form-section">
            <div className="form-section-title"><span className="section-number">03</span><div><h2>{t("characters")}</h2><p>{locale === "fr" ? "Premier personnage central. Les fiches complètes seront gérées dans le projet." : locale === "ru" ? "Первый центральный персонаж. Полные карточки будут доступны в проекте." : "First central character. Full character sheets will be managed inside the project."}</p></div></div>
            <div className="form-grid">{visibleFields.filter((f) => f.group === "character").map((f) => renderField(f.key, f.type, f.width))}</div>
          </div>
          <div className="form-section">
            <div className="form-section-title"><span className="section-number">04</span><div><h2>{t("world")}</h2><p>{locale === "fr" ? "Où et quand l'histoire prend-elle place ?" : locale === "ru" ? "Где и когда происходит история?" : "Where and when does the story take place?"}</p></div></div>
            <div className="form-grid">{visibleFields.filter((f) => f.group === "world").map((f) => renderField(f.key, f.type, f.width))}</div>
          </div>
          <div className="form-section">
            <div className="form-section-title"><span className="section-number">05</span><div><h2>{t("production")}</h2><p>{locale === "fr" ? "Les paramètres qui guideront la rédaction." : locale === "ru" ? "Параметры, которые будут направлять написание." : "Settings that will guide the writing process."}</p></div></div>
            <div className="form-grid">{visibleFields.filter((f) => f.group === "production").map((f) => renderField(f.key, f.type, f.width))}</div>
          </div>
        </>
      )}

      {error && <div className="message message-error">{error}</div>}
      {status && <div className="message message-success"><Check size={15} /> {status}</div>}

      <div className="form-footer">
        <Link href="/" className="button button-ghost"><ArrowLeft size={15} /> {t("back")}</Link>
        <button type="button" className="button button-primary" onClick={createProject} disabled={saving}>
          {saving ? <LoaderCircle size={16} className="spin" /> : <Check size={16} />}
          {saving ? t("saving") : t("createBook")} <ArrowRight size={16} />
        </button>
      </div>
    </div>
  );
}

function SettingsIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-1.7 2.94-.08-.03a1.7 1.7 0 0 0-1.75.43l-.06.06h-3.4l-.02-.08a1.7 1.7 0 0 0-1.33-1.27l-.09-.02-1.7-2.94.06-.06A1.7 1.7 0 0 0 9.4 14.1v-.2a1.7 1.7 0 0 0-.92-1.51l-.08-.04V9.4l.08-.02a1.7 1.7 0 0 0 1.27-1.33l.02-.09 2.94-1.7.06.06a1.7 1.7 0 0 0 1.88.34l.06-.03 2.94 1.7-.03.08a1.7 1.7 0 0 0 .43 1.75l.06.06v3.4l-.08.02A1.7 1.7 0 0 0 19.4 15Z" transform="translate(-2 -1)"/></svg>;
}
