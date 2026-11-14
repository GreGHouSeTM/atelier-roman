import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { askGemini, extractJson, getAIHttpStatus } from "@/lib/gemini";
import type { BookProject, Chapter, Location, PlotThread, Scene, TimelineEvent } from "@/lib/types";
import { validateEditorialChange, type EditorialChange, type EditorialAppendChange, type EditorialCollection } from "@/lib/editorial-changes";

export const runtime = "nodejs";

type IssueInput = {
  severity?: "high" | "medium" | "suggestion";
  title?: string;
  detail?: string;
  chapterNumber?: number | null;
  recommendation?: string;
};

type RawChange = {
  kind?: "replace" | "append";
  collection?: string;
  entityId?: string;
  field?: string;
  before?: string;
  after?: string;
  beforeCount?: number;
  items?: Array<Record<string, unknown>>;
  label?: string;
  reason?: string;
};

const appendCollections = new Set(["chapters", "locations", "plotThreads", "timelineEvents"]);
const text = (value: unknown) => typeof value === "string" ? value.trim() : "";

function normalizeChapter(raw: Record<string, unknown>, number: number): Chapter | null {
  const title = text(raw.title);
  const summary = text(raw.summary);
  const objective = text(raw.objective);
  const turningPoint = text(raw.turningPoint);
  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes.slice(0, 4) as Array<Record<string, unknown>> : [];
  const scenes: Scene[] = rawScenes
    .filter((scene) => text(scene.title) && text(scene.summary) && text(scene.objective))
    .map((scene) => ({
      id: randomUUID(),
      title: text(scene.title),
      summary: text(scene.summary),
      objective: text(scene.objective),
      text: "",
      status: "planned",
      wordCount: 0,
    }));
  if (!title || !summary || !objective || !turningPoint || !scenes.length) return null;
  return {
    id: randomUUID(),
    number,
    title,
    summary,
    objective,
    turningPoint,
    wordTarget: Number.isFinite(Number(raw.wordTarget)) && Number(raw.wordTarget) > 0 ? Math.round(Number(raw.wordTarget)) : 2000,
    status: "planned",
    scenes,
  };
}

function comparable(value: string): string {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function normalizeAppendItems(collection: string, items: Array<Record<string, unknown>>, project: BookProject): Array<Record<string, unknown>> {
  if (!appendCollections.has(collection)) return [];
  if (collection === "chapters") {
    const firstNewNumber = Math.max(0, ...project.chapters.map((chapter) => Number(chapter.number) || 0)) + 1;
    return items.slice(0, 3).map((item, index) => normalizeChapter(item, firstNewNumber + index)).filter(Boolean) as unknown as Array<Record<string, unknown>>;
  }
  if (collection === "locations") {
    return items.slice(0, 3).map((item): Location | null => {
      const name = text(item.name);
      if (!name || project.locations.some((location) => comparable(location.name) === comparable(name))) return null;
      return {
        id: randomUUID(), name, type: text(item.type), description: text(item.description),
        atmosphere: text(item.atmosphere), history: text(item.history), rules: text(item.rules), notes: text(item.notes),
      };
    }).filter(Boolean) as unknown as Array<Record<string, unknown>>;
  }
  if (collection === "plotThreads") {
    return items.slice(0, 3).map((item): PlotThread | null => {
      const title = text(item.title);
      const description = text(item.description);
      if (!title || !description || project.plotThreads.some((thread) => comparable(thread.title) === comparable(title))) return null;
      return {
        id: randomUUID(), title, description,
        startChapter: Number.isInteger(Number(item.startChapter)) && Number(item.startChapter) > 0 ? Number(item.startChapter) : null,
        targetResolution: text(item.targetResolution),
        status: "open",
      };
    }).filter(Boolean) as unknown as Array<Record<string, unknown>>;
  }
  return items.slice(0, 3).map((item): TimelineEvent | null => {
    const label = text(item.label);
    const date = text(item.date);
    const description = text(item.description);
    if (!label || !description || project.timelineEvents.some((event) => comparable(event.label) === comparable(label) && event.date === date)) return null;
    return { id: randomUUID(), label, date, description, chapterId: null, characterIds: [] };
  }).filter(Boolean) as unknown as Array<Record<string, unknown>>;
}

function projectContext(project: BookProject) {
  return {
    title: project.title,
    originalIdea: project.originalIdea,
    pitch: project.pitch,
    synopsis: project.synopsis,
    genre: project.genre,
    subgenre: project.subgenre,
    themes: project.themes,
    tone: project.tone,
    setting: project.setting,
    era: project.era,
    protagonistName: project.protagonistName,
    protagonistAge: project.protagonistAge,
    protagonistProfession: project.protagonistProfession,
    centralConflict: project.centralConflict,
    ending: project.ending,
    targetChapters: project.targetChapters,
    targetWords: project.targetWords,
    storyLanguage: project.storyLanguage,
    characters: (project.characters || []).map((character) => ({ ...character })),
    chapters: (project.chapters || []).map((chapter) => ({
      ...chapter,
      scenes: (chapter.scenes || []).map((scene) => ({ ...scene, text: (scene.text || "").slice(0, 1800) })),
    })),
    locations: project.locations || [],
    plotThreads: project.plotThreads || [],
    timelineEvents: project.timelineEvents || [],
    manuscriptExcerpt: (project.manuscript || "").slice(0, 5000),
  };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { project?: BookProject; issue?: IssueInput };
    if (!body.project || !body.issue?.title || !body.issue?.detail) {
      return NextResponse.json({ error: "PROJECT_AND_ISSUE_REQUIRED" }, { status: 400 });
    }

    const project = body.project;
    const issue = body.issue;
    const context = projectContext(project);
    const prompt = [
      "You are a meticulous developmental editor. Prepare a concrete, minimal, reversible correction proposal for exactly the editorial observation below.",
      "Do NOT modify the project. You only propose structured changes for the author to review.",
      "",
      "PROJECT SNAPSHOT (all IDs and current values are authoritative):",
      JSON.stringify(context, null, 2),
      "",
      "OBSERVATION TO ADDRESS:",
      JSON.stringify(issue, null, 2),
      "",
      "AUTHOR'S BOOK LANGUAGE: " + (project.storyLanguage || "French"),
      "",
      "Return exactly this JSON shape:",
      JSON.stringify({
        summary: "One sentence explaining the proposed correction.",
        changes: [{
          kind: "replace",
          collection: "project | characters | chapters | scenes | locations | plotThreads | timelineEvents",
          entityId: "exact existing ID, omitted only for collection=project",
          field: "one editable text field",
          before: "exact current value copied from the project snapshot",
          after: "proposed replacement value",
          label: "human-readable field name",
          reason: "why this change resolves the observation",
        }],
      }, null, 2),
      "For an addition, use kind=append, collection=chapters|locations|plotThreads|timelineEvents, beforeCount=the exact current array length, items=[...], label and reason. Omit entityId and field.",
      "",
      "EDITING RULES:",
      "- Propose only changes that directly address the selected observation. Never make unrelated stylistic edits.",
      "- Each replace change must target an existing object by its exact ID, or a top-level project field. Copy its entire current string exactly into before. Never invent IDs or target fields that are not present.",
      "- Replace only complete string fields. Keep the author's language, tone, facts, point of view and established intentions unless the observation explicitly concerns one of them.",
      "- For name inconsistencies, use the character roster's established full name as the canonical spelling. Replace obsolete names in every affected project text field that you can identify. Do not rename a different character.",
      "- For language inconsistency, translate only the inconsistent field into the project's story language.",
      "- For missing chapter objective, turning point or scene objective, fill those empty fields with specific, concise content grounded in the chapter and synopsis.",
      "- For missing future chapters, add at most three next chapters in synopsis order. Include a title, summary, objective, turningPoint and one to three scenes with title, summary and objective. Do not invent a different ending or contradict later-act events already in the synopsis.",
      "- For empty locations, plotThreads or timelineEvents arrays, add only useful items directly supported by the pitch or synopsis. Do not pad the project with generic filler. At most three items per collection.",
      "- For an ambiguous resolution, preserve the clearest established outcome in the synopsis and propose only the smallest change needed to make the character arc consistent. State the assumption in reason.",
      "- Never delete data, never overwrite a non-empty field with an empty value, and never create or append duplicate items.",
      "- Maximum 12 changes total. If the observation cannot be corrected without making up key story facts, return an empty changes array and explain the missing decision in summary.",
      "- Return JSON only. No Markdown fences.",
    ].join("\n");

    const raw = await askGemini(prompt);
    const parsed = extractJson<{ summary?: string; changes?: RawChange[] }>(raw);
    const changes: EditorialChange[] = [];

    for (const [index, rawChange] of (Array.isArray(parsed.changes) ? parsed.changes : []).entries()) {
      if (changes.length >= 12) break;
      const label = text(rawChange.label);
      const reason = text(rawChange.reason);
      if (!label || !reason) continue;

      if (rawChange.kind === "replace") {
        const collection = rawChange.collection as EditorialCollection;
        const change: EditorialChange = {
          id: "change-" + (index + 1),
          kind: "replace",
          collection,
          entityId: text(rawChange.entityId) || undefined,
          field: text(rawChange.field),
          before: typeof rawChange.before === "string" ? rawChange.before : "",
          after: typeof rawChange.after === "string" ? rawChange.after : "",
          label,
          reason,
        };
        if (validateEditorialChange(project, change)) changes.push(change);
        continue;
      }

      if (rawChange.kind === "append" && appendCollections.has(String(rawChange.collection)) && Array.isArray(rawChange.items)) {
        const collection = rawChange.collection as EditorialAppendChange["collection"];
        const items = normalizeAppendItems(collection, rawChange.items, project);
        const change: EditorialChange = {
          id: "change-" + (index + 1),
          kind: "append",
          collection,
          beforeCount: Number(rawChange.beforeCount),
          items,
          label,
          reason,
        };
        if (validateEditorialChange(project, change)) changes.push(change);
      }
    }

    return NextResponse.json({
      summary: text(parsed.summary) || "Proposition préparée à partir de l'observation sélectionnée.",
      changes,
      rejectedChangeCount: Math.max(0, (parsed.changes || []).length - changes.length),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN_AI_ERROR";
    return NextResponse.json({ error: message }, { status: getAIHttpStatus(error) });
  }
}
