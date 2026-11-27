import { useMemo, useState } from "react";
import { Detail } from "../components";
import { BarList, Legend, PercentBars } from "../dashboard/charts";
import { compact, isOther, labelMaps } from "../data";
import type { Meta, Taxonomy, Tool } from "../types";

/* Positions in a 1200 x 640 viewBox: a symmetric systems-engineering V (arms at 45 degrees).
   Design levels on the left sit at the same height as the phase that verifies them on the right. */
const VB_W = 1200;
const VB_H = 640;
const LAYOUT: Record<string, { x: number; y: number; anchor: "start" | "middle" | "end"; dx: number; dy: number }> = {
  concept_requirements: { x: 220, y: 130, anchor: "middle", dx: 0, dy: -1 },
  architecture_design: { x: 360, y: 270, anchor: "end", dx: -1, dy: 0 },
  detailed_design: { x: 500, y: 410, anchor: "end", dx: -1, dy: 0 },
  implementation_integration: { x: 600, y: 510, anchor: "middle", dx: 0, dy: 1 },
  analysis_simulation: { x: 700, y: 410, anchor: "start", dx: 1, dy: 0 },
  verification_validation: { x: 840, y: 270, anchor: "start", dx: 1, dy: 0 },
  operations_sustainment: { x: 980, y: 130, anchor: "middle", dx: 0, dy: -1 },
  visualisation_communication: { x: 600, y: 130, anchor: "middle", dx: 0, dy: -1 },
};

/** Split a label into at most 2 lines of ~16 characters. */
function wrap(label: string): string[] {
  const words = label.replace(" (cross-cutting)", "").split(" ");
  const lines: string[] = [""];
  for (const w of words) {
    const cur = lines[lines.length - 1];
    if (cur && (cur + " " + w).length > 16 && lines.length < 2) lines.push(w);
    else lines[lines.length - 1] = cur ? `${cur} ${w}` : w;
  }
  return lines;
}
const V_PATH = ["concept_requirements", "architecture_design", "detailed_design", "implementation_integration",
  "analysis_simulation", "verification_validation", "operations_sustainment"];
// Horizontal "verifies" links across the V (design level <-> the phase that checks it).
const RUNGS: [string, string][] = [
  ["concept_requirements", "visualisation_communication"],
  ["visualisation_communication", "operations_sustainment"],
  ["architecture_design", "verification_validation"],
  ["detailed_design", "analysis_simulation"],
];

const TRL_PARTS = [
  { label: "Experimental (TRL 1-3)", color: "var(--ord-1)" },
  { label: "Emerging (TRL 4-6)", color: "var(--ord-2)" },
  { label: "Mature (TRL 7-9)", color: "var(--ord-3)" },
];

export default function VModel({ tools, meta, tax }: { tools: Tool[]; meta: Meta; tax: Taxonomy | null }) {
  const labels = useMemo(() => labelMaps(tax), [tax]);
  const [discipline, setDiscipline] = useState("");
  const [role, setRole] = useState("");
  const [minTrl, setMinTrl] = useState(0);
  const [phase, setPhase] = useState<string>("architecture_design");
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<Tool | null>(null);

  const pool = useMemo(
    () => tools.filter((t) => t.cls && !isOther(t)
      && (!discipline || t.cls.disciplines.includes(discipline))
      && (!role || t.cls.career_roles.includes(role))
      && t.cls.trl >= minTrl),
    [tools, discipline, role, minTrl],
  );

  const byPhase = useMemo(() => {
    const m = new Map<string, Tool[]>();
    for (const p of tax?.lifecycle_phases ?? []) m.set(p.id, []);
    for (const t of pool) for (const p of t.cls!.lifecycle_phases) m.get(p)?.push(t);
    return m;
  }, [pool, tax]);

  const maxCount = Math.max(1, ...[...byPhase.values()].map((v) => v.length));
  const radius = (n: number) => 22 + 40 * Math.sqrt(n / maxCount);
  const phaseInfo = tax?.lifecycle_phases.find((p) => p.id === phase);
  const selected = byPhase.get(phase) ?? [];

  const detail = useMemo(() => {
    const cats = new Map<string, number>();
    const bands: [number, number, number] = [0, 0, 0];
    for (const t of selected) {
      cats.set(t.cls!.primary_category, (cats.get(t.cls!.primary_category) ?? 0) + 1);
      bands[t.cls!.trl <= 3 ? 0 : t.cls!.trl <= 6 ? 1 : 2]++;
    }
    const topCats = [...cats.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const rising = [...selected].sort((a, b) => b.spd - a.spd).slice(0, 12);
    return { topCats, bands, rising };
  }, [selected]);

  const p = (id: string) => LAYOUT[id];

  return (
    <div className="vmodel">
      <div className="section-head">
        <h2>Tools across the systems engineering V-model</h2>
        <p>
          Each circle is a lifecycle phase; its size is the number of tools that help in that phase. The left arm is
          definition and design, the bottom is building and integrating, the right arm is verification, validation and
          operation. Horizontal lines link each design level to the phase that verifies it. Choose your discipline or
          future role to see your own V.
        </p>
      </div>

      <div className="dash-filters vm-filters">
        <label>
          Discipline
          <select value={discipline} onChange={(e) => setDiscipline(e.target.value)}>
            <option value="">All disciplines</option>
            {tax?.disciplines.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </label>
        <label>
          Career role
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">All roles</option>
            {tax?.career_roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        <label>
          Maturity
          <select value={minTrl} onChange={(e) => setMinTrl(Number(e.target.value))}>
            <option value={0}>Any TRL</option>
            <option value={4}>TRL 4+ (usable)</option>
            <option value={6}>TRL 6+ (beta or better)</option>
            <option value={7}>TRL 7+ (production-ready)</option>
          </select>
        </label>
        <span className="muted small">{pool.length.toLocaleString()} engineering tools</span>
      </div>

      <div className="vm-layout">
        <div className="chart-card vm-canvas">
          <svg viewBox={`0 0 ${VB_W} ${VB_H}`} role="img" aria-label="Systems engineering V-model with tool counts per phase">
            {/* the V */}
            <polyline
              className="vm-spine"
              points={V_PATH.map((id) => `${p(id).x},${p(id).y}`).join(" ")}
            />
            {RUNGS.map(([a, b]) => (
              <line key={a} className="vm-rung" x1={p(a).x} y1={p(a).y} x2={p(b).x} y2={p(b).y} />
            ))}
            <text x={40} y={VB_H - 20} className="vm-axis">Definition &amp; design ↘</text>
            <text x={VB_W - 40} y={VB_H - 20} textAnchor="end" className="vm-axis">↗ Verification, validation &amp; operation</text>

            {(tax?.lifecycle_phases ?? []).map((ph) => {
              const pos = p(ph.id);
              if (!pos) return null;
              const n = byPhase.get(ph.id)?.length ?? 0;
              const r = radius(n);
              const active = phase === ph.id;
              const lines = wrap(ph.label);
              const LINE = 24;
              const lx = pos.x + pos.dx * (r + 12);
              // first-line baseline: centred beside, stacked above, or hanging below the circle
              const ly = pos.dy === 0
                ? pos.y - ((lines.length - 1) * LINE) / 2 + 7
                : pos.dy < 0 ? pos.y - r - 12 - (lines.length - 1) * LINE : pos.y + r + 26;
              return (
                <g
                  key={ph.id}
                  className={"vm-node" + (active ? " active" : "") + (hover === ph.id ? " hover" : "")}
                  tabIndex={0}
                  role="button"
                  aria-pressed={active}
                  aria-label={`${ph.label}: ${n} tools`}
                  onClick={() => setPhase(ph.id)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setPhase(ph.id)}
                  onMouseEnter={() => setHover(ph.id)}
                  onMouseLeave={() => setHover(null)}
                >
                  <circle cx={pos.x} cy={pos.y} r={r + 8} className="vm-hit" />
                  <circle cx={pos.x} cy={pos.y} r={r} className="vm-circle" />
                  <text x={pos.x} y={pos.y} dy="0.35em" textAnchor="middle" className="vm-count">{compact(n)}</text>
                  <text x={lx} y={ly} textAnchor={pos.anchor} className="vm-label">
                    {lines.map((l, i) => (
                      <tspan key={i} x={lx} dy={i === 0 ? 0 : LINE}>{l}</tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </svg>
          <ul className="vm-phase-list" aria-label="Lifecycle phases">
            {V_PATH.concat("visualisation_communication").map((id) => {
              const ph = tax?.lifecycle_phases.find((x) => x.id === id);
              if (!ph) return null;
              return (
                <li key={id}>
                  <button className={phase === id ? "active" : ""} aria-pressed={phase === id} onClick={() => setPhase(id)}>
                    <span>{ph.label.replace(" (cross-cutting)", "")}</span>
                    <strong>{(byPhase.get(id)?.length ?? 0).toLocaleString()}</strong>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <aside className="chart-card vm-panel">
          <h3>{phaseInfo?.label ?? phase}</h3>
          <p className="chart-sub">{phaseInfo?.description}</p>
          <p className="vm-total"><strong>{selected.length.toLocaleString()}</strong> tools</p>

          {selected.length > 0 && (
            <>
              <h4>Maturity mix</h4>
              <Legend items={TRL_PARTS} />
              <PercentBars parts={TRL_PARTS} rows={[{ id: phase, label: "All tools", parts: detail.bands }]} />

              <h4>Main capability areas</h4>
              <BarList items={detail.topCats.map(([k, v]) => ({ key: k, label: labels.category.get(k) ?? k, value: v }))} />

              <h4>Fastest-rising tools in this phase</h4>
              <ul className="vm-tools">
                {detail.rising.map((t) => (
                  <li key={t.id}>
                    <button onClick={() => setOpen(t)}>
                      <span className="vm-tool-name">{t.name.split("/")[1]}</span>
                      <span className="vm-tool-sum">{t.cls?.summary}</span>
                      <span className="vm-tool-meta">
                        TRL {t.cls?.trl} · ★ {compact(t.stars)} · +{Math.round(t.spd)}/day
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>

      {open && <Detail tool={open} domainLabels={meta.domains} labels={labels} onClose={() => setOpen(null)} />}
    </div>
  );
}
