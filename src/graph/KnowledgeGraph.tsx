import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import FA2Layout from "graphology-layout-forceatlas2/worker";
import { useEffect, useMemo, useRef, useState } from "react";
import Sigma from "sigma";
import { Detail } from "../components";
import { compact, labelMaps } from "../data";
import type { Meta, Taxonomy, Tool } from "../types";

interface GNode {
  id: string;
  label: string;
  kind: "tool" | "ext";
  group: string;
  stars?: number;
  mentions?: number;
}
interface GraphData {
  groups: Record<string, string>;
  nodes: GNode[];
  edges: [number, number, "u" | "a"][];
}

// Colour slots in fixed order (dataviz rule: colour follows the entity, never cycled).
const GROUP_VAR: Record<string, string> = {
  ai: "--series-1", "3d": "--series-2", cadsim: "--series-3", robotics: "--series-4",
  geo: "--series-5", iot: "--series-6", mbse: "--series-7", other: "--series-other", external: "--viz-muted",
};
const GROUP_ORDER = ["ai", "3d", "cadsim", "robotics", "geo", "iot", "mbse", "other", "external"];

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888888";
}

/** Small deterministic PRNG so the layout looks the same on every visit. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Neighbour {
  id: string;
  label: string;
  type: "u" | "a";
  degree: number;
}

export default function KnowledgeGraph({ tools, meta, tax }: { tools: Tool[]; meta: Meta; tax: Taxonomy | null }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sigmaRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const workerRef = useRef<FA2Layout | null>(null);
  const stopTimerRef = useRef<number | undefined>(undefined);
  const hoverRef = useRef<string | null>(null);
  const stateRef = useRef({ selected: null as string | null, showUses: true, showAlt: false, hidden: new Set<string>() });

  const [data, setData] = useState<GraphData | null>(null);
  const [status, setStatus] = useState("Loading graph…");
  const [selected, setSelected] = useState<string | null>(null);
  const [showUses, setShowUses] = useState(true);
  const [showAlt, setShowAlt] = useState(false);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Tool | null>(null);
  const labels = useMemo(() => labelMaps(tax), [tax]);
  const toolById = useMemo(() => new Map(tools.map((t) => [t.id, t])), [tools]);

  // keep reducer state in a ref so sigma can read it without re-creating the renderer
  stateRef.current = { selected, showUses, showAlt, hidden };

  useEffect(() => {
    fetch("data/graph.json", { cache: "no-cache" })
      .then((r) => r.json())
      .then(setData)
      .catch((e) => setStatus(`Could not load graph: ${e}`));
  }, []);

  /* ---------------------------------------------------------------- build graph + renderer */
  useEffect(() => {
    if (!data || !containerRef.current) return;
    setStatus("Laying out the graph…");
    const timer = window.setTimeout(() => {
      const t0 = performance.now();
      const g = new Graph({ type: "undirected", multi: false });
      const rnd = mulberry32(42);
      const groupIdx = new Map(GROUP_ORDER.map((k, i) => [k, i]));
      data.nodes.forEach((n) => {
        // seed each colour group in its own sector so clusters settle quickly and consistently
        const a = ((groupIdx.get(n.group) ?? 0) / GROUP_ORDER.length) * Math.PI * 2 + rnd() * 0.8;
        const r = 50 + rnd() * 100;
        g.addNode(n.id, { label: n.label, kind: n.kind, group: n.group, x: Math.cos(a) * r, y: Math.sin(a) * r });
      });
      data.edges.forEach(([s, t, type]) => {
        const a = data.nodes[s].id;
        const b = data.nodes[t].id;
        if (!g.hasEdge(a, b)) g.addEdge(a, b, { type: "line", rel: type });
      });
      g.forEachNode((id, attr) => {
        const d = g.degree(id);
        g.setNodeAttribute(id, "degree", d);
        g.setNodeAttribute(id, "size", Math.min(26, (attr.kind === "ext" ? 2.5 : 1.8) + Math.sqrt(d) * 1.25));
      });
      // LinLog + dissuade-hubs separates communities clearly; a short synchronous warm-up gives a
      // sensible first frame, then a web worker keeps refining while the page stays responsive.
      const settings = {
        ...forceAtlas2.inferSettings(g),
        barnesHutOptimize: true, linLogMode: true, outboundAttractionDistribution: true,
        gravity: 0.8, scalingRatio: 12, slowDown: 3,
      };
      forceAtlas2.assign(g, { iterations: 40, settings });
      graphRef.current = g;

      const applyColours = () => {
        g.forEachNode((id, attr) => g.setNodeAttribute(id, "color", cssVar(GROUP_VAR[attr.group] ?? "--series-other")));
      };
      applyColours();

      const faded = cssVar("--viz-grid");
      const edgeColour = () => cssVar("--viz-grid");
      const renderer = new Sigma(g, containerRef.current!, {
        labelFont: "system-ui, -apple-system, Segoe UI, sans-serif",
        labelSize: 12,
        labelWeight: "600",
        labelColor: { color: cssVar("--text") },
        labelRenderedSizeThreshold: 9,
        defaultEdgeColor: edgeColour(),
        // don't crash if the container is momentarily 0px wide (hidden tab / pane); sigma re-sizes on resize
        allowInvalidContainer: true,
        minCameraRatio: 0.05,
        maxCameraRatio: 3,
        zIndex: true,
        nodeReducer: (node, attr) => {
          const st = stateRef.current;
          const res: Record<string, unknown> = { ...attr };
          if (st.hidden.has(attr.group as string)) return { ...res, hidden: true };
          const focus = hoverRef.current ?? st.selected;
          if (focus) {
            if (node === focus) {
              res.highlighted = true;
              res.forceLabel = true;
              res.zIndex = 2;
            } else if (g.areNeighbors(node, focus)) {
              const rel = g.getEdgeAttribute(g.edge(node, focus)!, "rel");
              if ((rel === "u" && !st.showUses) || (rel === "a" && !st.showAlt)) {
                res.color = faded;
                res.label = "";
              } else {
                res.forceLabel = (attr.degree as number) >= 6;
                res.zIndex = 1;
              }
            } else {
              res.color = faded;
              res.label = "";
              res.zIndex = 0;
            }
          }
          return res;
        },
        edgeReducer: (edge, attr) => {
          const st = stateRef.current;
          const rel = attr.rel as string;
          if ((rel === "u" && !st.showUses) || (rel === "a" && !st.showAlt)) return { ...attr, hidden: true };
          const [s, t] = g.extremities(edge);
          if (st.hidden.has(g.getNodeAttribute(s, "group")) || st.hidden.has(g.getNodeAttribute(t, "group"))) {
            return { ...attr, hidden: true };
          }
          const focus = hoverRef.current ?? st.selected;
          if (focus) {
            if (s !== focus && t !== focus) return { ...attr, hidden: true };
            return { ...attr, color: cssVar(rel === "a" ? "--series-2" : "--accent"), size: 1.2, zIndex: 1 };
          }
          return attr;
        },
      });
      renderer.on("enterNode", ({ node }) => {
        hoverRef.current = node;
        containerRef.current!.style.cursor = "pointer";
        renderer.refresh({ skipIndexation: true });
      });
      renderer.on("leaveNode", () => {
        hoverRef.current = null;
        containerRef.current!.style.cursor = "";
        renderer.refresh({ skipIndexation: true });
      });
      renderer.on("clickNode", ({ node }) => setSelected(node));
      renderer.on("clickStage", () => setSelected(null));
      sigmaRef.current = renderer;

      // follow light/dark changes
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const onTheme = () => {
        applyColours();
        renderer.setSetting("labelColor", { color: cssVar("--text") });
        renderer.setSetting("defaultEdgeColor", edgeColour());
        renderer.refresh();
      };
      mq.addEventListener("change", onTheme);
      (renderer as unknown as { _onTheme: () => void })._onTheme = () => mq.removeEventListener("change", onTheme);

      const worker = new FA2Layout(g, { settings });
      workerRef.current = worker;
      worker.start();
      setStatus("Settling layout…");
      stopTimerRef.current = window.setTimeout(() => {
        worker.stop();
        setStatus(`Layout settled (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
      }, 6000);
    }, 30);

    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(stopTimerRef.current);
      workerRef.current?.kill();
      workerRef.current = null;
      const r = sigmaRef.current as unknown as ({ _onTheme?: () => void } & Sigma) | null;
      r?._onTheme?.();
      r?.kill();
      sigmaRef.current = null;
    };
  }, [data]);

  // re-render when filters / selection change
  useEffect(() => {
    sigmaRef.current?.refresh({ skipIndexation: true });
  }, [selected, showUses, showAlt, hidden]);

  const focusOn = (id: string) => {
    const r = sigmaRef.current;
    if (!r) return;
    setSelected(id);
    const pos = r.getNodeDisplayData(id);
    if (pos) r.getCamera().animate({ x: pos.x, y: pos.y, ratio: 0.35 }, { duration: 600 });
  };

  /* ---------------------------------------------------------------- side panel data */
  const hubs = useMemo(() => {
    if (!data) return [];
    const deg = new Array(data.nodes.length).fill(0);
    for (const [s, t, type] of data.edges) if (type === "u") { deg[s]++; deg[t]++; }
    return data.nodes.map((n, i) => ({ n, d: deg[i] })).sort((a, b) => b.d - a.d).slice(0, 15);
  }, [data]);

  const groupCounts = useMemo(() => {
    const m = new Map<string, number>();
    data?.nodes.forEach((n) => m.set(n.group, (m.get(n.group) ?? 0) + 1));
    return m;
  }, [data]);

  const info = useMemo(() => {
    const g = graphRef.current;
    if (!selected || !g || !g.hasNode(selected)) return null;
    const neighbours: Neighbour[] = g.mapNeighbors(selected, (nb) => ({
      id: nb, label: g.getNodeAttribute(nb, "label"),
      type: g.getEdgeAttribute(g.edge(selected, nb)!, "rel"), degree: g.getNodeAttribute(nb, "degree"),
    }));
    neighbours.sort((a, b) => b.degree - a.degree);
    const attrs = g.getNodeAttributes(selected);
    return { attrs, uses: neighbours.filter((n) => n.type === "u"), alts: neighbours.filter((n) => n.type === "a") };
  }, [selected, data]); // eslint-disable-line react-hooks/exhaustive-deps

  const nodeOptions = useMemo(() => (data ? [...new Set(data.nodes.map((n) => n.label))].sort((a, b) => a.localeCompare(b)) : []), [data]);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    if (!data) return;
    const q = query.trim().toLowerCase();
    if (!q) return;
    const exact = data.nodes.find((n) => n.label.toLowerCase() === q);
    const partial = exact ?? hubs.find((h) => h.n.label.toLowerCase().includes(q))?.n
      ?? data.nodes.find((n) => n.label.toLowerCase().includes(q));
    if (partial) focusOn(partial.id);
  };

  const toggleGroup = (k: string) => setHidden((h) => {
    const n = new Set(h);
    if (n.has(k)) n.delete(k); else n.add(k);
    return n;
  });

  const selTool = selected && !selected.startsWith("ext:") ? toolById.get(selected) : undefined;

  return (
    <div className="kg">
      <div className="section-head">
        <h2>Ecosystem knowledge graph</h2>
        <p>
          Each dot is a tool or technology; lines show which tools use, integrate with or build on which. Big grey hubs
          such as ROS 2, Blender or three.js are the platforms worth learning first: many newer tools plug into them.
          Hover or click a node to see its neighbourhood; switch on "alternatives" to see competing tools.
        </p>
      </div>

      <div className="dash-filters kg-controls">
        <form onSubmit={search} className="kg-search">
          <input list="kg-nodes" type="search" placeholder="Find a tool or technology, e.g. ROS 2, Blender, FreeCAD" value={query}
            onChange={(e) => setQuery(e.target.value)} aria-label="Find a node" />
          <datalist id="kg-nodes">{nodeOptions.map((o) => <option key={o} value={o} />)}</datalist>
          <button type="submit">Find</button>
        </form>
        <label className="toggle"><input type="checkbox" checked={showUses} onChange={(e) => setShowUses(e.target.checked)} /> Uses / integrates</label>
        <label className="toggle"><input type="checkbox" checked={showAlt} onChange={(e) => setShowAlt(e.target.checked)} /> Alternatives</label>
      </div>

      <ul className="viz-legend kg-legend" aria-label="Colour legend (click to show or hide a group)">
        {GROUP_ORDER.filter((k) => groupCounts.get(k)).map((k) => (
          <li key={k}>
            <button className={hidden.has(k) ? "off" : ""} onClick={() => toggleGroup(k)} aria-pressed={!hidden.has(k)}>
              <span className="swatch" style={{ background: `var(${GROUP_VAR[k]})`, borderRadius: "50%" }} />
              {data?.groups[k] ?? k} <span className="muted">({groupCounts.get(k)?.toLocaleString()})</span>
            </button>
          </li>
        ))}
      </ul>

      <div className="kg-layout">
        <div className="chart-card kg-canvas-card">
          <div ref={containerRef} className="kg-canvas" />
          <p className="chart-note">
            {status}. Scroll or pinch to zoom, drag to pan. {data && `${data.nodes.length.toLocaleString()} nodes, ${data.edges.length.toLocaleString()} links.`}
          </p>
        </div>

        <aside className="chart-card kg-panel">
          {info ? (
            <>
              <div className="chart-head">
                <h3>{info.attrs.label}</h3>
                <button className="table-toggle" onClick={() => setSelected(null)}>Clear</button>
              </div>
              <p className="chart-sub">
                <span className="swatch" style={{ background: `var(${GROUP_VAR[info.attrs.group]})`, borderRadius: "50%" }} />{" "}
                {info.attrs.kind === "ext" ? "Technology referenced by tracked tools" : data?.groups[info.attrs.group]}
                {" · "}{info.attrs.degree} links
              </p>
              {selTool && (
                <>
                  <p className="kg-summary">{selTool.cls?.summary ?? selTool.desc}</p>
                  <p className="muted small">TRL {selTool.cls?.trl} · ★ {compact(selTool.stars)} · +{Math.round(selTool.spd)}/day</p>
                  <button className="about-button" onClick={() => setOpen(selTool)}>Open tool details</button>
                </>
              )}
              <NeighbourList title={info.attrs.kind === "ext" ? "Used by" : "Connected (uses / integrates)"} items={info.uses} onPick={focusOn} />
              {info.alts.length > 0 && <NeighbourList title="Alternatives" items={info.alts} onPick={focusOn} />}
            </>
          ) : (
            <>
              <h3>Biggest hubs</h3>
              <p className="chart-sub">Technologies the most tools build on or integrate with. Click to explore.</p>
              <ol className="kg-hubs">
                {hubs.map(({ n, d }) => (
                  <li key={n.id}>
                    <button onClick={() => focusOn(n.id)}>
                      <span className="swatch" style={{ background: `var(${GROUP_VAR[n.group]})`, borderRadius: "50%" }} />
                      <span className="kg-hub-label">{n.label}</span>
                      <span className="bar-value">{d.toLocaleString()}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          )}
        </aside>
      </div>

      {open && <Detail tool={open} domainLabels={meta.domains} labels={labels} onClose={() => setOpen(null)} />}
    </div>
  );
}

function NeighbourList({ title, items, onPick }: { title: string; items: Neighbour[]; onPick: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, 15);
  return (
    <div className="detail-row">
      <h4>{title} ({items.length})</h4>
      <div className="tags">
        {shown.map((n) => (
          <button key={n.id} className="tag kg-tag" onClick={() => onPick(n.id)}>{n.label}</button>
        ))}
        {items.length > 15 && (
          <button className="link" onClick={() => setAll((a) => !a)}>{all ? "show fewer" : `+${items.length - 15} more`}</button>
        )}
      </div>
    </div>
  );
}
