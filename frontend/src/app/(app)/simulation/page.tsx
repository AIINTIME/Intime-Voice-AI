"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  ArrowRight, BookText, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, FlaskConical, GitCompare, Loader, Mic, Play, Plus,
  RotateCcw, Save, Search, Send, Settings2, X,
} from "lucide-react";
import { TopBar } from "@/components/layout/top-bar";
import { Portal } from "@/components/ui/portal";
import { headerButtonCls, headerPrimaryButtonCls } from "@/features/calls/components/calls-glass";
import { SimIcon } from "@/features/simulation/components/sim-icon";
import {
  advancedSettings, agentVersions, cannedReplies, customSessionTemplate, defaultConfig,
  evaluationThresholds, initialHistory, languageMixOptions, pageMeta, personas as seedPersonas, sessionMeta, sessions,
  type HistoryEntry, type Message, type Persona, type Session as SessionData, type Tone,
} from "@mock/simulation/simulation";
import { cn } from "@/lib/utils";
import { EditOnly, ReadOnlyScope } from "@/lib/auth/use-access";
import "@/features/simulation/simulation.css";

const toSeconds = (t: string) => {
  const [m, s] = t.split(":").map(Number);
  return m * 60 + s;
};
const toClock = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

function resultFor(score: number): { label: string; tone: Tone } {
  if (score >= evaluationThresholds.passed) return { label: "Passed", tone: "green" };
  if (score >= evaluationThresholds.review) return { label: "Needs Review", tone: "orange" };
  return { label: "Failed", tone: "red" };
}

// Deterministic pseudo-waveform so the bars don't change between renders.
const WAVE = Array.from({ length: 46 }, (_, i) => 5 + Math.round(Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)) * 20));

function PersonaCard({ persona, selected, onSelect }: { persona: Persona; selected: boolean; onSelect: (id: string) => void }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = !!persona.image && !photoFailed;
  return (
    <button type="button" className={`persona-card${selected ? " is-selected" : ""}`} onClick={() => onSelect(persona.id)} aria-pressed={selected}>
      {showPhoto ? (
        <span className="persona-art has-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={persona.image} alt={`${persona.title} persona`} width={480} height={234} draggable={false} onError={() => setPhotoFailed(true)} />
        </span>
      ) : (
        <span className="persona-art" style={{ background: `linear-gradient(135deg, ${persona.hue}, #ffffff)` }}>
          <SimIcon name={persona.icon} size={34} />
          <b>{persona.initials}</b>
        </span>
      )}
      <strong>{persona.title}</strong>
      <p>{persona.description}</p>
      <span className="persona-tags">
        {persona.tags.map((t) => (
          <span key={t.label} className={`badge tone-${t.tone}`}>
            {t.label}
          </span>
        ))}
      </span>
    </button>
  );
}

/**
 * Horizontal card strip that only ever shows whole cards.
 * - Wide: round arrows sit in a gutter on each side; the window fits as many 168px cards as will fit.
 * - Narrow (phones): the strip uses the full width, shows at least two cards, and the arrows sit centred below it.
 * Each arrow moves exactly one page of cards.
 */
const COMPACT_BELOW = 600;
const MIN_CARD = 150;

interface ScrollerLayout {
  width: number | undefined;
  card: number | undefined;
  step: number;
  arrows: boolean;
  compact: boolean;
}

function PersonaScroller({ itemCount, children }: { itemCount: number; children: React.ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ left: false, right: false });
  const [layout, setLayout] = useState<ScrollerLayout>({ width: undefined, card: undefined, step: 180, arrows: true, compact: false });

  useEffect(() => {
    const wrap = wrapRef.current;
    const row = rowRef.current;
    if (!wrap || !row) return undefined;

    const measure = () => {
      const cs = getComputedStyle(row);
      const gap = parseFloat(cs.columnGap) || 12;
      const pad = parseFloat(cs.paddingLeft) || 0;
      const W = wrap.clientWidth;
      const compact = W < COMPACT_BELOW;
      const first = row.querySelector<HTMLElement>(".persona-card");

      if (compact) {
        // two or more equal-width cards filling the whole width
        const n = Math.max(2, Math.floor((W - 2 * pad + gap) / (MIN_CARD + gap)));
        const card = Math.floor((W - 2 * pad - (n - 1) * gap) / n);
        const shown = Math.min(n, Math.max(itemCount, 1));
        const width = shown * card + (shown - 1) * gap + 2 * pad;
        setLayout({ width, card, step: n * (card + gap), arrows: itemCount > n, compact: true });
      } else {
        const card = first ? first.offsetWidth : 168;
        const arrowW = wrap.querySelector<HTMLElement>(".scroll-arrow")?.offsetWidth || 40;
        const total = itemCount * card + Math.max(0, itemCount - 1) * gap + 2 * pad;
        if (!first || total <= W) {
          setLayout({ width: undefined, card: undefined, step: card + gap, arrows: false, compact: false });
        } else {
          const room = W - 2 * (arrowW + gap) - 2 * pad;
          const fit = Math.max(1, Math.floor((room + gap) / (card + gap)));
          setLayout({ width: fit * card + (fit - 1) * gap + 2 * pad, card: undefined, step: fit * (card + gap), arrows: true, compact: false });
        }
      }
      setEdge({
        left: row.scrollLeft > 4,
        right: row.scrollLeft < row.scrollWidth - row.clientWidth - 4,
      });
    };

    const ro = new ResizeObserver(measure); // also fires once on observe
    ro.observe(wrap);
    row.addEventListener("scroll", measure, { passive: true });
    const raf = requestAnimationFrame(measure); // list length changed (search filter)
    return () => {
      ro.disconnect();
      row.removeEventListener("scroll", measure);
      cancelAnimationFrame(raf);
    };
  }, [itemCount]);

  const scrollByPage = (dir: number) => rowRef.current?.scrollBy({ left: dir * layout.step, behavior: "smooth" });

  const rowStyle: CSSProperties & Record<string, string | number | undefined> = {};
  if (layout.width) rowStyle.width = layout.width;
  if (layout.card) rowStyle["--card-w"] = `${layout.card}px`;

  return (
    <div className={`persona-scroller${layout.compact ? " is-compact" : ""}`} ref={wrapRef}>
      <button type="button" className="scroll-arrow prev" onClick={() => scrollByPage(-1)} disabled={!edge.left} hidden={!layout.arrows} aria-label="Previous scenarios">
        <ChevronLeft size={20} strokeWidth={2.4} />
      </button>
      <div className="persona-row" ref={rowRef} style={rowStyle}>
        {children}
      </div>
      <button type="button" className="scroll-arrow next" onClick={() => scrollByPage(1)} disabled={!edge.right} hidden={!layout.arrows} aria-label="Next scenarios">
        <ChevronRight size={20} strokeWidth={2.4} />
      </button>
    </div>
  );
}

function Bubble({ message, persona }: { message: Message; persona: Persona }) {
  const isAgent = message.from === "agent";
  return (
    <li className="turn">
      <span className={`turn-avatar ${isAgent ? "agent" : "user"}`}>
        <SimIcon name={isAgent ? "House" : "UserRound"} size={18} />
      </span>
      <div className="turn-body">
        <small>{isAgent ? `AI - ${persona.agent}` : persona.userLabel}</small>
        <p>{message.text}</p>
      </div>
      <time>{message.time}</time>
    </li>
  );
}

function Evaluation({ session, enabled }: { session: SessionData; enabled: boolean }) {
  const [details, setDetails] = useState(false);
  if (!enabled) {
    return (
      <div className="eval eval-off">
        <strong>Auto Evaluation is off</strong>
        <p>Turn it on to score this conversation automatically.</p>
      </div>
    );
  }
  const result = resultFor(session.score);
  return (
    <div className="eval">
      <div className="eval-head">
        <h3>Evaluation Results</h3>
        <span className={`badge tone-${result.tone}`}>● {result.label}</span>
      </div>

      <div className="eval-score">
        <div>
          <small>Overall Score</small>
          <div className="big-score">
            {session.score} <span>/ 100</span>
          </div>
        </div>
        <div className="score-bar">
          <div style={{ width: `${session.score}%` }} />
        </div>
        <button type="button" className="btn btn-sm btn-outline-soft" onClick={() => setDetails((d) => !d)} aria-expanded={details}>
          View Details {details ? <ChevronUp size={14} /> : <ArrowRight size={14} />}
        </button>
      </div>

      {details && (
        <ul className="eval-details">
          {session.metrics.map((m) => {
            const ok = m.value >= evaluationThresholds.passed;
            return (
              <li key={m.label}>
                <span>{m.label}</span>
                <span className={`badge tone-${ok ? "green" : "orange"}`}>
                  {ok ? "On target" : "Below target"} · {m.value}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="metric-tiles">
        {session.metrics.map((m) => (
          <div key={m.label} className="metric-tile">
            <small>{m.label}</small>
            <strong>{m.value}</strong>
            <div className="mini-bar">
              <div style={{ width: `${m.value}%`, background: m.color }} />
            </div>
          </div>
        ))}
      </div>

      <h3 className="eval-sub">Performance Metrics</h3>
      <div className="perf-tiles">
        <div><small>Total Turns</small><strong>{session.performance.turns}</strong></div>
        <div><small>Duration</small><strong>{session.performance.duration}</strong></div>
        <div><small>Latency (Avg)</small><strong>{session.performance.latency}</strong></div>
        <div><small>Tokens Used</small><strong>{session.performance.tokens}</strong></div>
      </div>

      <h3 className="eval-sub">Score Breakdown</h3>
      <div className="breakdown">
        {session.breakdown.map((b) => (
          <div key={b.label} className="breakdown-row">
            <span>{b.label}</span>
            <div className="breakdown-track">
              <div style={{ width: `${b.value}%`, background: b.color }} />
            </div>
            <b>{b.value}</b>
          </div>
        ))}
        <div className="breakdown-axis">
          <div>{[0, 20, 40, 60, 80, 100].map((t) => <span key={t}>{t}</span>)}</div>
        </div>
      </div>
    </div>
  );
}

function SessionPanel({ persona, session, autoEval, onAutoEval }: { persona: Persona; session: SessionData; autoEval: boolean; onAutoEval: (on: boolean) => void }) {
  const [messages, setMessages] = useState<Message[]>(session.messages);
  const [draft, setDraft] = useState("");
  const [recording, setRecording] = useState(false);
  const [speed, setSpeed] = useState("1x");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const listEnd = useRef<HTMLLIElement>(null);
  const replyIndex = useRef(0);

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);
  useEffect(() => {
    const end = listEnd.current;
    const list = end?.parentElement;
    if (!end || !list) return;
    // On a phone only the chat list scrolls, so opening a scenario does not throw the whole page down to the chat.
    if (window.matchMedia("(min-width: 1024px)").matches) end.scrollIntoView({ block: "nearest" });
    else list.scrollTop = list.scrollHeight;
  }, [messages]);

  const last = toSeconds(messages[messages.length - 1]?.time ?? "00:00");

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const userTime = last + 8;
    const nextId = Math.max(0, ...messages.map((m) => m.id)) + 1;
    setMessages((list) => [...list, { id: nextId, from: "user", text, time: toClock(userTime) }]);
    setDraft("");
    const reply = cannedReplies[replyIndex.current++ % cannedReplies.length];
    timers.current.push(
      setTimeout(() => {
        setMessages((list) => [...list, { id: nextId + 1, from: "agent", text: reply, time: toClock(userTime + 6) }]);
      }, 900)
    );
  };

  const reset = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setMessages(session.messages);
    setDraft("");
    setRecording(false);
  };

  const saveTranscript = () => {
    const body = messages.map((m) => `[${m.time}] ${m.from === "agent" ? `AI - ${persona.agent}` : persona.userLabel}: ${m.text}`).join("\n");
    const url = URL.createObjectURL(new Blob([body], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${persona.id}-transcript.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card session-card" id="session">
      <header className="session-head">
        <div>
          <h2 className="card-title">Simulation Session</h2>
          <p className="card-sub">Test how your agent handles real-world conversations</p>
        </div>
        <div className="session-actions">
          <label className="toggle-label">
            Auto Evaluation
            <button type="button" className={`switch${autoEval ? " is-on" : ""}`} role="switch" aria-checked={autoEval} onClick={() => onAutoEval(!autoEval)} />
          </label>
          <button type="button" className="btn btn-sm" onClick={saveTranscript}>
            <Save size={14} /> Save Transcript
          </button>
          <button type="button" className="btn btn-sm" onClick={reset}>
            <RotateCcw size={14} /> Reset
          </button>
        </div>
      </header>

      <div className="session-body">
        <div className="chat">
          <ol className="turns">
            {messages.map((m) => (
              <Bubble key={m.id} message={m} persona={persona} />
            ))}
            <li ref={listEnd} aria-hidden="true" />
          </ol>

          <form className="composer" onSubmit={send}>
            <button type="button" className={`mic-btn${recording ? " is-recording" : ""}`} onClick={() => setRecording((r) => !r)} aria-pressed={recording} aria-label={recording ? "Stop recording" : "Start recording"}>
              <Mic size={24} />
            </button>
            <div className="composer-main">
              <div className="composer-top">
                <input
                  className="composer-input"
                  placeholder={recording ? "Listening…" : "Speak to test or type a message..."}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label="Message"
                  autoComplete="off"
                />
                <span className="timer">
                  {toClock(last)} / {sessionMeta.maxDuration}
                </span>
                <button type="submit" className="send-btn" aria-label="Send message" disabled={!draft.trim()}>
                  <Send size={17} />
                </button>
              </div>
              <div className="composer-bottom">
                <div className={`wave${recording ? " is-live" : ""}`} aria-hidden="true">
                  {WAVE.map((h, i) => (
                    <i key={i} style={{ height: h, animationDelay: `${(i % 9) * 70}ms` }} />
                  ))}
                </div>
                <label className="speed">
                  <select value={speed} onChange={(e) => setSpeed(e.target.value)} aria-label="Playback speed">
                    {sessionMeta.speeds.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
          </form>
        </div>

        <Evaluation session={session} enabled={autoEval} />
      </div>
    </section>
  );
}

interface Config {
  agentVersion: string;
  simulations: number;
  languageMix: string;
}

function ConfigPanel({
  personas,
  selectedId,
  onSelectScenario,
  config,
  setConfig,
}: {
  personas: Persona[];
  selectedId: string;
  onSelectScenario: (id: string) => void;
  config: Config;
  setConfig: (c: Config) => void;
}) {
  const [advOpen, setAdvOpen] = useState(false);
  const [adv, setAdv] = useState<Record<string, string>>(() => Object.fromEntries(advancedSettings.map((a) => [a.key, a.value])));
  const selected = personas.find((p) => p.id === selectedId) ?? personas[0];

  return (
    <section className="card card-pad config">
      <h2 className="card-title">Test Configuration</h2>

      <div className="field">
        <label htmlFor="scenario">Scenario</label>
        <div className="scenario-card">
          <span className="tint tint-indigo scenario-ico">
            <Settings2 size={20} />
          </span>
          <span className="stack">
            <strong>{selected.scenario.title}</strong>
            <small>{selected.scenario.detail}</small>
          </span>
          <ChevronDown size={16} />
          <select id="scenario" value={selectedId} onChange={(e) => onSelectScenario(e.target.value)}>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.scenario.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="field">
        <label htmlFor="agent-version">Agent Version</label>
        <div className="select-with-badge">
          <select id="agent-version" className="select" value={config.agentVersion} onChange={(e) => setConfig({ ...config, agentVersion: e.target.value })}>
            {agentVersions.map((v) => (
              <option key={v.label}>{v.label}</option>
            ))}
          </select>
          {agentVersions.find((v) => v.label === config.agentVersion)?.status === "Active" && <span className="badge tone-green">Active</span>}
        </div>
      </div>

      <div className="inline-field">
        <label htmlFor="sim-count">Number of Simulations</label>
        <input
          id="sim-count"
          className="input"
          type="number"
          min={1}
          max={5000}
          value={config.simulations}
          onChange={(e) => setConfig({ ...config, simulations: Math.max(1, Number(e.target.value) || 1) })}
        />
      </div>

      <div className="inline-field">
        <label htmlFor="lang-mix">Language Mix</label>
        <select id="lang-mix" className="select" value={config.languageMix} onChange={(e) => setConfig({ ...config, languageMix: e.target.value })}>
          {languageMixOptions.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>

      <button type="button" className="advanced-toggle" onClick={() => setAdvOpen((o) => !o)} aria-expanded={advOpen}>
        <Settings2 size={15} /> Advanced Settings {advOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {advOpen && (
        <div className="advanced">
          {advancedSettings.map((a) => (
            <div key={a.key} className="inline-field">
              <label htmlFor={`adv-${a.key}`}>{a.label}</label>
              <input id={`adv-${a.key}`} className="input" autoComplete="off" value={adv[a.key]} onChange={(e) => setAdv({ ...adv, [a.key]: e.target.value })} />
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function History({ history, onSelect }: { history: HistoryEntry[]; onSelect: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = all ? history : history.slice(0, 5);
  return (
    <section className="card card-pad history">
      <div className="card-head tight">
        <h2 className="card-title">Simulation History</h2>
        <button type="button" className="link-btn" onClick={() => setAll((a) => !a)}>
          {all ? "Show less" : "View All"}
        </button>
      </div>
      <ul>
        {rows.map((h) => (
          <li key={h.id}>
            <button type="button" onClick={() => onSelect(h.persona)}>
              <span className="tint tint-indigo history-ico">
                <SimIcon name={h.icon} size={20} />
              </span>
              <span className="stack">
                <strong>{h.title}</strong>
                <small>
                  {h.runs} runs • {h.when}
                </small>
              </span>
              <span className={`badge tone-${h.result === "Passed" ? "green" : h.result === "Failed" ? "red" : "orange"}`}>{h.result}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CreateScenarioDialog({ onClose, onCreate }: { onClose: () => void; onCreate: (s: { title: string; description: string }) => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim()) onCreate({ title: title.trim(), description: description.trim() });
  };

  return (
    // Rendered in a portal (a backdrop-filter ancestor would otherwise trap position: fixed), so it carries its own scope class.
    <Portal>
      <div className="simulation-page">
        <div
          className="overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <form className="dialog card" role="dialog" aria-modal="true" aria-labelledby="dlg-title" onSubmit={submit}>
            <div className="card-head tight">
              <h2 className="card-title" id="dlg-title">
                Create Custom Scenario
              </h2>
              <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
                <X size={18} />
              </button>
            </div>
            <div className="field">
              <label htmlFor="cs-title">Scenario name</label>
              <input id="cs-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Insurance Renewal Caller" autoComplete="off" autoFocus />
            </div>
            <div className="field">
              <label htmlFor="cs-desc">Description</label>
              <textarea id="cs-desc" className="textarea" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe how this persona behaves on the call." />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary" disabled={!title.trim()}>
                <Plus size={15} /> Create
              </button>
            </div>
          </form>
        </div>
      </div>
    </Portal>
  );
}

export default function SimulationPage() {
  const [personas, setPersonas] = useState<Persona[]>(seedPersonas);
  const [selectedId, setSelectedId] = useState(seedPersonas[0].id);
  const [query, setQuery] = useState("");
  const [autoEval, setAutoEval] = useState(true);
  const [config, setConfig] = useState<Config>(defaultConfig);
  const [history, setHistory] = useState<HistoryEntry[]>(initialHistory);
  const [running, setRunning] = useState(false);
  const [creating, setCreating] = useState(false);
  const runTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const templatesRef = useRef<HTMLElement>(null);

  useEffect(
    () => () => {
      if (runTimer.current) clearTimeout(runTimer.current);
    },
    []
  );

  const persona = personas.find((p) => p.id === selectedId) ?? personas[0];
  const session = sessions[persona.id] ?? customSessionTemplate;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return personas;
    return personas.filter((p) => [p.title, p.description, p.scenario.title, ...p.tags.map((t) => t.label)].some((s) => s.toLowerCase().includes(q)));
  }, [personas, query]);

  const run = () => {
    if (running) return;
    setRunning(true);
    runTimer.current = setTimeout(() => {
      setHistory((h) => [
        { id: Date.now(), persona: persona.id, title: persona.title, runs: config.simulations, when: "Just now", result: resultFor(session.score).label, icon: persona.icon },
        ...h,
      ]);
      setRunning(false);
    }, 2200);
  };

  const createScenario = ({ title, description }: { title: string; description: string }) => {
    const id = `custom-${Date.now()}`;
    setPersonas((list) => [
      ...list,
      {
        id,
        title,
        description: description || "Custom scenario.",
        tags: [{ label: "Custom", tone: "indigo" }],
        initials: title.slice(0, 2).toUpperCase(),
        hue: "#d1e8dd",
        icon: "Puzzle",
        scenario: { title, detail: description || "Custom scenario" },
        agent: "AI Agent",
        userLabel: "Simulated User",
      },
    ]);
    setSelectedId(id);
    setCreating(false);
  };

  return (
    <>
      <TopBar
        title={pageMeta.title}
        subtitle={pageMeta.subtitle}
        icon={<FlaskConical size={24} />}
        actions={
          <>
            <button type="button" className={headerButtonCls} onClick={() => templatesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              <BookText size={16} /> Scenario Library
            </button>
            <button type="button" className={cn(headerButtonCls, "cursor-not-allowed")} disabled title="Coming soon">
              <GitCompare size={16} /> Compare Versions
            </button>
            <EditOnly sub="simulation.main">
              <button type="button" className={cn(headerPrimaryButtonCls, "disabled:opacity-60")} onClick={run} disabled={running}>
                {running ? (
                  <>
                    <Loader size={16} className="animate-spin" /> Running…
                  </>
                ) : (
                  <>
                    <Play size={16} /> Run Simulation
                  </>
                )}
              </button>
            </EditOnly>
          </>
        }
      />

      <div className="simulation-page scrollbar-thin min-h-0 flex-1 overflow-y-auto p-2.5 sm:p-4">
        <section className="card card-pad templates" ref={templatesRef}>
          <div className="card-head">
            <div>
              <h2 className="card-title">Persona &amp; Scenario Templates</h2>
              <p className="card-sub">Choose from pre-built personas or create custom scenarios for testing.</p>
            </div>
            <div className="template-tools">
              <label className="search">
                <Search size={15} />
                <input type="search" placeholder="Search scenarios..." value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" />
              </label>
              <EditOnly sub="simulation.main">
                <button type="button" className="btn btn-outline" onClick={() => setCreating(true)}>
                  <Plus size={16} /> Create Custom Scenario
                </button>
              </EditOnly>
            </div>
          </div>
          <PersonaScroller itemCount={filtered.length}>
            {filtered.map((p) => (
              <PersonaCard key={p.id} persona={p} selected={p.id === persona.id} onSelect={setSelectedId} />
            ))}
            {filtered.length === 0 && <p className="empty">No scenarios match “{query}”.</p>}
          </PersonaScroller>
        </section>

        <div className="sim-layout">
          <ReadOnlyScope sub="simulation.main">
            <SessionPanel key={persona.id} persona={persona} session={session} autoEval={autoEval} onAutoEval={setAutoEval} />
          </ReadOnlyScope>
          <div className="side-col">
            <ReadOnlyScope sub="simulation.main">
              <ConfigPanel personas={personas} selectedId={persona.id} onSelectScenario={setSelectedId} config={config} setConfig={setConfig} />
            </ReadOnlyScope>
            <History history={history} onSelect={setSelectedId} />
          </div>
        </div>

        {creating && <CreateScenarioDialog onClose={() => setCreating(false)} onCreate={createScenario} />}
      </div>
    </>
  );
}
