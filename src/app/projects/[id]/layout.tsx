import { Suspense } from "react";
import { IS_WEB } from "@/lib/platform";
import { WEB_PROJECT_SLUG } from "@/lib/routes";
import { ProjectLayoutClient } from "./ProjectLayoutClient";

/** The web version (a static site) pre-renders one set of novel pages, under /projects/_/. */
export async function generateStaticParams() {
  return IS_WEB ? [{ id: WEB_PROJECT_SLUG }] : [];
}

export default function ProjectLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Suspense>
      <ProjectLayoutClient>{children}</ProjectLayoutClient>
    </Suspense>
  );
}
