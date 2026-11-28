"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Plus, UsersRound } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AIButton, EmptyState, PageHeader, useConfirm, useToast } from "@/components/ui";
import { CharacterSheet } from "@/components/bible/CharacterSheet";
import { CreateWithAIDialog } from "@/components/bible/CreateWithAIDialog";
import { MasterDetail, type EntityListItem } from "@/components/bible/MasterDetail";
import { characterSearchNames, emptyCharacter, scenesMentioning } from "@/components/bible/entities";
import type { CharacterTextField } from "@/components/bible/schema";
import { useSelection } from "@/components/bible/useSelection";
import { useWide } from "@/components/bible/useWide";
import type { CharacterProposal } from "@/app/api/ai/generate-character/route";
import { getCharacterFullName, getCharacterNameParts, renameCharacterSheetOnly, synchronizeCharacterRename } from "@/lib/characters";
import type { BookProject, Character } from "@/lib/types";
import styles from "@/components/bible/bible.module.css";

/** Personnages: the cast of the novel, one sheet per character. The assistant reads these sheets to stay consistent. */
export function CharactersScreen() {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const wide = useWide();
  const latest = useRef(project);
  latest.current = project;
  const [creating, setCreating] = useState(false);
  const [freshId, setFreshId] = useState<string | null>(null);

  const exists = useCallback((id: string) => latest.current.characters.some((item) => item.id === id), []);
  const [selectedId, select] = useSelection("character", exists);
  const characters = project.characters;
  const shown = characters.find((item) => item.id === selectedId) || (wide ? characters[0] : undefined);

  const items = useMemo<EntityListItem[]>(() => characters.map((character) => ({
    id: character.id,
    name: getCharacterFullName(character) || character.name,
    meta: character.role,
    essence: character.motivation || character.personality || character.profession || character.appearance,
  })), [characters]);

  const appearances = useMemo(() => (shown ? scenesMentioning(project, characterSearchNames(shown)) : []), [project, shown]);

  const changeCharacter = useCallback((id: string, fields: Partial<Character>) => {
    update((current) => ({ ...current, characters: current.characters.map((item) => (item.id === id ? { ...item, ...fields } : item)) }));
  }, [update]);

  function addCharacter(character: Character, focusName: boolean) {
    update((current) => ({ ...current, characters: [...current.characters, character] }));
    setFreshId(focusName ? character.id : null);
    select(character.id);
  }

  async function rename(id: string, firstName: string, lastName: string) {
    const snapshot = latest.current;
    const previous = snapshot.characters.find((item) => item.id === id);
    if (!previous) return;
    const before = getCharacterNameParts(previous);
    if (before.firstName === firstName && before.lastName === lastName) return;
    const updated: Character = { ...previous, firstName, lastName, name: [firstName, lastName].filter(Boolean).join(" ") };
    const oldName = getCharacterFullName(previous);
    const newName = getCharacterFullName(updated);
    const dryRun = synchronizeCharacterRename(snapshot, previous, updated);

    if (!oldName || dryRun.changedOutsideSheet === 0) {
      update((current) => synchronizeCharacterRename(current, current.characters.find((item) => item.id === id) || previous, updated).project);
      return;
    }

    // The sheet is renamed at once (nothing typed is ever lost), then the author decides about the manuscript.
    update((current) => renameCharacterSheetOnly(current, previous, updated));
    const count = dryRun.changedOutsideSheet;
    const accepted = await confirm({
      title: tr("Mettre à jour le roman ?", "Update the novel?", "Обновить роман?"),
      description: count === 1
        ? tr(`« ${oldName} » apparaît dans 1 texte du roman (scène, synopsis ou plan). Le remplacer par « ${newName} » ? Sinon, seule la fiche est renommée.`, `“${oldName}” appears in 1 text of the novel (scene, synopsis or outline). Replace it with “${newName}”? Otherwise only the sheet is renamed.`, `«${oldName}» встречается в 1 тексте романа (сцена, синопсис или план). Заменить на «${newName}»? Иначе будет переименована только карточка.`)
        : tr(`« ${oldName} » apparaît dans ${count} textes du roman (scènes, synopsis, plan…). Les mettre à jour avec « ${newName} » ? Sinon, seule la fiche est renommée.`, `“${oldName}” appears in ${count} texts of the novel (scenes, synopsis, outline…). Update them to “${newName}”? Otherwise only the sheet is renamed.`, `«${oldName}» встречается в текстах романа (${count}): сцены, синопсис, план… Заменить на «${newName}»? Иначе будет переименована только карточка.`),
      confirmLabel: count === 1 ? tr("Mettre à jour 1 texte", "Update 1 text", "Обновить 1 текст") : tr(`Mettre à jour ${count} textes`, `Update ${count} texts`, `Обновить тексты (${count})`),
      cancelLabel: tr("La fiche seulement", "The sheet only", "Только карточку"),
    });
    // Undo reverses the rename itself, so edits made since are kept.
    const sheetNow = (current: typeof snapshot) => current.characters.find((item) => item.id === id) || updated;
    const reverted = { firstName: previous.firstName, lastName: previous.lastName, name: previous.name };
    // The name history is put back as it was: an undone rename leaves no trace.
    const keepHistory = (project: typeof snapshot) => ({ ...project, characters: project.characters.map((item) => (item.id === id ? { ...item, nameHistory: previous.nameHistory } : item)) });
    if (accepted) {
      update((current) => synchronizeCharacterRename(current, previous, current.characters.find((item) => item.id === id) || updated).project);
      const undo = { label: tr("Annuler", "Undo", "Отменить"), onClick: () => update((current) => keepHistory(synchronizeCharacterRename(current, sheetNow(current), { ...sheetNow(current), ...reverted }).project)) };
      toast(count === 1 ? tr("1 texte mis à jour", "1 text updated", "Обновлён 1 текст") : tr(`${count} textes mis à jour`, `${count} texts updated`, `Обновлено текстов: ${count}`), { tone: "success", action: undo });
    } else {
      const undo = { label: tr("Annuler", "Undo", "Отменить"), onClick: () => update((current) => keepHistory(renameCharacterSheetOnly(current, sheetNow(current), { ...sheetNow(current), ...reverted }))) };
      toast(tr("Seule la fiche a été renommée", "Only the sheet was renamed", "Переименована только карточка"), { action: undo });
    }
  }

  function remove(character: Character) {
    const index = latest.current.characters.findIndex((item) => item.id === character.id);
    const linkedEvents = latest.current.timelineEvents.filter((event) => event.characterIds.includes(character.id)).map((event) => event.id);
    update((current) => ({
      ...current,
      characters: current.characters.filter((item) => item.id !== character.id),
      timelineEvents: current.timelineEvents.map((event) => (event.characterIds.includes(character.id) ? { ...event, characterIds: event.characterIds.filter((id) => id !== character.id) } : event)),
    }));
    select(null);
    const name = getCharacterFullName(character) || tr("Personnage", "Character", "Персонаж");
    toast(tr(`« ${name} » supprimé`, `“${name}” deleted`, `«${name}» удалён`), {
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => {
          update((current) => restoreCharacter(current, character, index, linkedEvents));
          select(character.id);
        },
      },
    });
  }

  const suggest = useCallback((fieldKey: CharacterTextField, draft: Character) => ({
    key: fieldKey,
    label: tr("Suggérer", "Suggest", "Предложить"),
    path: "/api/ai/suggest-entity-field",
    body: () => ({ project: latest.current, entity: "character", draft, fieldKey }),
  }), [tr]);

  const header = (
    <PageHeader
      title={tr("Personnages", "Characters", "Персонажи")}
      subtitle={tr("Qui ils sont, ce qu’ils veulent, ce qu’ils cachent. L’assistant s’appuie sur ces fiches pour rester cohérent.", "Who they are, what they want, what they hide. The assistant relies on these sheets to stay consistent.", "Кто они, чего хотят, что скрывают. Помощник опирается на эти карточки, чтобы не противоречить себе.")}
      actions={characters.length ? (
        <>
          <AIButton onClick={() => setCreating(true)}>{tr("Créer avec l’IA", "Create with AI", "Создать с ИИ")}</AIButton>
          <button type="button" className="btn btn-primary" onClick={() => addCharacter(emptyCharacter(), true)}>
            <Plus size={16} aria-hidden="true" />{tr("Nouveau personnage", "New character", "Новый персонаж")}
          </button>
        </>
      ) : undefined}
    />
  );

  return (
    <div className={`page page-wide ${styles.bibleScreen}`}>
      {header}
      {characters.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<UsersRound size={26} />}
            title={tr("Aucun personnage pour l’instant", "No characters yet", "Персонажей пока нет")}
            description={tr("Une fiche par personnage : identité, désirs, failles, manière de parler. L’assistant s’en sert pour écrire des scènes fidèles à ce que vous avez décidé.", "One sheet per character: identity, desires, flaws, way of speaking. The assistant uses them to write scenes that stay true to what you decided.", "Одна карточка на персонажа: личность, желания, слабости, манера речи. Помощник опирается на них, чтобы сцены соответствовали вашему замыслу.")}
            actions={(
              <>
                <button type="button" className="btn btn-primary" onClick={() => addCharacter(emptyCharacter(), true)}>{tr("Créer un personnage", "Create a character", "Создать персонажа")}</button>
                <AIButton onClick={() => setCreating(true)}>{tr("Créer avec l’IA", "Create with AI", "Создать с ИИ")}</AIButton>
              </>
            )}
          />
        </div>
      ) : (
        <MasterDetail
          label={tr("Personnages", "Characters", "Персонажи")}
          items={items}
          selectedId={selectedId}
          shownId={shown?.id ?? null}
          onSelect={(id) => { setFreshId(null); select(id); }}
          onBack={() => select(null)}
          untitled={tr("Sans nom", "Unnamed", "Без имени")}
          listActions={<span className="caption">{characters.length === 1 ? tr("1 personnage", "1 character", "1 персонаж") : tr(`${characters.length} personnages`, `${characters.length} characters`, `Персонажей: ${characters.length}`)}</span>}
        >
          {shown && (
            <CharacterSheet
              key={shown.id}
              character={shown}
              isNew={freshId === shown.id}
              projectId={project.id}
              appearances={appearances}
              onChange={(fields) => changeCharacter(shown.id, fields)}
              onRename={(first, last) => { void rename(shown.id, first, last); }}
              onDelete={() => remove(shown)}
              suggest={suggest}
            />
          )}
        </MasterDetail>
      )}

      <CreateWithAIDialog<CharacterProposal>
        open={creating}
        onClose={() => setCreating(false)}
        title={tr("Créer un personnage avec l’IA", "Create a character with AI", "Создать персонажа с ИИ")}
        description={tr("Décrivez-le en une ligne ; l’IA propose une fiche complète, accordée à votre roman.", "Describe them in one line; the AI drafts a complete sheet that fits your novel.", "Опишите его одной строкой — ИИ предложит полную карточку, согласованную с романом.")}
        fieldLabel={tr("Qui est-ce ?", "Who is it?", "Кто это?")}
        placeholder={tr("Ex. : la voisine qui sait tout et ne dit rien", "e.g. the neighbour who knows everything and says nothing", "Например: соседка, которая всё знает и молчит")}
        hint={tr("Laissez vide pour que l’IA propose le personnage dont l’histoire a le plus besoin.", "Leave empty to let the AI propose the character the story needs most.", "Оставьте пустым — ИИ предложит персонажа, который больше всего нужен истории.")}
        path="/api/ai/generate-character"
        body={(description) => ({ project: latest.current, description })}
        pick={(data) => (data as { character?: CharacterProposal }).character || null}
        renderPreview={(character) => <CharacterPreview character={character} taken={characters.some((item) => (getCharacterFullName(item) || item.name).toLocaleLowerCase() === character.name.toLocaleLowerCase())} />}
        addLabel={tr("Ajouter le personnage", "Add the character", "Добавить персонажа")}
        onAdd={(character) => addCharacter(emptyCharacter(character), false)}
      />
    </div>
  );
}

function restoreCharacter(project: BookProject, character: Character, index: number, eventIds: string[]): BookProject {
  if (project.characters.some((item) => item.id === character.id)) return project;
  const characters = [...project.characters];
  characters.splice(Math.min(Math.max(index, 0), characters.length), 0, character);
  return {
    ...project,
    characters,
    timelineEvents: project.timelineEvents.map((event) => (eventIds.includes(event.id) && !event.characterIds.includes(character.id) ? { ...event, characterIds: [...event.characterIds, character.id] } : event)),
  };
}

function CharacterPreview({ character, taken }: { character: CharacterProposal; taken: boolean }) {
  const { tr } = useLocale();
  const rows: Array<[string, string]> = [
    [tr("Rôle", "Role", "Роль"), character.role],
    [tr("Identité", "Identity", "Личность"), [character.age, character.gender, character.profession].filter(Boolean).join(" · ")],
    [tr("Apparence", "Appearance", "Внешность"), character.appearance],
    [tr("Personnalité", "Personality", "Характер"), character.personality],
    [tr("Ce qu’il ou elle veut", "What they want", "Чего хочет"), character.motivation],
    [tr("Secret", "Secret", "Секрет"), character.secret],
    [tr("Arc", "Arc", "Арка"), character.arc],
  ];
  return (
    <>
      <h3 className={styles.previewTitle}>{character.name}</h3>
      {taken && <p className={styles.aiError}>{tr("Un personnage porte déjà ce nom : demandez une autre proposition ou renommez la fiche ensuite.", "A character already has this name: ask for another proposal or rename the sheet afterwards.", "Персонаж с таким именем уже есть: запросите другой вариант или переименуйте карточку позже.")}</p>}
      <dl className={styles.previewList}>
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <p className="caption">{tr("Vous pourrez tout modifier une fois la fiche ajoutée.", "You can change everything once the sheet is added.", "После добавления всё можно изменить.")}</p>
    </>
  );
}
