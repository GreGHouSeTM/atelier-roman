"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, Search } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Avatar } from "@/components/bible/Avatar";
import styles from "@/components/bible/bible.module.css";

export type EntityListItem = {
  id: string;
  name: string;
  /** Role of a character, type of a place. */
  meta: string;
  /** One line that says who / what it is. */
  essence: string;
  /** Icon shown instead of initials (places). */
  icon?: React.ReactNode;
};

const SEARCH_THRESHOLD = 8;

/**
 * Contacts-like layout shared by Personnages and Lieux: the list on the left, the selected sheet on the right.
 * Under 860 px the list and the sheet become two levels, with a back button on the sheet.
 */
export function MasterDetail({ label, items, selectedId, shownId, onSelect, onBack, untitled, listActions, children }: {
  /** Accessible name of the list ("Personnages"). */
  label: string;
  items: EntityListItem[];
  /** Explicitly opened item (from a click or the URL). On narrow screens it switches to the sheet. */
  selectedId: string | null;
  /** Item whose sheet is displayed (on wide screens, the first one when nothing is selected). */
  shownId: string | null;
  onSelect: (id: string) => void;
  /** Narrow screens: go back from the sheet to the list. */
  onBack: () => void;
  /** Name shown for an item without a name yet. */
  untitled: string;
  /** Buttons above the list (new item). */
  listActions: React.ReactNode;
  /** The selected sheet. */
  children: React.ReactNode;
}) {
  const { tr } = useLocale();
  const [query, setQuery] = useState("");
  const showSearch = items.length > SEARCH_THRESHOLD;

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    if (!showSearch || !needle) return items;
    return items.filter((item) => `${item.name} ${item.meta} ${item.essence}`.toLocaleLowerCase().includes(needle));
  }, [items, query, showSearch]);

  return (
    <div className={styles.masterDetail} data-view={selectedId ? "detail" : "list"}>
      <aside className={styles.master} aria-label={label}>
        <div className={styles.masterHead}>{listActions}</div>
        {showSearch && (
          <div className={`search ${styles.masterSearch}`}>
            <Search size={14} aria-hidden="true" />
            <input
              className="input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={tr("Rechercher", "Search", "Поиск")}
              aria-label={tr(`Rechercher dans : ${label}`, `Search ${label}`, `Поиск: ${label}`)}
            />
          </div>
        )}
        <ul className={styles.masterList}>
          {visible.map((item) => {
            const active = item.id === shownId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`${styles.masterRow}${active ? ` ${styles.masterRowActive}` : ""}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => onSelect(item.id)}
                >
                  <Avatar name={item.name} icon={item.icon} square={Boolean(item.icon)} />
                  <span className={styles.masterRowText}>
                    <span className={styles.masterRowTitle}>
                      <strong className="truncate">{item.name || untitled}</strong>
                      {item.meta && <span className={`truncate ${styles.masterRowMeta}`}>{item.meta}</span>}
                    </span>
                    {item.essence && <span className={`truncate ${styles.masterRowEssence}`}>{item.essence}</span>}
                  </span>
                </button>
              </li>
            );
          })}
          {showSearch && !visible.length && <li className={styles.masterNone}>{tr("Aucun résultat", "No results", "Ничего не найдено")}</li>}
        </ul>
      </aside>
      <section className={styles.detail}>
        <button type="button" className={`btn btn-ghost btn-sm ${styles.detailBack}`} onClick={onBack}>
          <ChevronLeft size={16} aria-hidden="true" />{label}
        </button>
        {children}
      </section>
    </div>
  );
}
