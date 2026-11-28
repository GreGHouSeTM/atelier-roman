import { AppShell } from "@/components/AppShell";

/** Screens outside a novel: library, new novel, import, settings. */
export default function MainLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <AppShell>{children}</AppShell>;
}
