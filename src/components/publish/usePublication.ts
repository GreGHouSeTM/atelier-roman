"use client";

import { useCallback, useMemo } from "react";
import { useProject } from "@/components/project/ProjectProvider";
import type { CoverSettings, PublicationSettings } from "@/lib/types";

/** The book settings of the open novel, saved automatically in project.publication. */
export function usePublication() {
  const { project, update } = useProject();
  const publication = useMemo<PublicationSettings>(() => project.publication || {}, [project.publication]);

  const set = useCallback((fields: Partial<PublicationSettings>) => {
    update((current) => ({ ...current, publication: { ...(current.publication || {}), ...fields } }));
  }, [update]);

  const setCover = useCallback((fields: Partial<CoverSettings>) => {
    update((current) => {
      const previous: CoverSettings = current.publication?.cover || { mode: "generated" };
      return { ...current, publication: { ...(current.publication || {}), cover: { ...previous, ...fields } } };
    });
  }, [update]);

  const setPrint = useCallback((fields: NonNullable<PublicationSettings["print"]>) => {
    update((current) => ({ ...current, publication: { ...(current.publication || {}), print: { ...(current.publication?.print || {}), ...fields } } }));
  }, [update]);

  return { project, publication, set, setCover, setPrint };
}
