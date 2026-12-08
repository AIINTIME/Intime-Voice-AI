"use client";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, Minus, Plus, Search } from "lucide-react";
import { KPI_CATALOG, KPI_CATEGORIES, KPI_META, type DashboardLayout, type DashboardZone, type KpiCategory } from "@/features/dashboard/lib/kpi-catalog";
import { cn } from "@/lib/utils";

type TFn = (key: string, fallback?: string) => string;
export type KpiVariant = "grid" | "preview" | "ghost";

/** Key of the empty drop slot shown while an item from the panel is dragged over the page. */
const SLOT = "__slot__";
const ZONES: DashboardZone[] = ["kpi", "widget"];
const DRAG_THRESHOLD_PX = 6;
const GRID_SLACK_PX = 40;
// A swap only starts once the pointer is well inside the card under it. With cards of different sizes this stops two
// neighbours from trading places back and forth under a still pointer.
const SWAP_INSET: Record<DashboardZone, number> = { kpi: 0.15, widget: 0.25 };

const zoneOf = (id: string): DashboardZone => KPI_META[id]?.zone ?? "kpi";
const listOf = (layout: DashboardLayout, zone: DashboardZone): string[] => (zone === "kpi" ? layout.kpis : layout.widgets);
const withList = (layout: DashboardLayout, zone: DashboardZone, list: string[]): DashboardLayout =>
  zone === "kpi" ? { ...layout, kpis: list } : { ...layout, widgets: list };

interface DragView {
  id: string;
  zone: DashboardZone;
  source: "grid" | "panel";
  /** Index in that area's list (without the dragged item) where it would land; null = not over its area. */
  slot: number | null;
  w: number;
  h: number;
  x: number;
  y: number;
  ox: number;
  oy: number;
  overPanel: boolean;
}

interface Session {
  id: string;
  zone: DashboardZone;
  source: "grid" | "panel";
  pointerId: number;
  sx: number;
  sy: number;
  started: boolean;
  w: number;
  h: number;
  ox: number;
  oy: number;
  slot: number | null;
  overPanel: boolean;
}

interface KpiBoardProps {
  layout: DashboardLayout;
  onChange: (layout: DashboardLayout) => void;
  /** Edit mode: the panel is open, items wiggle, can be dragged and removed. */
  editing: boolean;
  /** Where the panel is placed: the app shell's right-hand slot, a sibling of the main frame (not an overlay). */
  dock: HTMLElement | null;
  onClose: () => void;
  labelOf: (id: string) => string;
  describeOf: (id: string) => string;
  renderCard: (id: string, variant: KpiVariant) => ReactNode;
  t: TFn;
}

/** Draws a large widget at its natural width, scaled to the width of its tile, and sizes the tile to the scaled height,
 *  so the whole card is always visible (nothing is cropped). */
function FitPreview({ naturalWidth, children }: { naturalWidth: number; children: ReactNode }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ scale: 0.5, height: 0 });
  useEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return undefined;
    const measure = () => {
      const scale = outer.clientWidth / naturalWidth;
      setBox({ scale, height: inner.offsetHeight * scale });
    };
    const ro = new ResizeObserver(measure);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [naturalWidth]);
  return (
    <div ref={outerRef} className="kpi-fit" style={{ height: box.height || undefined }}>
      <div ref={innerRef} className="kpi-fit-inner" style={{ width: naturalWidth, transform: `scale(${box.scale})` }}>
        {children}
      </div>
    </div>
  );
}

export function KpiBoard({ layout, onChange, editing, dock, onClose, labelOf, describeOf, renderCard, t }: KpiBoardProps) {
  const [view, setView] = useState<DragView | null>(null);
  const [popId, setPopId] = useState<string | null>(null);
  const [intro, setIntro] = useState(true);
  const [shown, setShown] = useState(editing);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<KpiCategory | "all">("all");

  const gridRefs = useRef<Record<DashboardZone, HTMLDivElement | null>>({ kpi: null, widget: null });
  const panelRef = useRef<HTMLElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const session = useRef<Session | null>(null);
  const latest = useRef({ layout, onChange, editing, onClose });
  const prevPos = useRef(new Map<string, { x: number; y: number }>());
  const popTimer = useRef<number | undefined>(undefined);

  // Keep the pointer handlers (attached once, below) reading current props.
  useLayoutEffect(() => {
    latest.current = { layout, onChange, editing, onClose };
  });

  // Staggered entrance only on first paint; later changes are animated by the FLIP pass below.
  useEffect(() => {
    const id = window.setTimeout(() => setIntro(false), 1300);
    return () => window.clearTimeout(id);
  }, []);
  useEffect(() => () => window.clearTimeout(popTimer.current), []);

  // Mount the panel when editing starts; unmount it once the dock has finished closing.
  if (editing && !shown) setShown(true);
  useEffect(() => {
    if (editing) return undefined;
    const id = window.setTimeout(() => setShown(false), 460);
    return () => window.clearTimeout(id);
  }, [editing]);

  // One area's list as drawn: while dragging, the dragged item (or an empty slot for a new one) sits at its tentative index.
  const displayOf = (zone: DashboardZone): string[] => {
    const list = listOf(layout, zone);
    if (view && view.zone === zone && view.slot !== null) {
      const rest = list.filter((i) => i !== view.id);
      rest.splice(view.slot, 0, view.source === "grid" ? view.id : SLOT);
      return rest;
    }
    return list;
  };

  // FLIP: when the order changes, every item glides from its old position to its new one.
  // offsetLeft/offsetTop ignore transforms, so the numbers stay stable while a glide is in flight.
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number }>();
    for (const zone of ZONES) {
      gridRefs.current[zone]?.querySelectorAll<HTMLElement>("[data-kpi-item]").forEach((el) => {
        const key = el.dataset.kpiItem as string;
        const x = el.offsetLeft;
        const y = el.offsetTop;
        next.set(key, { x, y });
        const before = prevPos.current.get(key);
        if (before && (before.x !== x || before.y !== y)) {
          el.style.transition = "none";
          el.style.transform = `translate(${before.x - x}px, ${before.y - y}px)`;
          void el.offsetWidth; // commit the starting frame
          el.style.transition = "transform 0.3s cubic-bezier(0.22, 0.8, 0.24, 1)";
          el.style.transform = "";
        }
      });
    }
    prevPos.current = next;
  });

  // Pointer handling. One set of window listeners for the life of the board; they act only while a press is in progress.
  useEffect(() => {
    const endDrag = () => {
      session.current = null;
      document.body.classList.remove("kpi-dragging");
    };

    const onMove = (ev: PointerEvent) => {
      const s = session.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      if (!s.started) {
        if (Math.hypot(ev.clientX - s.sx, ev.clientY - s.sy) < DRAG_THRESHOLD_PX) return;
        s.started = true;
        s.slot = s.source === "grid" ? listOf(latest.current.layout, s.zone).indexOf(s.id) : null;
        document.body.classList.add("kpi-dragging");
        setView({ id: s.id, zone: s.zone, source: s.source, slot: s.slot, w: s.w, h: s.h, x: ev.clientX, y: ev.clientY, ox: s.ox, oy: s.oy, overPanel: false });
      }
      ev.preventDefault();

      const ghost = ghostRef.current;
      if (ghost) ghost.style.transform = `translate3d(${ev.clientX - s.ox}px, ${ev.clientY - s.oy}px, 0) rotate(-1.2deg) scale(1.03)`;

      // Dropping a card on the panel removes it.
      const pr = panelRef.current?.getBoundingClientRect();
      const overPanel = s.source === "grid" && !!pr && ev.clientX >= pr.left && ev.clientX <= pr.right && ev.clientY >= pr.top && ev.clientY <= pr.bottom;
      if (overPanel !== s.overPanel) {
        s.overPanel = overPanel;
        setView((v) => (v ? { ...v, overPanel } : v));
      }

      // A KPI card only ever moves among the KPI cards, a chart or table only among the charts and tables.
      const grid = gridRefs.current[s.zone];
      if (!grid || overPanel) return;
      const gr = grid.getBoundingClientRect();
      const px = ev.clientX - gr.left;
      const py = ev.clientY - gr.top;
      const inGrid = px >= -GRID_SLACK_PX && px <= gr.width + GRID_SLACK_PX && py >= -GRID_SLACK_PX && py <= gr.height + GRID_SLACK_PX;

      let slot = s.slot;
      if (!inGrid) {
        if (s.source === "panel") slot = null; // an item already on the page keeps its last slot
      } else {
        const items = Array.from(grid.querySelectorAll<HTMLElement>("[data-kpi-item]"));
        const slotKey = s.source === "grid" ? s.id : SLOT;
        const own = items.findIndex((el) => el.dataset.kpiItem === slotKey);
        const inset = SWAP_INSET[s.zone];
        const hit = items.findIndex((el) => {
          const dx = el.offsetWidth * inset;
          const dy = el.offsetHeight * inset;
          return px >= el.offsetLeft + dx && px <= el.offsetLeft + el.offsetWidth - dx && py >= el.offsetTop + dy && py <= el.offsetTop + el.offsetHeight - dy;
        });
        if (items.length === 0) {
          slot = 0;
        } else if (hit === -1) {
          const last = items[items.length - 1];
          const afterLast = py > last.offsetTop + last.offsetHeight || (py >= last.offsetTop && px > last.offsetLeft + last.offsetWidth);
          if (afterLast) slot = items.length - (own === -1 ? 0 : 1);
        } else if (hit !== own) {
          // Same rule a sortable list uses: take the place of the item under the pointer.
          slot = hit;
        }
      }
      if (slot !== s.slot) {
        s.slot = slot;
        setView((v) => (v ? { ...v, slot } : v));
      }
    };

    const onUp = (ev: PointerEvent) => {
      const s = session.current;
      if (!s || ev.pointerId !== s.pointerId) return;
      const started = s.started;
      endDrag();
      if (!started) return;

      const { layout: current, onChange: commit } = latest.current;
      const currentList = listOf(current, s.zone);
      if (s.overPanel) {
        commit(withList(current, s.zone, currentList.filter((i) => i !== s.id)));
        setView(null);
        return;
      }
      if (s.slot === null) {
        setView(null); // released away from its area: nothing changes
        return;
      }
      const nextList = currentList.filter((i) => i !== s.id);
      nextList.splice(s.slot, 0, s.id);
      const changed = nextList.join("|") !== currentList.join("|");

      // Let the card settle into its slot, then commit.
      const slotEl = gridRefs.current[s.zone]?.querySelector<HTMLElement>(`[data-kpi-item="${s.source === "grid" ? s.id : SLOT}"]`);
      const ghost = ghostRef.current;
      if (slotEl && ghost) {
        const r = slotEl.getBoundingClientRect();
        ghost.style.transition = "transform 0.22s cubic-bezier(0.22, 0.8, 0.24, 1), width 0.22s ease, height 0.22s ease";
        ghost.style.width = `${r.width}px`;
        ghost.style.height = `${r.height}px`;
        ghost.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
        window.setTimeout(() => {
          if (changed) commit(withList(latest.current.layout, s.zone, nextList));
          setView(null);
        }, 230);
      } else {
        if (changed) commit(withList(current, s.zone, nextList));
        setView(null);
      }
    };

    const cancel = () => {
      if (!session.current) return;
      endDrag();
      setView(null);
    };

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape") return;
      if (session.current) cancel();
      else if (latest.current.editing) latest.current.onClose();
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("kpi-dragging");
    };
  }, []);

  const press = (e: ReactPointerEvent<HTMLElement>, id: string, source: "grid" | "panel") => {
    if ((e.pointerType === "mouse" && e.button !== 0) || session.current) return;
    const zone = zoneOf(id);
    const rect = e.currentTarget.getBoundingClientRect();
    let w = rect.width;
    let h = rect.height;
    let ox = e.clientX - rect.left;
    let oy = e.clientY - rect.top;
    if (source === "panel") {
      // A preview is a scaled-down card: the ghost grows to the size of the real items, centred under the pointer.
      const first = gridRefs.current[zone]?.querySelector<HTMLElement>("[data-kpi-item]");
      w = Math.min(first?.offsetWidth ?? (zone === "kpi" ? 210 : 440), zone === "kpi" ? 280 : 520);
      h = first?.offsetHeight ?? (zone === "kpi" ? 168 : 320);
      ox = w / 2;
      oy = h / 2;
    }
    session.current = { id, zone, source, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, started: false, w, h, ox, oy, slot: null, overPanel: false };
  };

  const add = (id: string) => {
    const zone = zoneOf(id);
    const list = listOf(layout, zone);
    if (list.includes(id)) return;
    onChange(withList(layout, zone, [...list, id]));
    setPopId(id);
    window.clearTimeout(popTimer.current);
    popTimer.current = window.setTimeout(() => setPopId(null), 700);
  };

  const remove = (id: string) => {
    const zone = zoneOf(id);
    onChange(withList(layout, zone, listOf(layout, zone).filter((i) => i !== id)));
  };

  const isAdded = (id: string) => listOf(layout, zoneOf(id)).includes(id);

  const q = query.trim().toLowerCase();
  const groups = KPI_CATEGORIES.filter((c) => category === "all" || c.id === category)
    .map((c) => ({
      cat: c,
      // small KPI cards first, then the large charts and tables of that theme
      items: KPI_CATALOG.filter((m) => m.category === c.id && (!q || `${labelOf(m.id)} ${describeOf(m.id)}`.toLowerCase().includes(q))).sort(
        (a, b) => Number(a.zone === "widget") - Number(b.zone === "widget")
      ),
    }))
    .filter((g) => g.items.length > 0);

  const panel =
    shown && dock
      ? createPortal(
          <aside
            ref={panelRef}
            className={cn("dashboard-page kpi-panel glass-sidebar", editing ? "is-in" : "is-out", view?.overPanel && "is-drop-remove")}
            aria-label={t("dashboard.kpiPanel.title", "Add KPI")}
            inert={!editing}
          >
            <div className="kpi-panel-inner">
              <div className="kpi-panel-head">
                <h2>{t("dashboard.kpiPanel.title", "Add KPI")}</h2>
                <label className="kpi-search">
                  <Search size={15} aria-hidden="true" />
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("dashboard.kpiPanel.search", "Search KPIs")} aria-label={t("dashboard.kpiPanel.search", "Search KPIs")} />
                </label>
              </div>

              <div
                className="kpi-chips scrollbar-thin"
                role="tablist"
                // a plain mouse wheel scrolls the pills sideways
                onWheel={(e) => {
                  if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY;
                }}
              >
                {[{ id: "all" as const, label: t("dashboard.kpiCat.all", "All") }, ...KPI_CATEGORIES.map((c) => ({ id: c.id, label: t(c.key, c.fallback) }))].map((c) => (
                  <button key={c.id} type="button" role="tab" aria-selected={category === c.id} className={category === c.id ? "is-on" : ""} onClick={() => setCategory(c.id)}>
                    {c.label}
                  </button>
                ))}
              </div>

              <div className="kpi-panel-body scrollbar-thin">
                {groups.length === 0 && <p className="kpi-panel-empty">{t("dashboard.kpiPanel.none", "No KPIs match your search.")}</p>}
                {groups.map(({ cat, items }) => (
                  <section key={cat.id}>
                    <h3>{t(cat.key, cat.fallback)}</h3>
                    <div className="kpi-tiles">
                      {items.map((m) => {
                        const added = isAdded(m.id);
                        return (
                          <div key={m.id} className={cn("kpi-tile", added && "is-added", m.zone === "widget" && "is-wide")}>
                            <div className="kpi-tile-preview" onPointerDown={added ? undefined : (e) => press(e, m.id, "panel")}>
                              {m.zone === "widget" ? (
                                <FitPreview naturalWidth={640}>{renderCard(m.id, "preview")}</FitPreview>
                              ) : (
                                <div className="kpi-tile-scale">{renderCard(m.id, "preview")}</div>
                              )}
                              <span className="kpi-tile-sample">{t("dashboard.kpiPanel.preview", "Preview")}</span>
                              {added ? (
                                <span className="kpi-tile-badge is-added" title={t("dashboard.kpiPanel.added", "Added")}>
                                  <Check size={14} strokeWidth={3} />
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="kpi-tile-badge"
                                  aria-label={`${t("dashboard.kpiPanel.add", "Add")} ${labelOf(m.id)}`}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onClick={() => add(m.id)}
                                >
                                  <Plus size={15} strokeWidth={3} />
                                </button>
                              )}
                            </div>
                            <strong>{labelOf(m.id)}</strong>
                            <small>{describeOf(m.id)}</small>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>

              <p className="kpi-panel-foot">{t("dashboard.kpiPanel.sub", "Drag a KPI onto the page, or tap +.")}</p>
            </div>
          </aside>,
          dock
        )
      : null;

  // The card in the user's hand floats above everything, so it is the one thing that is portalled to <body>.
  const ghost =
    view && typeof document !== "undefined"
      ? createPortal(
          <div className="dashboard-page kpi-portal">
            <div
              ref={ghostRef}
              className={cn("kpi-ghost", view.overPanel && "is-remove")}
              style={{ width: view.w, height: view.h, transform: `translate3d(${view.x - view.ox}px, ${view.y - view.oy}px, 0) rotate(-1.2deg) scale(1.03)` }}
            >
              {renderCard(view.id, "ghost")}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {ZONES.map((zone) => {
        const display = displayOf(zone);
        // The charts-and-tables area is simply absent when it is empty, unless the panel is open and it needs a drop target.
        if (zone === "widget" && display.length === 0 && !editing) return null;
        return (
          <div
            key={zone}
            ref={(el) => {
              gridRefs.current[zone] = el;
            }}
            className={cn("kpi-board", zone === "kpi" ? "kpi-grid" : "widget-board", intro && "is-intro", editing && "is-editing")}
          >
            {display.length === 0 && (
              <div className="kpi-empty">
                <p>{zone === "kpi" ? t("dashboard.kpiBoard.empty", "No KPIs on this page.") : t("dashboard.kpiBoard.emptyWidgets", "No charts or tables on this page.")}</p>
                <small>
                  {editing
                    ? zone === "kpi"
                      ? t("dashboard.kpiBoard.emptyEditing", "Drag a KPI here from the panel.")
                      : t("dashboard.kpiBoard.emptyWidgetsEditing", "Drag a chart or table here from the panel.")
                    : t("dashboard.kpiBoard.emptyHint", "Click Add KPI to bring some back.")}
                </small>
              </div>
            )}
            {display.map((key) => {
              if (key === SLOT) {
                return (
                  <div key={SLOT} data-kpi-item={SLOT} className="kpi-item">
                    <div className="kpi-slot" />
                  </div>
                );
              }
              const meta = KPI_META[key];
              const isSlot = view?.source === "grid" && view.id === key;
              const style = zone === "widget" ? ({ "--w": meta?.basisPct ?? 33 } as CSSProperties) : undefined;
              return (
                <div
                  key={key}
                  data-kpi-item={key}
                  data-wide={meta?.fullWhenNarrow ? "true" : undefined}
                  style={style}
                  className={cn("kpi-item", isSlot && "is-slot", popId === key && "kpi-pop")}
                  onPointerDown={editing ? (e) => press(e, key, "grid") : undefined}
                >
                  {renderCard(key, "grid")}
                  {editing && !isSlot && (
                    <button
                      type="button"
                      className="kpi-remove"
                      aria-label={`${t("dashboard.kpiPanel.remove", "Remove")} ${labelOf(key)}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => remove(key)}
                    >
                      <Minus size={15} strokeWidth={3} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {panel}
      {ghost}
    </>
  );
}
