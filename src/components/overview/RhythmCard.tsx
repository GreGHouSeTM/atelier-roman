"use client";

import { Flame } from "lucide-react";
import { useLocale } from "@/components/Providers";
import { formatDate, formatNumber, localDateKey, wordsWrittenOn, type ProjectStats } from "@/lib/text";
import type { BookProject } from "@/lib/types";
import styles from "@/components/overview/Overview.module.css";

const DAYS = 14;

type Day = { key: string; date: Date; words: number };

function lastDays(project: BookProject): Day[] {
  const days: Day[] = [];
  const cursor = new Date();
  cursor.setDate(cursor.getDate() - (DAYS - 1));
  for (let index = 0; index < DAYS; index += 1) {
    const key = localDateKey(cursor);
    days.push({ key, date: new Date(cursor), words: wordsWrittenOn(project, key) });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

export function RhythmCard({ project, stats, onEditGoals }: { project: BookProject; stats: ProjectStats; onEditGoals: () => void }) {
  const { tr, locale } = useLocale();
  const days = lastDays(project);
  const goal = project.goals?.dailyWords || 0;
  const hasHistory = days.some((day) => day.words > 0);
  const max = Math.max(goal, ...days.map((day) => day.words), 1);
  const todayKey = localDateKey();
  const goalReached = goal > 0 && stats.wordsToday >= goal;

  return (
    <section className={`card ${styles.metricCard}`} aria-labelledby="rhythm-title">
      <div className={styles.cardHead}>
        <h2 id="rhythm-title" className={styles.cardTitle}>{tr("Rythme d’écriture", "Writing rhythm", "Ритм письма")}</h2>
        {stats.streak > 0 && (
          <span className={`badge ${stats.streak >= 3 ? "badge-warning" : ""}`} title={tr("Jours d’écriture consécutifs", "Consecutive writing days", "Дней подряд")}>
            <Flame size={12} aria-hidden="true" />
            {tr(`${stats.streak} jour${stats.streak > 1 ? "s" : ""} d’affilée`, `${stats.streak}-day streak`, `${stats.streak} дн. подряд`)}
          </span>
        )}
      </div>

      <div className={styles.today}>
        <strong className="tabular">{formatNumber(stats.wordsToday, locale)}</strong>
        <span className="muted">
          {goal > 0
            ? tr(`mots aujourd’hui sur ${formatNumber(goal, locale)}`, `words today of ${formatNumber(goal, locale)}`, `слов сегодня из ${formatNumber(goal, locale)}`)
            : tr("mots aujourd’hui", "words today", "слов сегодня")}
        </span>
        {goalReached && <span className="badge badge-success">{tr("Objectif du jour atteint", "Daily goal reached", "Цель дня достигнута")}</span>}
      </div>

      {hasHistory ? (
        <>
          <div className={styles.bars} role="img" aria-label={tr("Mots écrits ces 14 derniers jours", "Words written over the last 14 days", "Слова за последние 14 дней")}>
            {goal > 0 && <div className={styles.goalLine} style={{ bottom: `${(goal / max) * 100}%` }} aria-hidden="true" />}
            {days.map((day) => {
              const label = `${formatDate(day.date, locale, { weekday: "short", day: "numeric", month: "short" })} · ${formatNumber(day.words, locale)} ${tr("mots", "words", "слов")}`;
              return (
                <div key={day.key} className={styles.barSlot} title={label}>
                  <div
                    className={`${styles.bar} ${day.key === todayKey ? styles.barToday : ""} ${goal > 0 && day.words >= goal ? styles.barGoal : ""}`}
                    style={{ height: day.words > 0 ? `max(4px, ${(day.words / max) * 100}%)` : "2px" }}
                  />
                </div>
              );
            })}
          </div>
          <div className={styles.barLegend} aria-hidden="true">
            <span>{formatDate(days[0].date, locale, { day: "numeric", month: "short" })}</span>
            <span>{tr("Aujourd’hui", "Today", "Сегодня")}</span>
          </div>
          <ul className="sr-only">
            {days.map((day) => <li key={day.key}>{formatDate(day.date, locale, { weekday: "long", day: "numeric", month: "long" })} : {day.words}</li>)}
          </ul>
        </>
      ) : (
        <p className={styles.rhythmEmpty}>
          {tr(
            "Votre rythme apparaîtra ici dès votre première séance d’écriture : chaque jour, les mots ajoutés au manuscrit.",
            "Your rhythm will appear here after your first writing session: the words added to the manuscript each day.",
            "Ваш ритм появится здесь после первой сессии: сколько слов добавлено в рукопись каждый день.",
          )}
        </p>
      )}

      {!goal && (
        <p className={styles.cardFoot}>
          <button type="button" className="link" onClick={onEditGoals}>{tr("Fixer un objectif quotidien", "Set a daily goal", "Задать дневную цель")}</button>
        </p>
      )}
    </section>
  );
}
