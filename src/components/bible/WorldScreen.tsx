"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/components/Providers";
import { PageHeader, Segmented } from "@/components/ui";
import { LocationsPanel } from "@/components/bible/LocationsPanel";
import { ThreadsEditor } from "@/components/bible/ThreadsEditor";
import { TimelineEditor } from "@/components/bible/TimelineEditor";
import styles from "@/components/bible/bible.module.css";

type WorldTab = "places" | "threads" | "timeline";
const TAB_KEY = "atelier-roman-world-tab";

/** Univers: places, plot threads and timeline of the novel. */
export function WorldScreen() {
  const { tr } = useLocale();
  const [tab, setTab] = useState<WorldTab>("places");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("location")) return;
    try {
      const stored = window.localStorage.getItem(TAB_KEY);
      if (stored === "threads" || stored === "timeline") setTab(stored);
    } catch { /* storage unavailable: default tab */ }
  }, []);

  function choose(next: WorldTab) {
    setTab(next);
    try { window.localStorage.setItem(TAB_KEY, next); } catch { /* ignore */ }
  }

  return (
    <div className={`page page-wide ${styles.bibleScreen}`}>
      <PageHeader
        title={tr("Univers", "World", "Мир")}
        subtitle={tr("Les lieux, les questions que l’histoire ouvre et l’ordre des événements. L’assistant les connaît quand il écrit.", "The places, the questions the story opens and the order of events. The assistant knows them when it writes.", "Места, вопросы, которые открывает история, и порядок событий. Помощник учитывает их, когда пишет.")}
      />
      <div className={styles.tabs}>
        <Segmented<WorldTab>
          label={tr("Vue de l’univers", "World view", "Раздел мира")}
          value={tab}
          onChange={choose}
          options={[
            { value: "places", label: tr("Lieux", "Places", "Места") },
            { value: "threads", label: tr("Fils d’intrigue", "Plot threads", "Сюжетные линии") },
            { value: "timeline", label: tr("Chronologie", "Timeline", "Хронология") },
          ]}
        />
      </div>
      <div className={styles.tabPanel}>
        {tab === "places" && <LocationsPanel />}
        {tab === "threads" && <ThreadsEditor />}
        {tab === "timeline" && <TimelineEditor />}
      </div>
    </div>
  );
}
