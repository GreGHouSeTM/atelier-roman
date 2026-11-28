"use client";

import Link from "@/components/AppLink";
import { FileUp, HardDriveDownload, Plus } from "lucide-react";
import { useLocale } from "@/components/Providers";
import styles from "./library.module.css";

/** First launch: what Atelier Roman does, and the three ways to begin. */
export function LibraryWelcome({ restorable, onRestore }: { restorable: number; onRestore: () => void }) {
  const { tr } = useLocale();
  return (
    <section className={`${styles.welcome} fade-in`} aria-labelledby="welcome-title">
      <div className={styles.welcomeBooks} aria-hidden="true">
        <span className={styles.welcomeBook} />
        <span className={styles.welcomeBook} />
        <span className={styles.welcomeBook} />
      </div>
      <h2 id="welcome-title">{tr("Bienvenue dans votre atelier", "Welcome to your workshop", "Добро пожаловать в мастерскую")}</h2>
      <p>{tr(
        "Atelier Roman vous accompagne de l'idée au livre terminé : préparer l'histoire, construire le plan, écrire avec un assistant qui connaît tout votre roman, réviser, puis publier en EPUB.",
        "Atelier Roman takes you from idea to finished book: prepare the story, build the outline, write with an assistant that knows your whole novel, revise, then publish as EPUB.",
        "Atelier Roman ведёт от идеи до готовой книги: подготовьте историю, постройте план, пишите с ассистентом, который знает весь роман, редактируйте и публикуйте в EPUB.",
      )}</p>
      <div className={styles.welcomeActions}>
        <Link href="/projects/new" className="btn btn-primary btn-lg"><Plus size={17} aria-hidden="true" />{tr("Créer mon premier roman", "Create my first novel", "Создать первый роман")}</Link>
        <Link href="/import" className="btn btn-secondary btn-lg"><FileUp size={17} aria-hidden="true" />{tr("Importer un texte existant", "Import an existing text", "Импортировать текст")}</Link>
        {restorable > 0 && (
          <button type="button" className="btn btn-tinted btn-lg" onClick={onRestore}>
            <HardDriveDownload size={17} aria-hidden="true" />{tr("Restaurer mes romans", "Restore my novels", "Восстановить романы")}
          </button>
        )}
      </div>
    </section>
  );
}
