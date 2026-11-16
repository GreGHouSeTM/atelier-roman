"use client";

import { useState } from "react";
import { useLocale } from "@/components/Providers";
import { useProject } from "@/components/project/ProjectProvider";
import { ChapterList } from "@/components/overview/ChapterList";
import { GoalsDialog } from "@/components/overview/GoalsDialog";
import { Journey } from "@/components/overview/Journey";
import { MemoryRow } from "@/components/overview/MemoryRow";
import { NextStepCard } from "@/components/overview/NextStepCard";
import { ProgressCard } from "@/components/overview/ProgressCard";
import { RhythmCard } from "@/components/overview/RhythmCard";
import { computeNextStep } from "@/components/overview/nextStep";
import styles from "@/components/overview/Overview.module.css";

/** Vue d'ensemble: where the novel stands and the one useful thing to do next. */
export default function OverviewPage() {
  const { tr } = useLocale();
  const { project, stats } = useProject();
  const [goalsOpen, setGoalsOpen] = useState(false);
  const step = computeNextStep(project, stats, tr);

  const status: Record<typeof project.status, string> = {
    idea: tr("Idée", "Idea", "Идея"),
    planning: tr("Plan en cours", "Outlining", "Работа над планом"),
    writing: tr("En écriture", "Writing", "Пишется"),
    editing: tr("En révision", "Revising", "Редактура"),
    finished: tr("Terminé", "Finished", "Завершён"),
  };
  const genre = [project.genre, project.subgenre].filter(Boolean).join(" · ");

  return (
    <div className="page">
      <header className={styles.header}>
        <div className="row row-wrap">
          <span className="badge badge-accent">{status[project.status]}</span>
          {genre && <span className="caption">{genre}</span>}
        </div>
        <h1 className={`serif ${styles.title}`}>{project.title || tr("Roman sans titre", "Untitled novel", "Роман без названия")}</h1>
        {project.pitch.trim() && <p className={`${styles.pitch} clamp-3`}>{project.pitch}</p>}
      </header>

      <NextStepCard step={step} label={tr("Prochaine étape", "Next step", "Следующий шаг")} />

      <div className={styles.metrics}>
        <ProgressCard project={project} stats={stats} onEditGoals={() => setGoalsOpen(true)} />
        <RhythmCard project={project} stats={stats} onEditGoals={() => setGoalsOpen(true)} />
      </div>

      <Journey project={project} stats={stats} />
      <ChapterList project={project} />
      <MemoryRow />

      <GoalsDialog open={goalsOpen} onClose={() => setGoalsOpen(false)} />
    </div>
  );
}
