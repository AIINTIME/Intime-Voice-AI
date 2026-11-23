"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { listAgents, type AgentRecord } from "@/features/agent-studio/api/agents";

/** Fired by the builder after it persists a change, so the list beside it stays current. */
export const AGENTS_CHANGED_EVENT = "agents:changed";

/** What the page header shows beside the section tabs for the agent being edited. */
export type SaveState =
  | { kind: "saved"; at: string }
  | { kind: "saving" }
  | { kind: "unsaved" }
  | { kind: "error"; message: string };

/** Remembers, per browser, whether the user hid the All Agents list. */
const LIST_COLLAPSED_KEY = "agentStudio.agentList.collapsed";
let listCollapsedFallback = false; // used only when browser storage is blocked
const listCollapsedListeners = new Set<() => void>();

function readListCollapsed(): boolean {
  try {
    return window.localStorage.getItem(LIST_COLLAPSED_KEY) === "1";
  } catch {
    return listCollapsedFallback;
  }
}

function writeListCollapsed(collapsed: boolean) {
  listCollapsedFallback = collapsed;
  try {
    window.localStorage.setItem(LIST_COLLAPSED_KEY, collapsed ? "1" : "0");
  } catch {
    /* storage blocked: the choice lasts until the page reloads */
  }
  listCollapsedListeners.forEach((notify) => notify());
}

function subscribeListCollapsed(notify: () => void) {
  listCollapsedListeners.add(notify);
  // Another tab changed the choice.
  const onStorage = (e: StorageEvent) => {
    if (e.key === LIST_COLLAPSED_KEY) notify();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listCollapsedListeners.delete(notify);
    window.removeEventListener("storage", onStorage);
  };
}

interface AgentsContextValue {
  saveState: SaveState | null;
  setSaveState: (s: SaveState | null) => void;
  /** True when the All Agents list is hidden. Never true while the list failed to load, so its error stays visible. */
  listCollapsed: boolean;
  setListCollapsed: (collapsed: boolean) => void;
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
  // The server render and the first client render both start open; the saved choice applies right after hydration.
  const listHidden = useSyncExternalStore(subscribeListCollapsed, readListCollapsed, () => false);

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
    <AgentsContext.Provider
      value={{
        agents,
        loading,
        error,
        refresh,
        patchAgent,
        removeAgent,
        saveState,
        setSaveState,
        listCollapsed: listHidden && !error,
        setListCollapsed: writeListCollapsed,
      }}
    >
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

/** For the builder header: hide or show the All Agents list. Null outside the workspace, so the builder shows no toggle there. */
export function useAgentListToggle() {
  const ctx = useContext(AgentsContext);
  if (!ctx) return null;
  return { collapsed: ctx.listCollapsed, setCollapsed: ctx.setListCollapsed };
}
