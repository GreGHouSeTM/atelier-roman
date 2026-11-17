"use client";

import Link from "@/components/AppLink";
import { ArrowRight, BookOpenCheck, ListTree, PenLine, ScrollText, ShieldCheck, SpellCheck, Sparkles, Users } from "lucide-react";
import type { NextStep } from "@/components/overview/nextStep";
import styles from "@/components/overview/Overview.module.css";

const ICONS: Record<NextStep["kind"], React.ReactNode> = {
  brief: <ScrollText size={22} />,
  characters: <Users size={22} />,
  plan: <ListTree size={22} />,
  write: <PenLine size={22} />,
  review: <SpellCheck size={22} />,
  coherence: <ShieldCheck size={22} />,
  publish: <BookOpenCheck size={22} />,
};

/** The one prominent card of the overview: what to do now, with one button. */
export function NextStepCard({ step, label }: { step: NextStep; label: string }) {
  return (
    <section className={`card ${styles.next}`} aria-labelledby="next-step-title">
      <div className={styles.nextIcon} aria-hidden="true">{ICONS[step.kind]}</div>
      <div className={styles.nextBody}>
        <div className="eyebrow">{label} · {step.eyebrow}</div>
        <h2 id="next-step-title" className={styles.nextTitle}>{step.title}</h2>
        {step.description && <p className={`${styles.nextText} clamp-3`}>{step.description}</p>}
        <div className={styles.nextActions}>
          <Link href={step.action.href} className="btn btn-primary btn-lg">
            {step.action.label}
            <ArrowRight size={17} aria-hidden="true" />
          </Link>
          {step.secondary && (
            <Link href={step.secondary.href} className={`btn btn-ghost ${styles.aiLink}`}>
              <Sparkles size={15} aria-hidden="true" />
              {step.secondary.label}
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
