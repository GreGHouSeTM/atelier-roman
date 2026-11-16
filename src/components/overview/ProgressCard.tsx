"use client";

import { Target } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { ProgressRing } from "@/components/ui";
import { formatDate, formatNumber, intlLocale, localDateKey, readingMinutes, type ProjectStats } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "@/components/overview/Overview.module.css";

/** Days from today (local) to an ISO date, today counting as one day. Negative once past. */
export function daysUntil(deadline: string): number {
  const [year, month, day] = deadline.split("-").map(Number);
  if (!year || !month || !day) return Number.NaN;
  const end = new Date(year, month - 1, day);
  const [ty, tm, td] = localDateKey().split("-").map(Number);
  const today = new Date(ty, tm - 1, td);
  return Math.round((end.getTime() - today.getTime()) / 86_400_000) + 1;
}

function readingLabel(minutes: number, tr: (fr: string, en: string, ru: string) => string): string {
  if (minutes < 60) return tr(`${minutes} min`, `${minutes} min`, `${minutes} мин`);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return tr(`${hours} h ${rest ? String(rest).padStart(2, "0") : ""}`.trim(), `${hours} h ${rest ? `${rest} min` : ""}`.trim(), `${hours} ч ${rest ? `${rest} мин` : ""}`.trim());
}

export function ProgressCard({ project, stats, onEditGoals }: { project: BookProject; stats: ProjectStats; onEditGoals: () => void }) {
  const { tr, locale } = useLocale();
  const deadline = project.goals?.deadline;
  const days = deadline ? daysUntil(deadline) : Number.NaN;
  const remaining = Math.max(0, stats.targetWords - stats.words);
  const rawPercent = stats.progress * 100;
  // Below 10 %, one decimal keeps the first weeks of work visible (0,4 % rather than 0 %).
  const percent = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: rawPercent > 0 && rawPercent < 10 ? 1 : 0 }).format(rawPercent);

  let deadlineLine = "";
  if (deadline && Number.isFinite(days)) {
    const date = formatDate(`${deadline}T12:00:00`, locale, { day: "numeric", month: "long", year: "numeric" });
    if (remaining === 0) deadlineLine = tr(`Objectif atteint avant le ${date}`, `Target reached before ${date}`, `Цель достигнута до ${date}`);
    else if (days <= 0) deadlineLine = tr(`Échéance du ${date} dépassée`, `Deadline of ${date} has passed`, `Срок ${date} прошёл`);
    else {
      const perDay = Math.ceil(remaining / days);
      deadlineLine = tr(
        `${formatNumber(perDay, locale)} mots par jour pour finir le ${date}`,
        `${formatNumber(perDay, locale)} words a day to finish by ${date}`,
        `${formatNumber(perDay, locale)} слов в день, чтобы закончить к ${date}`,
      );
    }
  }

  return (
    <section className={`card ${styles.metricCard}`} aria-labelledby="progress-title">
      <div className={styles.cardHead}>
        <h2 id="progress-title" className={styles.cardTitle}>{tr("Progression", "Progress", "Прогресс")}</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onEditGoals}>
          <Target size={14} aria-hidden="true" />
          {tr("Objectifs", "Goals", "Цели")}
        </button>
      </div>
      <div className={styles.progressBody}>
        <ProgressRing
          value={stats.progress}
          size={112}
          stroke={10}
          label={tr(`${percent} % de l’objectif`, `${percent}% of the target`, `${percent}% цели`)}
        >
          <div className={styles.ringCenter}>
            <strong className="tabular">{percent}<small> %</small></strong>
          </div>
        </ProgressRing>
        <dl className={styles.facts}>
          <div>
            <dt>{tr("Mots", "Words", "Слова")}</dt>
            <dd className="tabular">
              {formatNumber(stats.words, locale)}
              {stats.targetWords > 0 && <span className="faint"> / {formatNumber(stats.targetWords, locale)}</span>}
            </dd>
          </div>
          <div>
            <dt>{tr("Scènes écrites", "Scenes written", "Написано сцен")}</dt>
            <dd className="tabular">{stats.writtenScenes}<span className="faint"> / {stats.scenes}</span></dd>
          </div>
          <div>
            <dt>{tr("Temps de lecture", "Reading time", "Время чтения")}</dt>
            <dd className="tabular">{stats.words > 0 ? readingLabel(readingMinutes(stats.words), tr) : "—"}</dd>
          </div>
        </dl>
      </div>
      <p className={styles.cardFoot}>
        {deadlineLine || (
          <button type="button" className="link" onClick={onEditGoals}>
            {tr("Fixer une échéance", "Set a deadline", "Назначить срок")}
          </button>
        )}
      </p>
    </section>
  );
}
