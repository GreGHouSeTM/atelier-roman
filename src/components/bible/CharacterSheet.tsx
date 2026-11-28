"use client";

import Link from "@/components/AppLink";
import { useEffect, useRef, useState } from "react";
import { MoreHorizontal, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Menu } from "@/components/ui";
import { Avatar } from "@/components/bible/Avatar";
import { SheetGroup } from "@/components/bible/SheetGroup";
import { SuggestField, type SuggestAction } from "@/components/bible/SuggestField";
import type { Appearance } from "@/components/bible/entities";
import type { CharacterTextField } from "@/components/bible/schema";
import { getCharacterNameParts } from "@/lib/characters";
import type { Character } from "@/lib/types";
import styles from "@/components/bible/bible.module.css";

type FieldSpec = { key: CharacterTextField; label: string; kind?: "text" | "long"; placeholder?: string };

/**
 * One character sheet. Every field saves as you type, except the name: a rename is committed when the
 * name fields lose focus (or on Enter), because it may update the manuscript and asks first.
 */
export function CharacterSheet({ character, isNew, projectId, appearances, onChange, onRename, onDelete, suggest }: {
  character: Character;
  /** Just created: the first-name field takes the focus. */
  isNew?: boolean;
  projectId: string;
  appearances: Appearance[];
  onChange: (fields: Partial<Character>) => void;
  onRename: (firstName: string, lastName: string) => void;
  onDelete: () => void;
  /** Builds the AI action of one field. */
  suggest: (fieldKey: CharacterTextField, draft: Character) => SuggestAction;
}) {
  const { tr } = useLocale();
  const stored = getCharacterNameParts(character);
  const [first, setFirst] = useState(stored.firstName);
  const [last, setLast] = useState(stored.lastName);
  const editing = useRef(false);
  const pending = useRef({ first: stored.firstName, last: stored.lastName, dirty: false });
  const renameRef = useRef(onRename);
  renameRef.current = onRename;

  // Follow the stored name when it changes elsewhere (undo, another tab), unless the author is typing it.
  useEffect(() => {
    if (editing.current) return;
    setFirst(stored.firstName);
    setLast(stored.lastName);
    pending.current = { first: stored.firstName, last: stored.lastName, dirty: false };
  }, [stored.firstName, stored.lastName]);

  // Leaving the sheet with an uncommitted name still commits it.
  useEffect(() => () => {
    if (pending.current.dirty) renameRef.current(pending.current.first, pending.current.last);
  }, [character.id]);

  function edit(nextFirst: string, nextLast: string) {
    editing.current = true;
    setFirst(nextFirst);
    setLast(nextLast);
    pending.current = { first: nextFirst, last: nextLast, dirty: nextFirst.trim() !== stored.firstName || nextLast.trim() !== stored.lastName };
  }

  function commit() {
    editing.current = false;
    if (!pending.current.dirty) return;
    pending.current.dirty = false;
    onRename(pending.current.first.trim(), pending.current.last.trim());
  }

  const draft: Character = { ...character, firstName: first, lastName: last, name: [first, last].filter(Boolean).join(" ") };
  const displayName = draft.name.trim();

  const field = ({ key, label, kind = "long", placeholder }: FieldSpec) => (
    <SuggestField
      key={key}
      id={`character-${key}`}
      label={label}
      kind={kind}
      value={character[key] || ""}
      placeholder={placeholder}
      onChange={(value) => onChange({ [key]: value })}
      actions={[suggest(key, draft)]}
    />
  );

  return (
    <article className={styles.sheet} aria-label={displayName || tr("Nouveau personnage", "New character", "Новый персонаж")}>
      <header className={styles.sheetHead}>
        <Avatar name={displayName} size="lg" />
        <div className={styles.nameBlock}>
          <div
            className={styles.nameRow}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) commit(); }}
          >
            <label className={styles.nameField} data-value={first || tr("Prénom", "First name", "Имя")}>
              <span className="sr-only">{tr("Prénom", "First name", "Имя")}</span>
              <input
                autoFocus={isNew}
                id="character-firstName"
                aria-label={tr("Prénom", "First name", "Имя")}
                className={`input input-plain ${styles.nameInput}`}
                value={first}
                placeholder={tr("Prénom", "First name", "Имя")}
                onChange={(event) => edit(event.target.value, last)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }}
              />
            </label>
            <label className={styles.nameField} data-value={last || tr("Nom", "Last name", "Фамилия")}>
              <span className="sr-only">{tr("Nom de famille", "Last name", "Фамилия")}</span>
              <input
                id="character-lastName"
                aria-label={tr("Nom de famille", "Last name", "Фамилия")}
                className={`input input-plain ${styles.nameInput}`}
                value={last}
                placeholder={tr("Nom", "Last name", "Фамилия")}
                onChange={(event) => edit(first, event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); commit(); } }}
              />
            </label>
          </div>
          <input
            id="character-role"
            aria-label={tr("Rôle dans l’histoire", "Role in the story", "Роль в истории")}
            className={`input input-plain ${styles.roleInput}`}
            value={character.role}
            placeholder={tr("Rôle dans l’histoire (protagoniste, alliée, antagoniste…)", "Role in the story (protagonist, ally, antagonist…)", "Роль в истории (главный герой, союзник, антагонист…)")}
            onChange={(event) => onChange({ role: event.target.value })}
          />
        </div>
        <Menu
          label={tr("Plus d’actions", "More actions", "Другие действия")}
          trigger={<MoreHorizontal size={18} />}
          items={[{ label: tr("Supprimer le personnage", "Delete character", "Удалить персонажа"), icon: <Trash2 size={15} />, destructive: true, onSelect: onDelete }]}
        />
      </header>

      <Appearances appearances={appearances} projectId={projectId} hasName={Boolean(displayName)} />

      <SheetGroup title={tr("Identité", "Identity", "Личность")}>
        <div className={styles.shortFields}>
          {field({ key: "age", label: tr("Âge", "Age", "Возраст"), kind: "text" })}
          {field({ key: "gender", label: tr("Genre", "Gender", "Пол"), kind: "text" })}
          {field({ key: "profession", label: tr("Profession", "Occupation", "Профессия"), kind: "text" })}
        </div>
        {field({ key: "appearance", label: tr("Apparence", "Appearance", "Внешность"), placeholder: tr("Ce qu’on remarque en premier, ce qu’on retient.", "What one notices first, what one remembers.", "Что замечают первым, что запоминается.") })}
      </SheetGroup>

      <SheetGroup title={tr("Psychologie", "Psychology", "Психология")}>
        {field({ key: "personality", label: tr("Personnalité", "Personality", "Характер") })}
        {field({ key: "motivation", label: tr("Ce qu’il ou elle veut", "What they want", "Чего хочет"), placeholder: tr("Le désir qui fait avancer l’histoire.", "The desire that drives the story.", "Желание, которое движет историей.") })}
        {field({ key: "fear", label: tr("Peur", "Fear", "Страх") })}
        {field({ key: "flaw", label: tr("Faille", "Flaw", "Слабость") })}
        {field({ key: "secret", label: tr("Secret", "Secret", "Секрет") })}
      </SheetGroup>

      <SheetGroup title={tr("Trajectoire", "Arc", "Развитие")}>
        {field({ key: "arc", label: tr("Arc", "Arc", "Арка"), placeholder: tr("Qui il ou elle est au début, ce qui le change, ce qu’il devient.", "Who they are at the start, what changes them, who they become.", "Каким он был в начале, что его меняет, каким становится.") })}
      </SheetGroup>

      <SheetGroup title={tr("Voix", "Voice", "Голос")}>
        {field({ key: "voice", label: tr("Manière de parler", "Way of speaking", "Манера речи") })}
        {field({ key: "notes", label: tr("Notes", "Notes", "Заметки") })}
      </SheetGroup>
    </article>
  );
}

function Appearances({ appearances, projectId, hasName }: { appearances: Appearance[]; projectId: string; hasName: boolean }) {
  const { tr } = useLocale();
  if (!hasName) return null;
  if (!appearances.length) {
    return <p className={styles.appearances}>{tr("N’apparaît encore dans aucune scène écrite.", "Not in any written scene yet.", "Пока не появляется ни в одной написанной сцене.")}</p>;
  }
  const shown = appearances.slice(0, 6);
  const count = appearances.length;
  return (
    <div className={styles.appearances}>
      <span>{count === 1 ? tr("Apparaît dans 1 scène :", "Appears in 1 scene:", "Появляется в 1 сцене:") : tr(`Apparaît dans ${count} scènes :`, `Appears in ${count} scenes:`, `Появляется в сценах: ${count}`)}</span>
      {shown.map(({ scene, chapterNumber }) => (
        <Link key={scene.id} className={styles.sceneChip} href={`/projects/${projectId}/write?scene=${scene.id}`}>
          <span className="tabular">{chapterNumber}</span>{scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}
        </Link>
      ))}
      {count > shown.length && <span className="caption">+{count - shown.length}</span>}
    </div>
  );
}
