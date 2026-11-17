"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { MapPin, Plus } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, EmptyState, useToast } from "@/components/ui";
import { CreateWithAIDialog } from "@/components/bible/CreateWithAIDialog";
import { LocationSheet } from "@/components/bible/LocationSheet";
import { MasterDetail, type EntityListItem } from "@/components/bible/MasterDetail";
import { emptyLocation, scenesMentioning } from "@/components/bible/entities";
import type { LocationTextField } from "@/components/bible/schema";
import { useSelection } from "@/components/bible/useSelection";
import { useWide } from "@/components/bible/useWide";
import type { LocationProposal } from "@/app/api/ai/generate-location/route";
import type { Location } from "@/lib/types";
import styles from "@/components/bible/bible.module.css";

/** Lieux: the same master–detail pattern as the characters. */
export function LocationsPanel() {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const wide = useWide();
  const latest = useRef(project);
  latest.current = project;
  const [creating, setCreating] = useState(false);
  const [freshId, setFreshId] = useState<string | null>(null);
  const exists = useCallback((id: string) => latest.current.locations.some((item) => item.id === id), []);
  const [selectedId, select] = useSelection("location", exists);
  const locations = project.locations;
  const shown = locations.find((item) => item.id === selectedId) || (wide ? locations[0] : undefined);

  const items = useMemo<EntityListItem[]>(() => locations.map((location) => ({
    id: location.id,
    name: location.name,
    meta: location.type,
    essence: location.description || location.atmosphere,
    icon: <MapPin size={17} />,
  })), [locations]);

  const appearances = useMemo(() => (shown ? scenesMentioning(project, [shown.name]) : []), [project, shown]);

  function add(location: Location, focusName: boolean) {
    update((current) => ({ ...current, locations: [...current.locations, location] }));
    setFreshId(focusName ? location.id : null);
    select(location.id);
  }

  function change(id: string, fields: Partial<Location>) {
    update((current) => ({ ...current, locations: current.locations.map((item) => (item.id === id ? { ...item, ...fields } : item)) }));
  }

  function remove(location: Location) {
    const index = latest.current.locations.findIndex((item) => item.id === location.id);
    update((current) => ({ ...current, locations: current.locations.filter((item) => item.id !== location.id) }));
    select(null);
    const name = location.name || tr("Lieu", "Place", "Место");
    toast(tr(`« ${name} » supprimé`, `“${name}” deleted`, `«${name}» удалено`), {
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => {
          update((current) => {
            if (current.locations.some((item) => item.id === location.id)) return current;
            const next = [...current.locations];
            next.splice(Math.min(index, next.length), 0, location);
            return { ...current, locations: next };
          });
          select(location.id);
        },
      },
    });
  }

  const suggest = useCallback((fieldKey: LocationTextField, draft: Location) => ({
    key: fieldKey,
    label: tr("Suggérer", "Suggest", "Предложить"),
    path: "/api/ai/suggest-entity-field",
    body: () => ({ project: latest.current, entity: "location", draft, fieldKey }),
  }), [tr]);

  const createButtons = (
    <>
      <AIButton size="sm" onClick={() => setCreating(true)}>{tr("Créer avec l’IA", "Create with AI", "Создать с ИИ")}</AIButton>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => add(emptyLocation(), true)}>
        <Plus size={15} aria-hidden="true" />{tr("Nouveau lieu", "New place", "Новое место")}
      </button>
    </>
  );

  return (
    <>
      {locations.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<MapPin size={26} />}
            title={tr("Aucun lieu pour l’instant", "No places yet", "Мест пока нет")}
            description={tr("Les lieux où se joue l’histoire : ce qu’on y voit, ce qu’on y sent, ce qui s’y est passé, ce qui y est permis. L’assistant s’en sert pour décrire les scènes sans se contredire.", "The places where the story happens: what one sees and feels there, what happened there, what is allowed. The assistant uses them to describe scenes consistently.", "Места, где разворачивается история: что там видно и ощущается, что там происходило, что там позволено. Помощник опирается на них, описывая сцены.")}
            actions={(
              <>
                <button type="button" className="btn btn-primary" onClick={() => add(emptyLocation(), true)}>{tr("Créer un lieu", "Create a place", "Создать место")}</button>
                <AIButton onClick={() => setCreating(true)}>{tr("Créer avec l’IA", "Create with AI", "Создать с ИИ")}</AIButton>
              </>
            )}
          />
        </div>
      ) : (
        <MasterDetail
          label={tr("Lieux", "Places", "Места")}
          items={items}
          selectedId={selectedId}
          shownId={shown?.id ?? null}
          onSelect={(id) => { setFreshId(null); select(id); }}
          onBack={() => select(null)}
          untitled={tr("Lieu sans nom", "Unnamed place", "Место без названия")}
          listActions={<div className={styles.listButtons}>{createButtons}</div>}
        >
          {shown && (
            <LocationSheet
              key={shown.id}
              location={shown}
              isNew={freshId === shown.id}
              projectId={project.id}
              appearances={appearances}
              onChange={(fields) => change(shown.id, fields)}
              onDelete={() => remove(shown)}
              suggest={suggest}
            />
          )}
        </MasterDetail>
      )}
      <CreateWithAIDialog<LocationProposal>
        open={creating}
        onClose={() => setCreating(false)}
        title={tr("Créer un lieu avec l’IA", "Create a place with AI", "Создать место с ИИ")}
        description={tr("Décrivez-le en une ligne ; l’IA propose une fiche complète, accordée à votre roman.", "Describe it in one line; the AI drafts a complete sheet that fits your novel.", "Опишите его одной строкой — ИИ предложит полную карточку, согласованную с романом.")}
        fieldLabel={tr("Quel lieu ?", "Which place?", "Какое место?")}
        placeholder={tr("Ex. : une crique où accostent les bateaux sans nom", "e.g. a cove where nameless boats land", "Например: бухта, куда причаливают безымянные лодки")}
        hint={tr("Laissez vide pour que l’IA propose le lieu dont l’histoire a le plus besoin.", "Leave empty to let the AI propose the place the story needs most.", "Оставьте пустым — ИИ предложит место, которое больше всего нужно истории.")}
        path="/api/ai/generate-location"
        body={(description) => ({ project: latest.current, description })}
        pick={(data) => (data as { location?: LocationProposal }).location || null}
        renderPreview={(location) => (
          <>
            <h3 className={styles.previewTitle}>{location.name}</h3>
            <dl className={styles.previewList}>
              {([
                [tr("Type", "Type", "Тип"), location.type],
                [tr("Description", "Description", "Описание"), location.description],
                [tr("Atmosphère", "Atmosphere", "Атмосфера"), location.atmosphere],
                [tr("Histoire", "History", "История"), location.history],
                [tr("Règles", "Rules", "Правила"), location.rules],
              ] as Array<[string, string]>).filter(([, value]) => value).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </>
        )}
        addLabel={tr("Ajouter le lieu", "Add the place", "Добавить место")}
        onAdd={(location) => add(emptyLocation(location), false)}
      />
    </>
  );
}
