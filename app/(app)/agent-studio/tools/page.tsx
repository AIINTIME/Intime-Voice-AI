"use client";

import { useMemo, useState } from "react";
import { Plus, PlayCircle } from "lucide-react";
import { AgentStudioPageHeader, ToolbarRow, ContentRegion, PurpleButton } from "@/components/agent-studio/agent-studio-shell";
import { ToolbarSelect, ToolbarSearch } from "@/components/calls/form-controls";
import { ToolTestPill } from "@/components/agent-studio/badges";
import { Drawer } from "@/components/ui/drawer";
import { tools, type Tool, type ToolType } from "@/lib/agent-studio-data";
import { StatusPill } from "@/components/ui/status-pill";

const typeOptions: { label: string; value: string }[] = [
  { label: "All Types", value: "all" },
  { label: "Function", value: "function" },
  { label: "API", value: "API" },
  { label: "Transfer", value: "transfer" },
  { label: "Booking", value: "booking" },
];

export default function ToolsPage() {
  const [typeFilter, setTypeFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Tool | null>(null);

  const scopeOptions = [
    { label: "All Scopes", value: "all" },
    { label: "Global", value: "global" },
    ...Array.from(new Set(tools.map((t) => t.scope).filter((s) => s !== "global"))).map((s) => ({ label: s as string, value: s as string })),
  ];

  const filtered = useMemo(() => {
    return tools.filter((t) => {
      if (typeFilter !== "all" && t.type !== typeFilter) return false;
      if (scopeFilter !== "all" && t.scope !== scopeFilter) return false;
      if (search && !t.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [typeFilter, scopeFilter, search]);

  return (
    <>
      <AgentStudioPageHeader title="Tools" />

      <ToolbarRow>
        <ToolbarSelect value={typeFilter} onChange={setTypeFilter} options={typeOptions} />
        <ToolbarSelect value={scopeFilter} onChange={setScopeFilter} options={scopeOptions} />
        <ToolbarSearch value={search} onChange={setSearch} placeholder="Search tools…" />
        <div className="ml-auto">
          <PurpleButton>
            <Plus size={15} /> New Tool
          </PurpleButton>
        </div>
      </ToolbarRow>

      <ContentRegion className="p-6">
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white/70 shadow-neu-raised-sm dark:border-white/10 dark:bg-white/[0.02]">
          <table className="w-full table-fixed border-collapse text-sm">
            <thead>
              <tr className="border-b border-ink/10 bg-ink/[0.03] text-left text-xs font-semibold uppercase tracking-wide text-ink-muted dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-dark-muted">
                <th className="w-[22%] px-4 py-3">Name</th>
                <th className="w-[13%] px-4 py-3">Type</th>
                <th className="w-[15%] px-4 py-3">Scope</th>
                <th className="w-[18%] px-4 py-3">Used By</th>
                <th className="w-[17%] px-4 py-3">Last Tested</th>
                <th className="w-[15%] px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => (
                <tr
                  key={t.id}
                  className="cursor-pointer border-b border-ink/10 transition-colors hover:bg-accent-purple-50/40 dark:border-white/10 dark:hover:bg-accent-purple-500/[0.06]"
                  onClick={() => setDetail(t)}
                >
                  <td className="truncate px-4 py-3 font-medium text-ink dark:text-ink-dark">{t.name}</td>
                  <td className="px-4 py-3">
                    <TypeBadge type={t.type} />
                  </td>
                  <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">
                    {t.scope === "global" ? "Global" : t.scope}
                  </td>
                  <td className="truncate px-4 py-3 text-ink-muted dark:text-ink-dark-muted">
                    {t.usedByAgentIds.length} agent{t.usedByAgentIds.length !== 1 ? "s" : ""}
                  </td>
                  <td className="px-4 py-3">
                    <ToolTestPill status={t.lastTestStatus} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetail(t);
                      }}
                      className="text-xs font-medium text-accent-purple-600 hover:underline dark:text-accent-purple-300"
                    >
                      Open
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-ink-muted dark:text-ink-dark-muted">
                    No tools match these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ContentRegion>

      <Drawer open={!!detail} onClose={() => setDetail(null)} title={detail?.name ?? ""} subtitle={detail?.description} width="w-[760px]">
        {detail && <ToolDetail tool={detail} />}
      </Drawer>
    </>
  );
}

function TypeBadge({ type }: { type: ToolType }) {
  const tone = type === "transfer" ? "info" : type === "booking" ? "success" : type === "API" ? "warning" : "neutral";
  return <StatusPill status={tone as "info" | "success" | "warning" | "neutral"}>{type}</StatusPill>;
}

function ToolDetail({ tool }: { tool: Tool }) {
  const [payload, setPayload] = useState(
    JSON.stringify(Object.fromEntries(tool.paramsIn.map((p) => [p.name, p.type === "number" ? 0 : p.type === "boolean" ? false : ""])), null, 2)
  );
  const [firing, setFiring] = useState(false);
  const [response, setResponse] = useState<string | null>(null);

  function fire() {
    setFiring(true);
    setResponse(null);
    setTimeout(() => {
      setResponse(
        JSON.stringify(
          {
            status: tool.lastTestStatus === "failed" ? 500 : 200,
            latency_ms: 284,
            response: Object.fromEntries(tool.paramsOut.map((p) => [p.name, p.type === "number" ? 42 : p.type === "boolean" ? true : "sample_value"])),
          },
          null,
          2
        )
      );
      setFiring(false);
    }, 900);
  }

  return (
    <div className="grid h-full grid-cols-2 gap-0">
      {/* Schema editor — 6 cols */}
      <div className="flex flex-col gap-4 border-r border-ink/10 p-6 dark:border-white/10">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">Params In</p>
        <ParamTable params={tool.paramsIn} />
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">Params Out</p>
        <ParamTable params={tool.paramsOut} />
      </div>

      {/* Test harness — 6 cols */}
      <div className="flex flex-col gap-4 p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">Test Harness</p>
        <textarea
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          rows={8}
          className="scrollbar-thin w-full resize-none rounded-xl bg-base px-3 py-2 font-mono text-xs text-ink shadow-neu-pressed outline-none dark:bg-base-dark dark:text-ink-dark dark:shadow-neu-pressed-dark"
        />
        <button
          onClick={fire}
          disabled={firing}
          className="flex items-center justify-center gap-2 rounded-xl bg-accent-teal-50 px-4 py-2 text-sm font-medium text-accent-teal-700 hover:brightness-95 disabled:opacity-50 dark:bg-accent-teal-500/15 dark:text-accent-teal-300"
        >
          <PlayCircle size={15} /> {firing ? "Firing…" : "Fire Test Payload"}
        </button>
        {response && (
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:text-ink-dark-muted">Raw Response</p>
            <pre className="scrollbar-thin overflow-x-auto rounded-xl bg-[#0F1220] px-4 py-3 font-mono text-xs text-accent-teal-300">
              {response}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

function ParamTable({ params }: { params: Tool["paramsIn"] }) {
  if (params.length === 0) {
    return <p className="text-xs text-ink-muted dark:text-ink-dark-muted">No fields.</p>;
  }
  return (
    <div className="flex flex-col gap-1.5">
      {params.map((p) => (
        <div key={p.name} className="rounded-lg bg-base px-3 py-2 text-xs shadow-neu-pressed dark:bg-base-dark dark:shadow-neu-pressed-dark">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-ink dark:text-ink-dark">{p.name}</span>
            <span className="rounded bg-ink/5 px-1.5 py-0.5 text-[10px] text-ink-muted dark:bg-white/10 dark:text-ink-dark-muted">{p.type}</span>
            {p.required && <span className="text-[10px] font-semibold text-status-danger-text dark:text-status-danger">required</span>}
          </div>
          <p className="mt-0.5 text-ink-muted dark:text-ink-dark-muted">{p.description}</p>
        </div>
      ))}
    </div>
  );
}
