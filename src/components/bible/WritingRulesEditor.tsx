"use client";

import { useLocale } from "@/components/Providers";
import { AutoTextarea } from "@/components/ui";
import { useProject } from "@/components/project/ProjectProvider";
import type { WritingRules } from "@/lib/types";
import styles from "@/components/bible/brief.module.css";

type RuleKey = "avoidEmDash" | "avoidAsterisk" | "avoidEllipsisChar" | "avoidSemicolon";

/**
 * "Écriture de l'IA": what the AI must never write, to keep the prose close to the author's hand.
 * The character rules are enforced on every answer (see src/lib/writing-rules.ts), not only requested.
 */
export function WritingRulesEditor() {
  const { tr } = useLocale();
  const { project, update } = useProject();
  const rules = project.writingRules || {};

  const set = (change: Partial<WritingRules>) => update((current) => ({ ...current, writingRules: { ...current.writingRules, ...change } }));

  const options: Array<{ key: RuleKey; label: string; example: string }> = [
    { key: "avoidEmDash", label: tr("Pas de tiret long", "No em dash", "Без длинного тире"), example: tr("— et – deviennent une virgule, ou un simple tiret en début de réplique", "— and – become a comma, or a plain hyphen at the start of a line of dialogue", "— и – заменяются запятой или дефисом в начале реплики") },
    { key: "avoidAsterisk", label: tr("Pas d'astérisques", "No asterisks", "Без звёздочек"), example: tr("aucun * ni ** pour souligner un mot", "no * or ** to emphasise a word", "никаких * и ** для выделения") },
    { key: "avoidEllipsisChar", label: tr("Points de suspension en trois points", "Ellipsis as three dots", "Многоточие тремя точками"), example: tr("... plutôt que le caractère …", "... rather than the … character", "... вместо символа …") },
    { key: "avoidSemicolon", label: tr("Pas de point-virgule", "No semicolons", "Без точки с запятой"), example: tr("; devient une virgule", "; becomes a comma", "; заменяется запятой") },
  ];

  return (
    <div className={styles.writingRules}>
      <div>
        <div className="field-label"><span>{tr("Écriture de l'IA", "How the AI writes", "Как пишет ИИ")}</span></div>
        <p className="field-hint">{tr(
          "Ce que l'IA ne doit jamais écrire, pour rester proche d'une écriture humaine. Les caractères cochés sont retirés de tout ce qu'elle propose, même si elle les oublie.",
          "What the AI must never write, to stay close to human writing. The ticked characters are removed from everything it proposes, even if it forgets.",
          "Чего ИИ никогда не должен писать, чтобы текст оставался близким к человеческому. Отмеченные символы удаляются из всех его предложений.",
        )}</p>
      </div>
      <div className={styles.ruleList}>
        {options.map((option) => (
          <label key={option.key} className={`checkbox ${styles.rule}`}>
            <input type="checkbox" checked={Boolean(rules[option.key])} onChange={(event) => set({ [option.key]: event.target.checked })} />
            <span><strong>{option.label}</strong><span className="caption"> · {option.example}</span></span>
          </label>
        ))}
      </div>
      <label className="field" htmlFor="brief-writing-instructions">
        <span className="field-label"><span>{tr("Autres consignes", "Other rules", "Другие правила")}</span></span>
        <AutoTextarea
          id="brief-writing-instructions"
          minRows={2}
          value={rules.instructions || ""}
          onChange={(event) => set({ instructions: event.target.value })}
          placeholder={tr(
            "Ex. : pas de « soudain » ni de « un frisson lui parcourut l'échine », pas de listes de trois adjectifs, des phrases simples.",
            "e.g. no “suddenly”, no “a shiver ran down her spine”, no lists of three adjectives, plain sentences.",
            "Например: без «вдруг», без перечислений из трёх прилагательных, простые фразы.",
          )}
        />
        <span className="field-hint">{tr("Mots, expressions ou habitudes à éviter : l'IA les suit pour tout ce qu'elle écrit.", "Words, phrases or habits to avoid: the AI follows them in everything it writes.", "Слова, выражения или привычки, которых нужно избегать: ИИ следует им во всём, что пишет.")}</span>
      </label>
    </div>
  );
}
