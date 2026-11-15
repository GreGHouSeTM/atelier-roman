"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, BookOpen, CheckCircle2, FileJson, FileText, LoaderCircle, Upload } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { saveProject } from "@/lib/storage";
import { EMPTY_DRAFT, type BookProject } from "@/lib/types";
import { readImportedBookFile } from "@/lib/import-project";

export default function ImportPage() {
  const router = useRouter();
  const { locale } = useLocale();
  const [preview, setPreview] = useState<BookProject | null>(null);
  const [fileName, setFileName] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const tr = (fr: string, en: string, ru: string) => locale === "fr" ? fr : locale === "ru" ? ru : en;

  async function loadFile(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setPreview(null);
    setFileName(file.name);
    try {
      const project = await readImportedBookFile(file);
      setPreview(project);
    } catch (err) {
      const code = err instanceof Error ? err.message : "IMPORT_ERROR";
      const messages: Record<string, [string, string, string]> = {
        FORMAT_NOT_SUPPORTED: ["Format non reconnu. Le fichier JSON doit utiliser le format « atelier-roman-import » version 1. Télécharge le modèle ci-dessous.", "Unsupported format. JSON files must use the “atelier-roman-import” format, version 1. Download the template below.", "Неподдерживаемый формат. JSON должен использовать формат «atelier-roman-import», версия 1. Скачайте шаблон ниже."],
        IMPORT_HAS_NO_CONTENT: ["Le fichier ne contient ni texte, ni résumé, ni chapitre exploitable.", "The file contains no manuscript text, synopsis or usable chapters.", "Файл не содержит текста, синопсиса или глав."],
        IMPORT_INVALID_JSON: ["Le JSON est invalide. Vérifie sa syntaxe ou demande à l'IA de régénérer le fichier au format JSON strict.", "The JSON is invalid. Check its syntax or ask the AI to regenerate a strict JSON file.", "JSON недействителен. Проверьте синтаксис или попросите ИИ создать файл в строгом формате JSON."],
        IMPORT_FILE_EMPTY: ["Le fichier est vide.", "The file is empty.", "Файл пуст."],
        IMPORT_FILE_TOO_LARGE: ["Le fichier dépasse la limite de 25 Mo.", "The file exceeds the 25 MB limit.", "Размер файла превышает 25 МБ."],
      };
      const message = messages[code];
      setError(message ? message[locale === "fr" ? 0 : locale === "ru" ? 2 : 1] : code);
    } finally {
      setBusy(false);
    }
  }

  async function importProject() {
    if (!preview || saving) return;
    setSaving(true);
    setError("");
    try {
      await saveProject(preview);
      router.push("/projects/" + preview.id + "/atelier");
    } catch {
      setError(tr("Impossible d'enregistrer le roman dans cette bibliothèque. Vérifie l'espace disponible dans le navigateur.", "Could not save the novel to this library. Check available browser storage.", "Не удалось сохранить роман в библиотеке. Проверьте доступное место в браузере."));
      setSaving(false);
    }
  }

  function downloadTemplate() {
    const template = {
      format: "atelier-roman-import",
      version: 1,
      project: {
        ...EMPTY_DRAFT,
        title: "Titre du roman",
        subtitle: "",
        pitch: "Une phrase qui présente l'histoire.",
        synopsis: "Résumé global du roman, de son début à sa fin.",
        originalIdea: "Ton idée initiale.",
      },
      characters: [
        {
          id: "personnage-1",
          firstName: "Camille",
          lastName: "Dumas",
          name: "Camille Dumas",
          role: "Protagoniste",
          age: "32",
          gender: "",
          profession: "Journaliste",
          appearance: "",
          personality: "",
          motivation: "",
          fear: "",
          flaw: "",
          secret: "",
          arc: "",
          voice: "",
          notes: "",
        },
      ],
      locations: [],
      plotThreads: [],
      timelineEvents: [],
      chapters: [
        {
          id: "chapitre-1",
          number: 1,
          title: "Le signal",
          summary: "Résumé du chapitre.",
          objective: "Ce que le chapitre doit accomplir.",
          turningPoint: "Ce qui change à la fin du chapitre.",
          wordTarget: 2500,
          scenes: [
            {
              id: "scene-1",
              title: "La découverte",
              summary: "Résumé de la scène.",
              objective: "Objectif dramatique de la scène.",
              text: "Texte intégral de la scène, si elle est déjà rédigée.",
            },
          ],
        },
      ],
      manuscript: "",
    };
    const blob = new Blob([JSON.stringify(template, null, 2)], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "modele-import-atelier-roman.json";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const sceneCount = preview?.chapters.reduce((sum, chapter) => sum + chapter.scenes.length, 0) || 0;
  const sceneWords = preview?.chapters.reduce((sum, chapter) => sum + chapter.scenes.reduce((total, scene) => total + scene.wordCount, 0), 0) || 0;

  return (
    <div className="page-shell import-page">
      <div className="idea-topline">
        <Link href="/" className="back-link"><ArrowLeft size={15} /> {tr("Bibliothèque", "Library", "Библиотека")}</Link>
        <span className="idea-step"><span>IMPORT</span> · {tr("FICHIER EXTERNE", "EXTERNAL FILE", "ВНЕШНИЙ ФАЙЛ")}</span>
      </div>

      <section className="import-hero">
        <div className="eyebrow"><span className="eyebrow-line" /> {tr("CONTENU SANS CONNEXION IA", "CONTENT WITHOUT AN AI API", "КОНТЕНТ БЕЗ API ИИ")}</div>
        <h1>{tr("Apporte ton histoire dans l'atelier.", "Bring your story into the workshop.", "Перенесите свою историю в мастерскую.")}</h1>
        <p>{tr("Tu peux me demander, ou demander à une autre IA, de créer le roman et ses fiches. Tu importes ensuite le fichier ici : aucune clé Gemini ou Groq n'est nécessaire pour cette étape.", "Ask ChatGPT or another AI to create the novel and its planning data, then import the file here. No Gemini or Groq key is needed for this step.", "Попросите ChatGPT или другой ИИ создать роман и его структуру, а затем импортируйте файл сюда. Для этого не нужен ключ Gemini или Groq.")}</p>
      </section>

      <section className="import-format-card">
        <div className="import-format-icon"><FileJson size={22} /></div>
        <div>
          <h2>{tr("Le format conseillé : JSON Atelier Roman", "Recommended format: Atelier Roman JSON", "Рекомендуемый формат: JSON Atelier Roman")}</h2>
          <p>{tr("Un fichier texte structuré qui peut contenir les informations du projet, les personnages, les lieux, les fils narratifs, la chronologie, les chapitres, les scènes et leur texte intégral.", "A structured text file containing project details, characters, locations, plot threads, timeline events, chapters, scenes and their full text.", "Структурированный текстовый файл с данными проекта, персонажами, локациями, сюжетными линиями, хронологией, главами, сценами и полным текстом.")}</p>
          <button className="button button-secondary" type="button" onClick={downloadTemplate}><FileJson size={14} /> {tr("Télécharger le modèle JSON", "Download JSON template", "Скачать шаблон JSON")}</button>
        </div>
      </section>

      <section className="import-upload-card">
        <div className="import-upload-heading">
          <div><div className="eyebrow">{tr("01 / CHOISIR UN FICHIER", "01 / CHOOSE A FILE", "01 / ВЫБЕРИТЕ ФАЙЛ")}</div><h2>{tr("Importer le contenu", "Import content", "Импортировать содержимое")}</h2></div>
          <Upload size={19} />
        </div>
        <label className="import-dropzone">
          <input type="file" accept=".json,.atelier.json,.txt,.md,application/json,text/plain,text/markdown" onChange={(event) => { void loadFile(event.target.files?.[0]); event.currentTarget.value = ""; }} />
          {busy ? <LoaderCircle size={25} className="spin" /> : <FileText size={25} />}
          <strong>{busy ? tr("Lecture du fichier…", "Reading file…", "Чтение файла…") : tr("Choisir un fichier sur ton PC", "Choose a file from your PC", "Выбрать файл на компьютере")}</strong>
          <span>{tr("JSON Atelier Roman, TXT ou Markdown · 25 Mo maximum", "Atelier Roman JSON, TXT or Markdown · 25 MB maximum", "JSON Atelier Roman, TXT или Markdown · максимум 25 МБ")}</span>
        </label>
        {fileName && <div className="import-file-name"><FileText size={14} /> {fileName}</div>}
        {error && <div className="message message-error">{error}</div>}
      </section>

      {preview && (
        <section className="import-preview-card">
          <div className="import-preview-heading">
            <div><div className="eyebrow">{tr("02 / VÉRIFIER AVANT CRÉATION", "02 / REVIEW BEFORE CREATING", "02 / ПРОВЕРЬТЕ ПЕРЕД СОЗДАНИЕМ")}</div><h2>{preview.title}</h2></div>
            <CheckCircle2 size={21} />
          </div>
          <div className="import-preview-stats">
            <div><strong>{preview.chapters.length}</strong><span>{tr("chapitres", "chapters", "глав")}</span></div>
            <div><strong>{sceneCount}</strong><span>{tr("scènes", "scenes", "сцен")}</span></div>
            <div><strong>{preview.characters.length}</strong><span>{tr("personnages", "characters", "персонажей")}</span></div>
            <div><strong>{preview.locations.length}</strong><span>{tr("lieux", "locations", "локаций")}</span></div>
            <div><strong>{(preview.wordCount || 0).toLocaleString(locale === "fr" ? "fr-FR" : locale === "ru" ? "ru-RU" : "en-US")}</strong><span>{tr("mots", "words", "слов")}</span></div>
          </div>
          {preview.pitch && <p className="import-preview-pitch">{preview.pitch}</p>}
          {preview.synopsis && <div className="import-preview-synopsis"><strong>{tr("Synopsis", "Synopsis", "Синопсис")}</strong><p>{preview.synopsis}</p></div>}
          {preview.manuscript.trim() && <div className="import-preview-synopsis"><strong>{tr("Manuscrit libre", "Free manuscript", "Свободная рукопись")}</strong><p>{preview.manuscript.slice(0, 700)}{preview.manuscript.length > 700 ? "…" : ""}</p></div>}
          <p className="import-safe-note">{tr("L'import crée un nouveau projet. Il ne remplace aucun roman existant. Les identifiants internes seront recréés et les données resteront dans la base locale de ce navigateur.", "Import creates a new project. It does not replace any existing novel. Internal IDs are regenerated and data stays in this browser's local database.", "Импорт создаёт новый проект и не заменяет существующие романы. Внутренние идентификаторы будут созданы заново, а данные останутся в локальной базе этого браузера.")}</p>
          <button type="button" className="button button-primary import-confirm-button" onClick={importProject} disabled={saving}>
            {saving ? <LoaderCircle size={15} className="spin" /> : <BookOpen size={15} />}
            {saving ? tr("Enregistrement…", "Saving…", "Сохранение…") : tr("Créer le roman dans Atelier Roman", "Create novel in Atelier Roman", "Создать роман в Atelier Roman")}
          </button>
        </section>
      )}

      <section className="import-help-card">
        <strong>{tr("Et pour un simple fichier TXT ?", "What about a simple TXT file?", "А если это обычный TXT-файл?")}</strong>
        <p>{tr("Un .txt ou .md classique sera importé dans le manuscrit libre. Il ne peut pas remplir automatiquement les personnages et les chapitres, car sa structure n'est pas suffisamment explicite. Pour cela, utilise le modèle JSON.", "A normal .txt or .md file is imported into the free manuscript. It cannot automatically populate character and chapter records because its structure is not explicit enough. Use the JSON template for that.", "Обычный .txt или .md будет импортирован в свободную рукопись. Он не может автоматически заполнить карточки персонажей и глав, поскольку структура не определена. Для этого используйте шаблон JSON.")}</p>
      </section>
    </div>
  );
}
