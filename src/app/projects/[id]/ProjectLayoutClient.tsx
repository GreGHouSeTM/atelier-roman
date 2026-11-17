"use client";

import { useParams, useSearchParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ProjectContent, ProjectProvider } from "@/components/project/ProjectProvider";
import { IS_WEB } from "@/lib/platform";

/** Every screen of a novel shares one live copy of the project and the same sidebar. */
export function ProjectLayoutClient({ children }: Readonly<{ children: React.ReactNode }>) {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  // Web version: the pages live under /projects/_/ and the novel is named in the query (?p=, see src/lib/routes.ts).
  const projectId = IS_WEB ? search.get("p") || "" : params.id;
  return (
    <ProjectProvider projectId={projectId} key={projectId}>
      <AppShell>
        <ProjectContent>{children}</ProjectContent>
      </AppShell>
    </ProjectProvider>
  );
}
