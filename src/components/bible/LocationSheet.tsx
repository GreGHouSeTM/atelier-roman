"use client";

import Link from "@/components/AppLink";
import { MapPin, MoreHorizontal, Trash2 } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Menu } from "@/components/ui";
import { Avatar } from "@/components/bible/Avatar";
import { SheetGroup } from "@/components/bible/SheetGroup";
import { SuggestField, type SuggestAction } from "@/components/bible/SuggestField";
import type { Appearance } from "@/components/bible/entities";
import type { LocationTextField } from "@/components/bible/schema";
import type { Location } from "@/lib/types";
import styles from "@/components/bible/bible.module.css";

/** One place of the world. Same pattern as the character sheet: everything saves as you type. */
export function LocationSheet({ location, isNew, projectId, appearances, onChange, onDelete, suggest }: {
  location: Location;
  isNew?: boolean;
  projectId: string;
  appearances: Appearance[];
  onChange: (fields: Partial<Location>) => void;
  onDelete: () => void;
  suggest: (fieldKey: LocationTextField, draft: Location) => SuggestAction;
}) {
  const { tr } = useLocale();

  const field = (key: LocationTextField, label: string, placeholder?: string) => (
    <SuggestField
      key={key}
      id={`location-${key}`}
      label={label}
      value={location[key] || ""}
      placeholder={placeholder}
      onChange={(value) => onChange({ [key]: value })}
      actions={[suggest(key, location)]}
    />
  );

  return (
    <article className={styles.sheet} aria-label={location.name || tr("Nouveau lieu", "New place", "Новое место")}>
      <header className={styles.sheetHead}>
        <Avatar name={location.name} size="lg" square icon={<MapPin size={26} />} />
        <div className={styles.nameBlock}>
          <input
            id="location-name"
            aria-label={tr("Nom du lieu", "Name of the place", "Название места")}
            autoFocus={isNew}
            className={`input input-plain ${styles.nameInput} ${styles.nameWide}`}
            value={location.name}
            placeholder={tr("Nom du lieu", "Name of the place", "Название места")}
            onChange={(event) => onChange({ name: event.target.value })}
          />
          <input
            id="location-type"
            aria-label={tr("Type de lieu", "Type of place", "Тип места")}
            className={`input input-plain ${styles.roleInput}`}
            value={location.type}
            placeholder={tr("Type (maison, port, forêt, quartier…)", "Type (house, harbour, forest, district…)", "Тип (дом, порт, лес, квартал…)")}
            onChange={(event) => onChange({ type: event.target.value })}
          />
        </div>
        <Menu
          label={tr("Plus d’actions", "More actions", "Другие действия")}
          trigger={<MoreHorizontal size={18} />}
          items={[{ label: tr("Supprimer le lieu", "Delete place", "Удалить место"), icon: <Trash2 size={15} />, destructive: true, onSelect: onDelete }]}
        />
      </header>

      {location.name.trim().length > 1 && (
        <div className={styles.appearances}>
          {appearances.length ? (
            <>
              <span>{appearances.length === 1 ? tr("Cité dans 1 scène :", "Mentioned in 1 scene:", "Упоминается в 1 сцене:") : tr(`Cité dans ${appearances.length} scènes :`, `Mentioned in ${appearances.length} scenes:`, `Упоминается в сценах: ${appearances.length}`)}</span>
              {appearances.slice(0, 6).map(({ scene, chapterNumber }) => (
                <Link key={scene.id} className={styles.sceneChip} href={`/projects/${projectId}/write?scene=${scene.id}`}>
                  <span className="tabular">{chapterNumber}</span>{scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия")}
                </Link>
              ))}
              {appearances.length > 6 && <span className="caption">+{appearances.length - 6}</span>}
            </>
          ) : <span>{tr("Pas encore cité dans une scène écrite.", "Not mentioned in a written scene yet.", "Пока не упоминается в написанных сценах.")}</span>}
        </div>
      )}

      <SheetGroup title={tr("Le lieu", "The place", "Место")}>
        {field("description", tr("Description", "Description", "Описание"), tr("Ce qu’on voit, où il se trouve.", "What one sees, where it is.", "Что видно, где находится."))}
        {field("atmosphere", tr("Atmosphère", "Atmosphere", "Атмосфера"), tr("Lumière, bruits, odeurs.", "Light, sounds, smells.", "Свет, звуки, запахи."))}
      </SheetGroup>
      <SheetGroup title={tr("Dans l’histoire", "In the story", "В истории")}>
        {field("history", tr("Histoire du lieu", "History of the place", "История места"))}
        {field("rules", tr("Règles et contraintes", "Rules and constraints", "Правила и ограничения"), tr("Accès, usages, dangers : ce que les scènes doivent respecter.", "Access, customs, dangers: what scenes must respect.", "Доступ, обычаи, опасности — что должны учитывать сцены."))}
        {field("notes", tr("Notes", "Notes", "Заметки"))}
      </SheetGroup>
    </article>
  );
}
