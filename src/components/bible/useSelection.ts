"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Selected item of a master–detail screen, mirrored in the URL (`?character=<id>`, `?location=<id>`)
 * so that links from other screens open the right sheet and a reload keeps it.
 */
export function useSelection(param: string, exists: (id: string) => boolean) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const arrived = useRef(false);

  // Read once on arrival; afterwards the screen owns the selection.
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    const target = new URLSearchParams(window.location.search).get(param);
    if (target && exists(target)) setSelectedId(target);
  }, [param, exists]);

  const select = useCallback((id: string | null) => {
    setSelectedId(id);
    const params = new URLSearchParams(window.location.search);
    if (id) params.set(param, id);
    else params.delete(param);
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, [param]);

  return [selectedId, select] as const;
}
