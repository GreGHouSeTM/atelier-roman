"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, CalendarClock, Plus, Trash2, X } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { AutoTextarea, EmptyState, Field, Menu, useToast } from "@/components/ui";
import { Avatar } from "@/components/bible/Avatar";
import { emptyEvent, move } from "@/components/bible/entities";
import { getCharacterFullName } from "@/lib/characters";
import type { TimelineEvent } from "@/lib/types";
import styles from "@/components/bible/world.module.css";

/** Chronologie: the events of the story world in order (including what happened before the book), ordered by hand. */
export function TimelineEditor() {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const { toast } = useToast();
  const [openId, setOpenId] = useState<string | null>(null);
  const events = project.timelineEvents;
  const nameOf = (id: string) => {
    const character = project.characters.find((item) => item.id === id);
    return character ? getCharacterFullName(character) || character.name : "";
  };

  function change(id: string, fields: Partial<TimelineEvent>) {
    update((current) => ({ ...current, timelineEvents: current.timelineEvents.map((item) => (item.id === id ? { ...item, ...fields } : item)) }));
  }

  function shift(index: number, delta: number) {
    update((current) => ({ ...current, timelineEvents: move(current.timelineEvents, index, delta) }));
  }

  function add() {
    const event = emptyEvent();
    update((current) => ({ ...current, timelineEvents: [...current.timelineEvents, event] }));
    setOpenId(event.id);
  }

  function remove(event: TimelineEvent) {
    const index = events.findIndex((item) => item.id === event.id);
    update((current) => ({ ...current, timelineEvents: current.timelineEvents.filter((item) => item.id !== event.id) }));
    toast(tr("Événement supprimé", "Event deleted", "Событие удалено"), {
      action: {
        label: tr("Annuler", "Undo", "Отменить"),
        onClick: () => update((current) => {
          if (current.timelineEvents.some((item) => item.id === event.id)) return current;
          const timelineEvents = [...current.timelineEvents];
          timelineEvents.splice(Math.min(index, timelineEvents.length), 0, event);
          return { ...current, timelineEvents };
        }),
      },
    });
  }

  if (!events.length) {
    return (
      <div className="card">
        <EmptyState
          icon={<CalendarClock size={26} />}
          title={tr("La chronologie est vide", "The timeline is empty", "Хронология пуста")}
          description={tr("Notez les événements dans l’ordre où ils se produisent, y compris ce qui s’est passé avant le roman. L’assistant s’en sert pour ne pas se tromper de date ou d’âge.", "Note the events in the order they happen, including what came before the novel. The assistant uses them to get dates and ages right.", "Записывайте события в том порядке, в каком они происходят, включая то, что было до романа. Помощник опирается на них, чтобы не путать даты и возраст.")}
          actions={<button type="button" className="btn btn-primary" onClick={add}>{tr("Ajouter un événement", "Add an event", "Добавить событие")}</button>}
        />
      </div>
    );
  }

  return (
    <div className={`stack ${styles.column}`}>
      <div className="row row-between">
        <span className="caption">{events.length === 1 ? tr("1 événement", "1 event", "1 событие") : tr(`${events.length} événements`, `${events.length} events`, `Событий: ${events.length}`)}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={add}><Plus size={15} aria-hidden="true" />{tr("Ajouter un événement", "Add an event", "Добавить событие")}</button>
      </div>
      <ol className={styles.timeline}>
        {events.map((event, index) => {
          const open = openId === event.id;
          const chapter = project.chapters.find((item) => item.id === event.chapterId);
          const available = project.characters.filter((character) => !event.characterIds.includes(character.id));
          return (
            <li key={event.id} className={`${styles.event}${open ? ` ${styles.eventOpen}` : ""}`}>
              <span className={styles.eventDot} aria-hidden="true" />
              <div className={styles.eventCard}>
                <div className={styles.eventHead}>
                  <button type="button" className={styles.eventSummary} aria-expanded={open} onClick={() => setOpenId(open ? null : event.id)}>
                    {event.date && <span className={styles.eventDate}>{event.date}</span>}
                    <strong>{event.label || tr("Événement sans titre", "Untitled event", "Событие без названия")}</strong>
                    {!open && event.description && <span className={`clamp-2 ${styles.eventDescription}`}>{event.description}</span>}
                    {!open && (chapter || event.characterIds.length > 0) && (
                      <span className={styles.eventMeta}>
                        {chapter && <span className="badge">{tr(`Chapitre ${chapter.number}`, `Chapter ${chapter.number}`, `Глава ${chapter.number}`)}</span>}
                        {event.characterIds.map((id) => nameOf(id)).filter(Boolean).map((name) => <span key={name} className="badge">{name}</span>)}
                      </span>
                    )}
                  </button>
                  <div className={styles.eventMove}>
                    <button type="button" className="btn btn-icon btn-ghost btn-sm" disabled={index === 0} onClick={() => shift(index, -1)} aria-label={tr("Monter", "Move up", "Выше")} title={tr("Monter", "Move up", "Выше")}><ArrowUp size={15} /></button>
                    <button type="button" className="btn btn-icon btn-ghost btn-sm" disabled={index === events.length - 1} onClick={() => shift(index, 1)} aria-label={tr("Descendre", "Move down", "Ниже")} title={tr("Descendre", "Move down", "Ниже")}><ArrowDown size={15} /></button>
                  </div>
                </div>
                {open && (
                  <div className={`${styles.rowEditor} fade-in`}>
                    <div className={styles.pair}>
                      <Field label={tr("Événement", "Event", "Событие")}>
                        <input id={`event-label-${event.id}`} className="input" autoFocus={!event.label} value={event.label} placeholder={tr("Ex. : disparition d’Henri", "e.g. Henri disappears", "Например: исчезновение Анри")} onChange={(item) => change(event.id, { label: item.target.value })} />
                      </Field>
                      <Field label={tr("Date", "Date", "Дата")} hint={tr("Libre : « 12 mars 2014 », « dix ans avant »…", "Free form: “12 March 2014”, “ten years before”…", "Свободно: «12 марта 2014», «за десять лет до»…")}>
                        <input id={`event-date-${event.id}`} className="input" value={event.date} onChange={(item) => change(event.id, { date: item.target.value })} />
                      </Field>
                    </div>
                    <Field label={tr("Ce qui se passe", "What happens", "Что происходит")}>
                      <AutoTextarea className={`textarea ${styles.area}`} minRows={1} value={event.description} onChange={(item) => change(event.id, { description: item.target.value })} />
                    </Field>
                    <Field label={tr("Chapitre", "Chapter", "Глава")}>
                      <select className="select" value={event.chapterId ?? ""} onChange={(item) => change(event.id, { chapterId: item.target.value || null })}>
                        <option value="">{tr("Hors du récit / non précisé", "Outside the story / not set", "Вне повествования / не указано")}</option>
                        {project.chapters.map((item) => <option key={item.id} value={item.id}>{item.number}. {item.title || tr("Sans titre", "Untitled", "Без названия")}</option>)}
                      </select>
                    </Field>
                    <div className="field">
                      <span className="field-label">{tr("Personnages impliqués", "Characters involved", "Участники")}</span>
                      <div className={styles.chips}>
                        {event.characterIds.map((id) => {
                          const name = nameOf(id);
                          if (!name) return null;
                          return (
                            <span key={id} className={styles.chip}>
                              <Avatar name={name} size="sm" />{name}
                              <button type="button" onClick={() => change(event.id, { characterIds: event.characterIds.filter((item) => item !== id) })} aria-label={tr(`Retirer ${name}`, `Remove ${name}`, `Убрать: ${name}`)} title={tr("Retirer", "Remove", "Убрать")}><X size={13} /></button>
                            </span>
                          );
                        })}
                        {available.length > 0 && (
                          <Menu
                            align="start"
                            label={tr("Ajouter un personnage", "Add a character", "Добавить персонажа")}
                            triggerClassName={`btn btn-ghost btn-sm ${styles.chipAdd}`}
                            trigger={<><Plus size={14} aria-hidden="true" />{tr("Ajouter", "Add", "Добавить")}</>}
                            items={available.map((character) => ({
                              label: getCharacterFullName(character) || character.name || tr("Sans nom", "Unnamed", "Без имени"),
                              onSelect: () => change(event.id, { characterIds: [...event.characterIds, character.id] }),
                            }))}
                          />
                        )}
                        {!project.characters.length && <span className="caption">{tr("Créez d’abord des personnages.", "Create characters first.", "Сначала создайте персонажей.")}</span>}
                      </div>
                    </div>
                    <div className="row row-between">
                      <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => remove(event)}><Trash2 size={14} aria-hidden="true" />{tr("Supprimer", "Delete", "Удалить")}</button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenId(null)}>{tr("Fermer", "Close", "Закрыть")}</button>
                    </div>
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
