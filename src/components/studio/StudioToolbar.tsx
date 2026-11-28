"use client";

import {
  BookOpen, ChevronDown, ChevronUp, History, ListTree, Maximize2, Minimize2, MoreHorizontal, PanelLeft, Pilcrow, Quote, Sparkles, Type,
} from "lucide-react";
import { useLocale } from "@/components/Providers";
import { Menu, type MenuItem } from "@/components/ui";
import { formatNumber } from "@/lib/text";
import type { SceneStatus } from "@/lib/types";
import type { TextSize } from "./Editor";
import { statusDot } from "./Navigator";
import styles from "./Studio.module.css";

export type ToolbarProps = {
  crumbs: { chapter: string | null; document: string };
  status: SceneStatus | null;
  /** True when the scene has text: only then can its state be chosen. */
  canChooseStatus: boolean;
  onStatus: (status: SceneStatus) => void;
  words: number;
  chapterWords: number | null;
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  canShowHistory: boolean;
  onHistory: () => void;
  reading: boolean;
  onReading: () => void;
  focus: boolean;
  onFocus: () => void;
  navigatorOpen: boolean;
  onNavigator: () => void;
  assistantOpen: boolean;
  onAssistant: () => void;
  textSize: TextSize;
  onTextSize: (size: TextSize) => void;
  spacing: "indent" | "spacing";
  onSpacing: (value: "indent" | "spacing") => void;
  frenchBook: boolean;
  frenchHelpers: boolean;
  onFrenchHelpers: (value: boolean) => void;
  onOpenPlan: () => void;
};

export function useStatusLabel() {
  const { tr } = useLocale();
  return (status: SceneStatus) => status === "approved" ? tr("Validée", "Approved", "Утверждена")
    : status === "draft" ? tr("Brouillon", "Draft", "Черновик")
      : tr("À écrire", "To write", "Не написана");
}

export function StudioToolbar(props: ToolbarProps) {
  const { tr, locale } = useLocale();
  const statusLabel = useStatusLabel();
  const mod = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) ? "⌘" : "Ctrl+";

  const menuItems: MenuItem[] = [
    { label: tr("Mode lecture", "Reading mode", "Режим чтения"), icon: <BookOpen size={15} />, onSelect: props.onReading, checked: props.reading },
    { label: tr("Mode concentration", "Focus mode", "Режим концентрации"), icon: <Maximize2 size={15} />, onSelect: props.onFocus, checked: props.focus, hint: `${mod}${mod === "⌘" ? "⇧F" : "Maj+F"}` },
    { label: tr("Versions de la scène", "Scene versions", "Версии сцены"), icon: <History size={15} />, onSelect: props.onHistory, disabled: !props.canShowHistory },
    "separator",
    { label: tr("Scène précédente", "Previous scene", "Предыдущая сцена"), icon: <ChevronUp size={15} />, onSelect: props.onPrevious, disabled: !props.hasPrevious, hint: "Alt+↑" },
    { label: tr("Scène suivante", "Next scene", "Следующая сцена"), icon: <ChevronDown size={15} />, onSelect: props.onNext, disabled: !props.hasNext, hint: "Alt+↓" },
    "separator",
    { label: tr("Texte petit", "Small text", "Мелкий текст"), icon: <Type size={13} />, onSelect: () => props.onTextSize("s"), checked: props.textSize === "s" },
    { label: tr("Texte moyen", "Medium text", "Средний текст"), icon: <Type size={15} />, onSelect: () => props.onTextSize("m"), checked: props.textSize === "m" },
    { label: tr("Texte grand", "Large text", "Крупный текст"), icon: <Type size={17} />, onSelect: () => props.onTextSize("l"), checked: props.textSize === "l" },
    { label: tr("Lecture : paragraphes espacés", "Reading: spaced paragraphs", "Чтение: абзацы с отбивкой"), icon: <Pilcrow size={15} />, onSelect: () => props.onSpacing(props.spacing === "spacing" ? "indent" : "spacing"), checked: props.spacing === "spacing" },
    ...(props.frenchBook ? [{ label: tr("Typographie française automatique", "Automatic French typography", "Автоматическая французская типографика"), icon: <Quote size={15} />, onSelect: () => props.onFrenchHelpers(!props.frenchHelpers), checked: props.frenchHelpers }] : []),
    "separator",
    { label: tr("Ouvrir le plan", "Open the outline", "Открыть план"), icon: <ListTree size={15} />, onSelect: props.onOpenPlan },
  ];

  const statusItems: MenuItem[] = (["draft", "approved"] as const).map((status) => ({
    label: statusLabel(status),
    icon: <span className={statusDot(status)} />,
    onSelect: () => props.onStatus(status),
    checked: props.status === status,
  }));

  return (
    <div className={`toolbar ${styles.toolbar}`}>
      <button type="button" className={`btn btn-ghost btn-icon${props.navigatorOpen ? " active" : ""}`} onClick={props.onNavigator} aria-label={tr("Chapitres et scènes", "Chapters and scenes", "Главы и сцены")} title={tr("Chapitres et scènes", "Chapters and scenes", "Главы и сцены")} aria-pressed={props.navigatorOpen}>
        <PanelLeft size={17} />
      </button>
      <div className={styles.crumbs}>
        {props.crumbs.chapter && <span className={`${styles.crumbChapter} truncate`}>{props.crumbs.chapter}</span>}
        {props.crumbs.chapter && <span className={styles.crumbSep} aria-hidden="true">/</span>}
        <span className={`${styles.crumbDocument} truncate`}>{props.crumbs.document}</span>
      </div>
      {props.status && (props.canChooseStatus ? (
        <Menu
          label={tr("État de la scène", "Scene state", "Состояние сцены")}
          triggerClassName={`btn btn-ghost btn-sm ${styles.status}`}
          trigger={<><span className={statusDot(props.status)} />{statusLabel(props.status)}</>}
          items={statusItems}
          align="end"
        />
      ) : (
        <span className={`${styles.status} ${styles.statusStatic}`} title={tr("La scène passera en brouillon dès que vous écrirez", "The scene becomes a draft as soon as you write", "Сцена станет черновиком, как только вы начнёте писать")}><span className={statusDot(props.status)} />{statusLabel(props.status)}</span>
      ))}
      <span className={`${styles.words} tabular`} aria-live="off">
        {formatNumber(props.words, locale)} {tr("mots", "words", "слов")}
        {props.chapterWords !== null && <span className={styles.wordsChapter}> · {formatNumber(props.chapterWords, locale)} {tr("dans le chapitre", "in the chapter", "в главе")}</span>}
      </span>
      <span className={styles.toolGroup}>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={props.onPrevious} disabled={!props.hasPrevious} aria-label={tr("Scène précédente", "Previous scene", "Предыдущая сцена")} title={tr("Scène précédente (Alt+↑)", "Previous scene (Alt+↑)", "Предыдущая сцена (Alt+↑)")}><ChevronUp size={16} /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={props.onNext} disabled={!props.hasNext} aria-label={tr("Scène suivante", "Next scene", "Следующая сцена")} title={tr("Scène suivante (Alt+↓)", "Next scene (Alt+↓)", "Следующая сцена (Alt+↓)")}><ChevronDown size={16} /></button>
      </span>
      <span className={styles.toolGroup}>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={props.onHistory} disabled={!props.canShowHistory} aria-label={tr("Versions de la scène", "Scene versions", "Версии сцены")} title={tr("Versions de la scène", "Scene versions", "Версии сцены")}><History size={16} /></button>
        <button type="button" className={`btn btn-ghost btn-icon btn-sm${props.reading ? " active" : ""}`} onClick={props.onReading} aria-pressed={props.reading} aria-label={tr("Mode lecture", "Reading mode", "Режим чтения")} title={tr("Mode lecture : relire le chapitre comme un livre", "Reading mode: reread the chapter like a book", "Режим чтения: перечитать главу как книгу")}><BookOpen size={16} /></button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={props.onFocus} aria-pressed={props.focus} aria-label={tr("Mode concentration", "Focus mode", "Режим концентрации")} title={tr(`Mode concentration (${mod}Maj+F)`, `Focus mode (${mod}Shift+F)`, `Режим концентрации (${mod}Shift+F)`)}>{props.focus ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
      </span>
      <Menu label={tr("Plus d'options", "More options", "Другие действия")} trigger={<MoreHorizontal size={17} />} items={menuItems} />
      <button type="button" className={`btn btn-sm ${props.assistantOpen ? "btn-ai" : "btn-ghost"} ${styles.assistantToggle}`} onClick={props.onAssistant} aria-pressed={props.assistantOpen} aria-label={tr("Assistant et notes", "Assistant and notes", "Помощник и заметки")} title={tr(`Assistant (${mod}K)`, `Assistant (${mod}K)`, `Помощник (${mod}K)`)}>
        <Sparkles size={15} /><span className={styles.assistantLabel}>{tr("Assistant", "Assistant", "Помощник")}</span>
      </button>
    </div>
  );
}
