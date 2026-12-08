"use client";

import { useEffect, useMemo, useState } from "react";
import { flattenAllocated, getAllocatedCatalog, type AllocatedProvider } from "@/features/agent-studio/api/providers";

/** Loads the models allocated to the signed-in company for one kind. `loaded` stays false until the answer (or the failure) is in, so a
 *  picker does not claim "not allocated" while the list is still on its way. */
export function useAllocatedCatalog(kind: "llm" | "stt" | "tts") {
  const [catalog, setCatalog] = useState<AllocatedProvider[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getAllocatedCatalog()
      .then((all) => {
        if (!cancelled) setCatalog(all[kind]);
      })
      .catch(() => {
        if (!cancelled) setCatalog([]);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const flat = useMemo(() => flattenAllocated(catalog), [catalog]);
  return { catalog, flat, loaded };
}
