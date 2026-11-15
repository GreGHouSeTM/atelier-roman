"use client";

import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { ProjectContent, ProjectProvider } from "@/components/project/ProjectProvider";

/** Every screen of a novel shares one live copy of the project and the same sidebar. */
export default function ProjectLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const params = useParams<{ id: string }>();
  return (
    <ProjectProvider projectId={params.id} key={params.id}>
      <AppShell>
        <ProjectContent>{children}</ProjectContent>
      </AppShell>
    </ProjectProvider>
  );
}
