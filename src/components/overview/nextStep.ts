import type { ProjectStats } from "@/lib/text";
import type { BookProject } from "@/lib/types";

export type Translate = (fr: string, en: string, ru: string) => string;

export type NextStep = {
  /** Which step of the journey this belongs to (drives the icon). */
  kind: "brief" | "characters" | "plan" | "write" | "review" | "coherence" | "publish";
  eyebrow: string;
  title: string;
  description: string;
  action: { label: string; href: string };
  /** Optional second, quieter way forward (automatic drafting). */
  secondary?: { label: string; href: string };
};

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** The single most useful thing to do next, from the state of the novel. First match wins. */
export function computeNextStep(project: BookProject, stats: ProjectStats, tr: Translate): NextStep {
  const base = `/projects/${project.id}`;

  if (!project.synopsis.trim()) {
    return {
      kind: "brief",
      eyebrow: tr("Préparer", "Prepare", "Подготовка"),
      title: tr("Racontez votre histoire en quelques lignes", "Tell your story in a few lines", "Расскажите историю в нескольких строках"),
      description: tr(
        "Le synopsis est la boussole du roman : l’assistant s’y réfère pour proposer le plan, les scènes et chaque suggestion.",
        "The synopsis is the novel’s compass: the assistant relies on it for the outline, the scenes and every suggestion.",
        "Синопсис — компас романа: помощник опирается на него, предлагая план, сцены и любые идеи.",
      ),
      action: { label: tr("Écrire le synopsis", "Write the synopsis", "Написать синопсис"), href: `${base}/brief` },
    };
  }

  if (!project.characters.length) {
    return {
      kind: "characters",
      eyebrow: tr("Préparer", "Prepare", "Подготовка"),
      title: tr("Donnez un visage à vos personnages", "Give your characters a face", "Дайте персонажам лицо"),
      description: tr(
        "Qui veut quoi, et qu’est-ce qui l’en empêche ? Quelques fiches suffisent pour que l’histoire reste fidèle à chacun.",
        "Who wants what, and what stands in the way? A few profiles are enough to keep the story true to each of them.",
        "Кто чего хочет и что ему мешает? Нескольких карточек достаточно, чтобы история оставалась верной каждому.",
      ),
      action: { label: tr("Créer les personnages", "Create the characters", "Создать персонажей"), href: `${base}/characters` },
    };
  }

  if (!project.chapters.length) {
    return {
      kind: "plan",
      eyebrow: tr("Construire", "Build", "Структура"),
      title: tr("Construisez le plan du roman", "Build the outline of the novel", "Постройте план романа"),
      description: tr(
        "Découpez l’histoire en chapitres et en scènes, vous-même ou avec l’IA à partir de votre synopsis.",
        "Break the story into chapters and scenes, yourself or with the AI from your synopsis.",
        "Разбейте историю на главы и сцены — сами или с ИИ по вашему синопсису.",
      ),
      action: { label: tr("Construire le plan", "Build the outline", "Построить план"), href: `${base}/plan` },
    };
  }

  const emptyChapters = project.chapters.filter((chapter) => !chapter.scenes.length);
  if (emptyChapters.length) {
    const first = emptyChapters[0];
    const name = first.title || tr("Sans titre", "Untitled", "Без названия");
    return {
      kind: "plan",
      eyebrow: tr("Construire", "Build", "Структура"),
      title: emptyChapters.length === 1
        ? tr(`Chapitre ${first.number} · ${name} n’a pas encore de scène`, `Chapter ${first.number} · ${name} has no scene yet`, `Глава ${first.number} · ${name} пока без сцен`)
        : tr(`${emptyChapters.length} chapitres n’ont pas encore de scène`, `${emptyChapters.length} chapters have no scene yet`, `${emptyChapters.length} глав(ы) пока без сцен`),
      description: tr(
        "Une scène, c’est un moment précis de l’histoire. Ajoutez-les pour savoir exactement quoi écrire ensuite.",
        "A scene is one precise moment of the story. Add them to know exactly what to write next.",
        "Сцена — это конкретный момент истории. Добавьте их, чтобы точно знать, что писать дальше.",
      ),
      action: { label: tr("Compléter le plan", "Complete the outline", "Дополнить план"), href: `${base}/plan?chapter=${first.id}` },
    };
  }

  const unwritten = project.chapters.flatMap((chapter) => chapter.scenes.filter((scene) => !scene.text?.trim()).map((scene) => ({ chapter, scene })));
  if (unwritten.length) {
    const { chapter, scene } = unwritten[0];
    const sceneName = scene.title || tr("Scène sans titre", "Untitled scene", "Сцена без названия");
    const remaining = unwritten.length - 1;
    const started = stats.writtenScenes > 0;
    return {
      kind: "write",
      eyebrow: started ? tr("Écrire", "Write", "Текст") : tr("Écrire · première scène", "Write · first scene", "Текст · первая сцена"),
      title: tr(`Chapitre ${chapter.number} · ${sceneName} reste à écrire`, `Chapter ${chapter.number} · ${sceneName} is waiting to be written`, `Глава ${chapter.number} · сцена «${sceneName}» ждёт текста`),
      description: [
        scene.summary.trim(),
        remaining > 0
          ? tr(`Ensuite, ${remaining} autre${remaining > 1 ? "s" : ""} scène${remaining > 1 ? "s" : ""} à écrire.`, `Then ${remaining} more ${plural(remaining, "scene", "scenes")} to write.`, `Затем ещё сцен: ${remaining}.`)
          : tr("C’est la dernière scène du premier jet.", "This is the last scene of the first draft.", "Это последняя сцена первого черновика."),
      ].filter(Boolean).join(" "),
      action: {
        label: started ? tr("Reprendre l’écriture", "Resume writing", "Продолжить писать") : tr("Commencer l’écriture", "Start writing", "Начать писать"),
        href: `${base}/write?scene=${scene.id}`,
      },
      secondary: { label: tr("Rédiger avec l’IA…", "Draft with AI…", "Написать с ИИ…"), href: `${base}/draft` },
    };
  }

  if (stats.openAnnotations > 0) {
    return {
      kind: "review",
      eyebrow: tr("Réviser", "Revise", "Редактура"),
      title: tr(
        `${stats.openAnnotations} note${stats.openAnnotations > 1 ? "s" : ""} attend${stats.openAnnotations > 1 ? "ent" : ""} votre relecture`,
        `${stats.openAnnotations} ${plural(stats.openAnnotations, "note is", "notes are")} waiting for you`,
        `Заметок ждут вашего решения: ${stats.openAnnotations}`,
      ),
      description: tr(
        "Le premier jet est complet. Traitez les notes laissées en marge, l’assistant peut proposer une réécriture pour chacune.",
        "The first draft is complete. Work through the margin notes; the assistant can propose a rewrite for each one.",
        "Первый черновик готов. Разберите заметки на полях — помощник может предложить правку для каждой.",
      ),
      action: { label: tr("Ouvrir la révision", "Open revision", "Открыть редактуру"), href: `${base}/review` },
    };
  }

  if (stats.approvedScenes < stats.scenes) {
    return {
      kind: "review",
      eyebrow: tr("Réviser", "Revise", "Редактура"),
      title: tr("Le premier jet est terminé", "The first draft is finished", "Первый черновик закончен"),
      description: tr(
        `Relisez chapitre par chapitre et validez les scènes : ${stats.approvedScenes} sur ${stats.scenes} le sont déjà.`,
        `Read it chapter by chapter and approve the scenes: ${stats.approvedScenes} of ${stats.scenes} already are.`,
        `Перечитайте главу за главой и утвердите сцены: уже ${stats.approvedScenes} из ${stats.scenes}.`,
      ),
      action: { label: tr("Réviser le manuscrit", "Revise the manuscript", "Редактировать рукопись"), href: `${base}/review` },
    };
  }

  const openIssues = (project.coherence?.issues || []).filter((issue) => issue.status === "open").length;
  if (openIssues > 0) {
    return {
      kind: "coherence",
      eyebrow: tr("Réviser · cohérence", "Revise · consistency", "Редактура · связность"),
      title: tr(
        `${openIssues} incohérence${openIssues > 1 ? "s" : ""} à vérifier`,
        `${openIssues} ${plural(openIssues, "inconsistency", "inconsistencies")} to check`,
        `Несостыковок к проверке: ${openIssues}`,
      ),
      description: tr(
        "Un dernier passage pour que les faits, les dates et les personnages restent cohérents d’un bout à l’autre.",
        "One last pass so that facts, dates and characters stay consistent from start to finish.",
        "Последний проход, чтобы факты, даты и персонажи оставались согласованными от начала до конца.",
      ),
      action: { label: tr("Vérifier la cohérence", "Check consistency", "Проверить связность"), href: `${base}/review?tab=coherence` },
    };
  }

  return {
    kind: "publish",
    eyebrow: tr("Publier", "Publish", "Публикация"),
    title: tr("Votre roman est prêt à devenir un livre", "Your novel is ready to become a book", "Ваш роман готов стать книгой"),
    description: tr(
      "Ajoutez la couverture et les informations du livre, vérifiez l’aperçu, puis exportez-le en EPUB.",
      "Add the cover and the book details, check the preview, then export it as EPUB.",
      "Добавьте обложку и сведения о книге, проверьте предпросмотр и экспортируйте в EPUB.",
    ),
    action: { label: tr("Préparer le livre", "Prepare the book", "Подготовить книгу"), href: `${base}/publish` },
  };
}
