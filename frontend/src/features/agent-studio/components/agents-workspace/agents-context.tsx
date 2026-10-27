"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";

/** Fired by the builder after it persists a change, so the list beside it stays current. */
export const AGENTS_CHANGED_EVENT = "agents:changed";

/** What the page header shows beside the section tabs for the agent being edited. */
export type SaveState =
  | { kind: "saved"; at: string }
  | { kind: "saving" }
  | { kind: "unsaved" }
  | { kind: "error"; message: string };

interface AgentsContextValue {
  saveState: SaveState | null;
  setSaveState: (s: SaveState | null) => void;
  agents: AgentRecord[];
  loading: boolean;
  error: boolean;
  refresh: () => void;
  patchAgent: (id: string, patch: Partial<AgentRecord>) => void;
  removeAgent: (id: string) => void;
}

const AgentsContext = createContext<AgentsContextValue | null>(null);

export function AgentsProvider({ children }: { children: ReactNode }) {
  const [agents, setAgents] = useState<AgentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [saveState, setSaveState] = useState<SaveState | null>(null);

  const refresh = useCallback(() => {
    listAgents({ pageSize: 100 })
      .then((res) => {
        setAgents(res.agents);
        setError(false);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    refresh();
    const onChanged = () => refresh();
    window.addEventListener(AGENTS_CHANGED_EVENT, onChanged);
    return () => window.removeEventListener(AGENTS_CHANGED_EVENT, onChanged);
  }, [refresh]);

  const patchAgent = useCallback((id: string, patch: Partial<AgentRecord>) => {
    setAgents((prev) => prev.map((a) => (a.id === id ? { ...a, ...patch } : a)));
  }, []);

  const removeAgent = useCallback((id: string) => {
    setAgents((prev) => prev.filter((a) => a.id !== id));
  }, []);

  return (
    <AgentsContext.Provider value={{ agents, loading, error, refresh, patchAgent, removeAgent, saveState, setSaveState }}>
      {children}
    </AgentsContext.Provider>
  );
}

export function useAgents() {
  const ctx = useContext(AgentsContext);
  if (!ctx) throw new Error("useAgents must be used within AgentsProvider");
  return ctx;
}

/** For the builder: report autosave state to the page header. A no-op outside the workspace. */
export function useSaveStateReporter() {
  const ctx = useContext(AgentsContext);
  return ctx ? ctx.setSaveState : noopReport;
}

const noopReport = () => {};
