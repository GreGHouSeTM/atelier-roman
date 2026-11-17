import { initials, toneOf } from "@/components/bible/entities";
import styles from "@/components/bible/bible.module.css";

/** Round initials badge with a colour derived from the name (stable across sessions, theme tokens only). */
export function Avatar({ name, size = "md", icon, square }: { name: string; size?: "sm" | "md" | "lg"; icon?: React.ReactNode; square?: boolean }) {
  const letters = initials(name);
  return (
    <span className={`${styles.avatar} ${styles[`avatar-${size}`]} ${styles[`tone-${toneOf(name || "?")}`]}${square ? ` ${styles.avatarSquare}` : ""}`} aria-hidden="true">
      {square || !letters ? icon : letters}
    </span>
  );
}
