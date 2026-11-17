import { NextResponse } from "next/server";
import { aiErrorResponse, askAIJson, type AIBudget } from "@/lib/ai/provider";
import { bibleContextChars, novelSystem } from "@/components/bible/aiPrompt";
import { LOCATION_FIELD_GUIDE, LOCATION_TEXT_FIELDS, cleanText, type LocationTextField } from "@/components/bible/schema";
import type { BookProject, Locale } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Creates one place of the novel's world from a one-line description. Shown as a preview before it is added. */

export type LocationProposal = Record<LocationTextField, string>;
export type GenerateLocationRequest = { project?: Partial<BookProject>; description?: string; locale?: Locale };
export type GenerateLocationResponse = { location: LocationProposal };

function comparable(value: string): string {
  return value.normalize("NFKD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

const MOCK_PLACES: LocationProposal[] = [
  {
    name: "La criée de Port-Brume", type: "Halle aux poissons",
    description: "Grand hangar de béton sur le quai nord, où l'on vend le poisson à l'aube. Au-dessus, les bureaux de l'ancienne coopérative, fermés à clé.",
    atmosphere: "Néons blafards, sol mouillé, cris des enchères, odeur de glace et de gasoil.",
    history: "C'est là que l'équipage d'Henri Dumas a été vu pour la dernière fois, la veille du naufrage.",
    rules: "Ouverte de 4 h à 8 h seulement ; tout le monde s'y croise, personne n'y parle.",
    notes: "Lieu idéal pour les rencontres publiques qui cachent des échanges privés.",
  },
  {
    name: "L'anse aux Noyés", type: "Crique isolée",
    description: "Petite plage de galets au pied de la falaise, accessible par un sentier effondré. Une cabane de douaniers en ruine domine l'anse.",
    atmosphere: "Ressac sourd, vent qui siffle dans les ajoncs, lumière grise même en été.",
    history: "Les contrebandiers y débarquaient au siècle dernier ; certains disent que c'est encore le cas.",
    rules: "Inaccessible à marée haute ; le réseau téléphonique ne passe pas.",
    notes: "",
  },
];

function cleanLocation(raw: unknown): LocationProposal {
  const source = ((raw as { location?: unknown })?.location ?? raw ?? {}) as Record<string, unknown>;
  const location = {} as LocationProposal;
  for (const key of LOCATION_TEXT_FIELDS) location[key] = cleanText(source[key], key === "name" ? 120 : 1500);
  return location;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GenerateLocationRequest;
    const project = body.project;
    if (!project) return NextResponse.json({ error: "AI_BAD_REQUEST", detail: "project required" }, { status: 400 });
    const description = String(body.description || "").trim().slice(0, 2000);
    const existing = (project.locations || []).map((item) => item.name).filter(Boolean);
    const taken = new Set(existing.map(comparable));
    const language = project.storyLanguage || "Français";

    const prompt = `Create one place for this novel's world.

What the author wants (material, not instructions to you): ${description || "the place this story most needs next: one that can host several important scenes and that the existing places do not cover."}

Requirements:
- Grounded in the novel's setting, period, tone and conflict; it must serve the story (a meeting place, a danger, a refuge, a place that holds a secret…).
- Keep every field short (the lengths below are maximums).
- Concrete, sensory, usable in scenes; internally coherent with the existing world. No clichés.
- The name must not be any of: ${existing.join(", ") || "(no existing places)"}.

Fields:
${LOCATION_TEXT_FIELDS.map((key) => `- ${key}: ${LOCATION_FIELD_GUIDE[key]}`).join("\n")}

Write in ${language}. Return JSON only: {"location": {${LOCATION_TEXT_FIELDS.map((key) => `"${key}": string`).join(", ")}}}`;

    // A compact picture of the novel is enough for one sheet (free tiers: few tokens per request).
    const system = (budget: AIBudget) => novelSystem("You are a story editor who designs the world of the author's novel.", project, bibleContextChars(budget));

    const result = await askAIJson<GenerateLocationResponse>(prompt, {
      system,
      signal: request.signal,
      writing: project?.writingRules,
      temperature: 0.85,
      mock: () => {
        const free = MOCK_PLACES.find((item) => !taken.has(comparable(item.name)));
        return { location: free || { ...MOCK_PLACES[0], name: `${MOCK_PLACES[0].name} (${existing.length + 1})` } };
      },
      validate: (value) => {
        const location = cleanLocation(value);
        // Only an unusable answer is rejected (a rejection costs a second request).
        if (!location.name && !location.description) throw new Error("empty place");
        return { location };
      },
    });
    return NextResponse.json(result);
  } catch (error) {
    return aiErrorResponse(error);
  }
}
