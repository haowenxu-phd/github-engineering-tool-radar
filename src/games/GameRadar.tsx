import { useEffect, useMemo, useState } from "react";
import { AUTHOR_NAME, AUTHOR_URL } from "../About";
import { BarList, ChartCard, PercentBars, useWidth } from "../dashboard/charts";
import { compact } from "../data";
import "./games.css";

/* ================================================================== data shapes (see game_radar/export.py) */
type Platform = "apple" | "steam";
interface PlatformSummary {
  charting: number;
  picks: number;
  median_size: number | null;
  share_under_300: number | null;
  sizes: [string, number][];
  genres: [string, number][];
  snapshots: string[];
}
interface Summary {
  generated_at: string;
  platforms: Record<Platform, PlatformSummary>;
  mechanics: [string, number, number, number, number, number][];
  analysed: number;
}
interface Game {
  id: string;
  p: Platform;
  name: string;
  dev: string | null;
  url: string;
  icon: string | null;
  genres: string[];
  tags: string[];
  size: number | null;
  price: number;
  cur: string | null;
  rating: number | null;
  votes: number | null;
  owners: string | null;
  best: number | null;
  pick: boolean;
  mech: string[];
  sess: string;
  oneHand: boolean;
  orient: string;
  offline: "yes" | "partial" | "no";
  interrupt: boolean;
  mood: string[];
  monet: string[];
  ret: string[];
  fit: number;
  feas: number;
}
interface Analysis {
  core_loop: string;
  hook: string;
  commuter_rationale: string;
  scope_note: string;
  original_twists: string[];
  confidence: number;
}
interface Move {
  id: string;
  country: string;
  chart: string;
  seg: string;
  rank: number;
  prev?: number;
  delta?: number;
  name?: string;
  icon?: string | null;
  url?: string;
  size?: number | null;
  genres?: string[];
  analysed?: boolean;
}
interface Movers {
  from: string | null;
  to: string | null;
  rising: Move[];
  falling: Move[];
  new: Move[];
}

type View = "overview" | "explore" | "movers";
const VIEWS: View[] = ["overview", "explore", "movers"];
const viewFromHash = (): View => {
  const v = window.location.hash.split("/")[1] as View;
  return VIEWS.includes(v) ? v : "overview";
};

const get = <T,>(f: string): Promise<T> => fetch(`data/games/${f}`, { cache: "no-cache" }).then((r) => r.json());
let longCache: Promise<Record<string, Analysis>> | null = null;
let histCache: Promise<Record<string, [string, number][]>> | null = null;

/* ================================================================== labels */
const pretty = (s: string) =>
  s.replace(/-/g, " ").replace(/\biap\b/, "IAP").replace(/\b4x\b/, "4X").replace(/\basmr\b/, "ASMR").replace(/^./, (c) => c.toUpperCase());
const PLATFORM: Record<Platform, string> = { apple: "App Store", steam: "Steam" };
const CHART: Record<string, string> = {
  "top-free": "Top free", "top-paid": "Top paid", "top-grossing": "Top grossing",
  "most-played": "Most played", "top-sellers": "Top sellers", tag: "Tag",
};
const chartLabel = (m: Move) =>
  `${m.country === "global" ? "Global" : m.country.toUpperCase()} · ${CHART[m.chart] ?? m.chart}` +
  (m.seg !== "all" ? ` · ${pretty(m.seg)}` : "");
const size = (mb: number | null | undefined) =>
  mb == null ? "size n/a" : mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`;
const SESSIONS = ["<1", "1-3", "3-10", "10-30", "30+"];

function Icon({ src, name }: { src?: string | null; name: string }) {
  return src ? (
    <img className="g-icon" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
  ) : (
    <span className="g-icon g-icon-empty" aria-hidden="true">{name.slice(0, 1)}</span>
  );
}

function FitBadge({ fit }: { fit: number }) {
  return (
    <span className={`fit fit-${fit >= 4 ? "high" : fit >= 3 ? "mid" : "low"}`} title="Commuter fit (AI, 1-5)">
      Fit {fit}/5
    </span>
  );
}

/* ================================================================== page */
export default function GameRadar() {
  const [view, setView] = useState<View>(viewFromHash);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [games, setGames] = useState<Game[] | null>(null);
  const [movers, setMovers] = useState<Record<Platform, Movers> | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([get<Summary>("summary.json"), get<{ games: Game[] }>("games.json"), get<Record<Platform, Movers>>("movers.json")])
      .then(([s, g, m]) => {
        setSummary(s);
        setGames(g.games);
        setMovers(m);
      })
      .catch((e) => setError(String(e)));
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const link = (v: View, label: string) => (
    <a href={`#games/${v}`} className={view === v ? "active" : ""} aria-current={view === v ? "page" : undefined}>
      {label}
    </a>
  );

  return (
    <div className="app games">
      <div className="byline">
        <a href="#explorer">← Digital Engineering Tool Radar</a>
        <span aria-hidden="true">·</span>
        <span>
          Developed by{" "}
          <a href={AUTHOR_URL} target="_blank" rel="noreferrer">
            {AUTHOR_NAME} ↗
          </a>
        </span>
      </div>
      <header className="top">
        <div className="brand">
          <h1>Game Market Radar</h1>
          <p>
            What is charting on the App Store and Steam, how big it is, and which game designs fit "dead time": the
            commute, the queue, the toilet break. Use it to study winning mechanics, then design something original.
          </p>
        </div>
        <nav className="tabs" aria-label="Game radar views">
          {link("overview", "Overview")}
          {link("explore", "Explore")}
          {link("movers", "Daily movers")}
        </nav>
      </header>

      {error ? (
        <div className="state">Could not load game data: {error}</div>
      ) : !summary || !games || !movers ? (
        <div className="state">Loading game charts…</div>
      ) : (
        <>
          {view === "overview" && <Overview s={summary} games={games} />}
          {view === "explore" && <Explore games={games} />}
          {view === "movers" && <MoversView movers={movers} />}
        </>
      )}

      <footer className="foot">
        Data from Apple's public top-chart RSS feeds and iTunes Lookup (AU, US, UK, CN), Steam's official charts and
        store API, and SteamSpy estimates. Gameplay fields are AI readings of store pages, not play-tests.
        {summary && <> Updated {summary.generated_at.slice(0, 10)}.</>}
      </footer>
    </div>
  );
}

/* ================================================================== overview */
function Overview({ s, games }: { s: Summary; games: Game[] }) {
  const a = s.platforms.apple;
  const st = s.platforms.steam;
  const picks = games.filter((g) => g.pick);
  const share = (f: (g: Game) => boolean, xs = picks) => (xs.length ? Math.round((xs.filter(f).length / xs.length) * 100) : 0);
  const days = Math.max(a?.snapshots.length ?? 0, st?.snapshots.length ?? 0);

  const profile = (label: string, f: (g: Game) => number) => ({
    id: label, label,
    parts: [0, 1, 2].map((i) => picks.filter((g) => f(g) === i).length),
  });
  const profileRows = [
    profile("One-handed", (g) => (g.oneHand ? 2 : 0)),
    profile("Plays offline", (g) => (g.offline === "yes" ? 2 : g.offline === "partial" ? 1 : 0)),
    profile("Stop any second", (g) => (g.interrupt ? 2 : 0)),
    profile("Session ≤ 3 min", (g) => (g.sess === "<1" || g.sess === "1-3" ? 2 : g.sess === "3-10" ? 1 : 0)),
    profile("Portrait", (g) => (g.orient === "portrait" ? 2 : g.orient === "both" ? 1 : 0)),
  ];
  const count = (key: (g: Game) => string[], xs = picks) => {
    const m = new Map<string, number>();
    xs.forEach((g) => key(g).forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)));
    return [...m].sort((x, y) => y[1] - x[1]);
  };
  const monet = count((g) => g.monet);
  const retention = count((g) => g.ret);

  return (
    <>
      <div className="stat-tiles">
        <div className="stat-tile">
          <span>App Store charting games</span>
          <strong>{a?.charting.toLocaleString() ?? "-"}</strong>
          <em>median {size(a?.median_size)} · {Math.round((a?.share_under_300 ?? 0) * 100)}% under 300 MB</em>
        </div>
        <div className="stat-tile">
          <span>Steam charting games</span>
          <strong>{st?.charting.toLocaleString() ?? "-"}</strong>
          <em>median {size(st?.median_size)} · {Math.round((st?.share_under_300 ?? 0) * 100)}% under 300 MB</em>
        </div>
        <div className="stat-tile">
          <span>Commuter-friendly hits</span>
          <strong>{((a?.picks ?? 0) + (st?.picks ?? 0)).toLocaleString()}</strong>
          <em>small, casual, well rated</em>
        </div>
        <div className="stat-tile">
          <span>AI gameplay analyses</span>
          <strong>{s.analysed.toLocaleString()}</strong>
          <em>{days} daily snapshot{days === 1 ? "" : "s"} so far</em>
        </div>
      </div>

      <section className="dash-section">
        <div className="section-head">
          <h2>Which designs are worth copying (the mechanic, not the game)?</h2>
          <p>
            Each bubble is a core mechanic, sized by how many analysed hits use it. Up = better for short on-the-go play;
            right = easier for a solo developer to build. The top-right corner is the sweet spot.
          </p>
        </div>
        <div className="chart-grid">
          <ChartCard
            wide
            title="Mechanic opportunity map"
            subtitle={`Average AI scores across ${s.analysed} analysed games (commuter picks + chart leaders)`}
            note="Scores are AI estimates from store pages. Bubbles with only 1-2 games are noisy."
            table={{
              columns: ["Mechanic", "Games", "Avg commuter fit", "Avg solo feasibility", "Median size (MB)", "Commuter picks"],
              rows: s.mechanics.map((m) => [pretty(m[0]), m[1], m[2], m[3], Math.round(m[4]), m[5]]),
            }}
          >
            <Opportunity rows={s.mechanics} />
          </ChartCard>
          <ChartCard
            title="How commuter picks play"
            subtitle={`Share of ${picks.length} analysed commuter picks`}
            legend={<ul className="viz-legend">{["No", "Partly", "Yes"].map((l, i) => <li key={l}><span className="swatch" style={{ background: `var(--ord-${i + 1})` }} />{l}</li>)}</ul>}
            table={{ columns: ["Trait", "No", "Partly", "Yes"], rows: profileRows.map((r) => [r.label, ...r.parts]) }}
          >
            <PercentBars rows={profileRows} parts={["No", "Partly", "Yes"].map((l, i) => ({ label: l, color: `var(--ord-${i + 1})` }))} />
          </ChartCard>
          <ChartCard
            title="What brings players back"
            subtitle="Retention hooks among commuter picks"
            table={{ columns: ["Hook", "Games"], rows: retention.map(([k, v]) => [pretty(k), v]) }}
          >
            <BarList items={retention.slice(0, 8).map(([k, v]) => ({ key: k, label: pretty(k), value: v, display: `${share((g) => g.ret.includes(k))}%` }))} />
          </ChartCard>
          <ChartCard
            title="How they make money"
            subtitle="Monetisation among commuter picks"
            table={{ columns: ["Model", "Games"], rows: monet.map(([k, v]) => [pretty(k), v]) }}
          >
            <BarList items={monet.map(([k, v]) => ({ key: k, label: pretty(k), value: v, display: `${share((g) => g.monet.includes(k))}%` }))} />
          </ChartCard>
          <ChartCard
            title="Session length"
            subtitle="Typical minutes per sitting, commuter picks"
            table={{ columns: ["Minutes", "Games"], rows: SESSIONS.map((x) => [x, picks.filter((g) => g.sess === x).length]) }}
          >
            <BarList items={SESSIONS.map((x) => ({ key: x, label: `${x} min`, value: picks.filter((g) => g.sess === x).length }))} />
          </ChartCard>
        </div>
      </section>

      <section className="dash-section">
        <div className="section-head">
          <h2>Market shape: size and genre</h2>
          <p>
            Phones are where small games win: charting mobile games are a fraction of a typical Steam download. A
            short-session game should aim well under 300 MB.
          </p>
        </div>
        <div className="chart-grid">
          {(["apple", "steam"] as Platform[]).filter((p) => s.platforms[p]).map((p) => (
            <ChartCard
              key={p + "size"}
              title={`${PLATFORM[p]}: download size`}
              subtitle={`${s.platforms[p].charting.toLocaleString()} charting games`}
              table={{ columns: ["Size", "Games"], rows: s.platforms[p].sizes }}
            >
              <BarList items={s.platforms[p].sizes.map(([k, v]) => ({ key: k, label: k, value: v }))} />
            </ChartCard>
          ))}
          {(["apple", "steam"] as Platform[]).filter((p) => s.platforms[p]).map((p) => (
            <ChartCard
              key={p + "genre"}
              title={p === "apple" ? "App Store: genres" : "Steam: player tags"}
              subtitle={p === "apple" ? "Store genres of charting games" : "Top 3 tags per charting game"}
              table={{ columns: ["Genre", "Games"], rows: s.platforms[p].genres }}
            >
              <BarList items={s.platforms[p].genres.slice(0, 12).map(([k, v]) => ({ key: k, label: k, value: v }))} />
            </ChartCard>
          ))}
        </div>
      </section>
    </>
  );
}

/** Bubble scatter: x = solo-dev feasibility, y = commuter fit, area = number of games. */
function Opportunity({ rows }: { rows: Summary["mechanics"] }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const data = rows.filter((r) => r[1] >= 2);
  const H = 400, m = { t: 16, r: 20, b: 44, l: 48 };
  const iw = Math.max(0, w - m.l - m.r), ih = H - m.t - m.b;
  // zoom each axis to the data (scores cluster high), on half-point steps
  const floorHalf = (v: number) => Math.max(1, Math.floor(v * 2 - 0.6) / 2);
  const xlo = floorHalf(Math.min(5, ...data.map((r) => r[3]))), ylo = floorHalf(Math.min(5, ...data.map((r) => r[2])));
  const hi = 5;
  const x = (v: number) => m.l + ((v - xlo) / (hi - xlo)) * iw;
  const y = (v: number) => m.t + ih - ((v - ylo) / (hi - ylo)) * ih;
  const ticks = (lo: number) => Array.from({ length: Math.round((hi - lo) * 2) + 1 }, (_, i) => lo + i / 2);
  const maxN = Math.max(1, ...data.map((r) => r[1]));
  const rad = (n: number) => 4 + Math.sqrt(n / maxN) * (w < 600 ? 16 : 24);
  const labelled = new Set(data.slice().sort((p, q) => q[1] - p[1]).slice(0, w < 600 ? 6 : 12).map((r) => r[0]));
  const hv = data.find((r) => r[0] === hover);
  return (
    <div className="viz-host" ref={ref} style={{ height: H }}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Mechanic opportunity bubble chart">
          <rect x={x(4)} y={m.t} width={x(5) - x(4)} height={y(4) - m.t} className="opp-zone" />
          <text x={x(5) - 6} y={m.t + 14} textAnchor="end" className="opp-zone-label">sweet spot</text>
          {ticks(ylo).map((v) => (
            <g key={"y" + v}>
              <line x1={m.l} x2={m.l + iw} y1={y(v)} y2={y(v)} className="opp-grid" />
              <text x={m.l - 8} y={y(v) + 4} textAnchor="end" className="opp-tick">{v}</text>
            </g>
          ))}
          {ticks(xlo).map((v) => (
            <g key={"x" + v}>
              <line y1={m.t} y2={m.t + ih} x1={x(v)} x2={x(v)} className="opp-grid" />
              <text x={x(v)} y={m.t + ih + 16} textAnchor="middle" className="opp-tick">{v}</text>
            </g>
          ))}
          <text x={m.l + iw / 2} y={H - 6} textAnchor="middle" className="opp-axis">Solo-dev feasibility →</text>
          <text transform={`translate(12 ${m.t + ih / 2}) rotate(-90)`} textAnchor="middle" className="opp-axis">Commuter fit →</text>
          {data.map((r) => (
            <circle
              key={r[0]}
              cx={x(r[3])}
              cy={y(r[2])}
              r={rad(r[1])}
              className={"opp-dot" + (hover === r[0] ? " on" : "")}
              tabIndex={0}
              onMouseEnter={() => setHover(r[0])}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(r[0])}
              onBlur={() => setHover(null)}
            />
          ))}
          {data.filter((r) => labelled.has(r[0])).map((r) => (
            <text key={r[0] + "l"} x={x(r[3])} y={y(r[2]) - rad(r[1]) - 4} textAnchor="middle" className="opp-label">
              {pretty(r[0])}
            </text>
          ))}
        </svg>
      )}
      {hv && (
        <div className="viz-tip" style={{ left: Math.min(Math.max(x(hv[3]), 140), w - 140), top: y(hv[2]) - rad(hv[1]) }}>
          <strong>{pretty(hv[0])}</strong> · {hv[1]} games ({hv[5]} commuter picks)
          <br />Commuter fit {hv[2].toFixed(1)} · feasibility {hv[3].toFixed(1)} · median {size(hv[4])}
        </div>
      )}
    </div>
  );
}

/* ================================================================== explorer */
type Sort = "fit" | "rank" | "rating" | "small";
function Explore({ games }: { games: Game[] }) {
  const [q, setQ] = useState("");
  const [platform, setPlatform] = useState<"" | Platform>("");
  const [mech, setMech] = useState("");
  const [minFit, setMinFit] = useState(4);
  const [picksOnly, setPicksOnly] = useState(true);
  const [oneHand, setOneHand] = useState(false);
  const [offline, setOffline] = useState(false);
  const [sort, setSort] = useState<Sort>("fit");
  const [limit, setLimit] = useState(48);
  const [open, setOpen] = useState<Game | null>(null);

  const mechs = useMemo(() => {
    const m = new Map<string, number>();
    games.forEach((g) => g.mech[0] && m.set(g.mech[0], (m.get(g.mech[0]) ?? 0) + 1));
    return [...m].sort((a, b) => b[1] - a[1]);
  }, [games]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = games.filter(
      (g) =>
        (!platform || g.p === platform) &&
        (!mech || g.mech.includes(mech)) &&
        g.fit >= minFit &&
        (!picksOnly || g.pick) &&
        (!oneHand || g.oneHand) &&
        (!offline || g.offline === "yes") &&
        (!needle || [g.name, g.dev ?? "", ...g.genres, ...g.tags, ...g.mech].join(" ").toLowerCase().includes(needle)),
    );
    const by: Record<Sort, (a: Game, b: Game) => number> = {
      fit: (a, b) => b.fit - a.fit || b.feas - a.feas || (a.best ?? 1e9) - (b.best ?? 1e9),
      rank: (a, b) => (a.best ?? 1e9) - (b.best ?? 1e9),
      rating: (a, b) => (b.p === "apple" ? (b.rating ?? 0) * 20 : b.rating ?? 0) - (a.p === "apple" ? (a.rating ?? 0) * 20 : a.rating ?? 0),
      small: (a, b) => (a.size ?? 1e9) - (b.size ?? 1e9),
    };
    return out.sort(by[sort]);
  }, [games, q, platform, mech, minFit, picksOnly, oneHand, offline, sort]);

  return (
    <>
      <div className="toolbar">
        <input type="search" placeholder="Search games, mechanics, genres… e.g. merge, word, idle" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search games" />
        <label>
          Platform
          <select value={platform} onChange={(e) => setPlatform(e.target.value as "" | Platform)}>
            <option value="">Both</option>
            <option value="apple">App Store</option>
            <option value="steam">Steam</option>
          </select>
        </label>
        <label>
          Mechanic
          <select value={mech} onChange={(e) => setMech(e.target.value)}>
            <option value="">Any</option>
            {mechs.map(([m, n]) => <option key={m} value={m}>{pretty(m)} ({n})</option>)}
          </select>
        </label>
        <label>
          Commuter fit
          <select value={minFit} onChange={(e) => setMinFit(Number(e.target.value))}>
            {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v === 1 ? "Any" : `${v}+`}</option>)}
          </select>
        </label>
        <label>
          Sort
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="fit">Best commuter fit</option>
            <option value="rank">Best chart rank</option>
            <option value="rating">Highest rated</option>
            <option value="small">Smallest download</option>
          </select>
        </label>
      </div>
      <div className="g-checks">
        <label className="toggle"><input type="checkbox" checked={picksOnly} onChange={(e) => setPicksOnly(e.target.checked)} /> Commuter picks only</label>
        <label className="toggle"><input type="checkbox" checked={oneHand} onChange={(e) => setOneHand(e.target.checked)} /> One-handed</label>
        <label className="toggle"><input type="checkbox" checked={offline} onChange={(e) => setOffline(e.target.checked)} /> Fully offline</label>
        <span className="muted">{list.length.toLocaleString()} games</span>
      </div>
      {list.length === 0 ? (
        <div className="state">No games match these filters.</div>
      ) : (
        <div className="grid">
          {list.slice(0, limit).map((g) => <GameCard key={g.id} g={g} onOpen={setOpen} />)}
        </div>
      )}
      {limit < list.length && (
        <button className="more" onClick={() => setLimit((l) => l + 48)}>Show more ({(list.length - limit).toLocaleString()} left)</button>
      )}
      {open && <GameDetail g={open} onClose={() => setOpen(null)} />}
    </>
  );
}

const ratingText = (g: Game) =>
  g.rating == null ? "no rating" : g.p === "apple" ? `★ ${g.rating.toFixed(1)} (${compact(g.votes ?? 0)})` : `${g.rating}% 👍 (${compact(g.votes ?? 0)})`;

function GameCard({ g, onOpen }: { g: Game; onOpen: (g: Game) => void }) {
  return (
    <article className="card g-card" onClick={() => onOpen(g)} tabIndex={0} onKeyDown={(e) => e.key === "Enter" && onOpen(g)}>
      <header className="g-card-head">
        <Icon src={g.icon} name={g.name} />
        <div className="g-title">
          <h2>{g.name}</h2>
          <p className="muted small">{g.dev} · {PLATFORM[g.p]}</p>
        </div>
        <FitBadge fit={g.fit} />
      </header>
      <div className="card-stats">
        <span className="stat"><strong>{size(g.size)}</strong></span>
        <span className="stat">{ratingText(g)}</span>
        <span className="stat">{g.price ? `${g.price} ${g.cur ?? ""}` : "free"}</span>
        {g.best && <span className="stat muted">best #{g.best}</span>}
      </div>
      <div className="tags">
        {g.mech.map((m) => <span key={m} className="tag tag-cat">{pretty(m)}</span>)}
        <span className="tag">{g.sess} min</span>
        {g.oneHand && <span className="tag">one hand</span>}
        {g.offline === "yes" && <span className="tag">offline</span>}
      </div>
    </article>
  );
}

function Sparkline({ points }: { points: [string, number][] }) {
  if (points.length < 2) return <p className="muted small">Rank history appears after a few daily snapshots ({points.length} so far{points[0] ? `: best #${points[0][1]} on ${points[0][0]}` : ""}).</p>;
  const W = 300, H = 60;
  const maxR = Math.max(...points.map((p) => p[1]));
  const xs = (i: number) => 4 + (i / (points.length - 1)) * (W - 8);
  const ys = (r: number) => 6 + ((r - 1) / Math.max(1, maxR - 1)) * (H - 12); // rank 1 at the top
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="g-spark" role="img" aria-label="Best chart rank per day">
      <polyline points={points.map((p, i) => `${xs(i)},${ys(p[1])}`).join(" ")} />
      {points.map((p, i) => <circle key={p[0]} cx={xs(i)} cy={ys(p[1])} r={2.5}><title>{p[0]}: #{p[1]}</title></circle>)}
    </svg>
  );
}

function GameDetail({ g, onClose }: { g: Game; onClose: () => void }) {
  const [a, setA] = useState<Analysis | null | undefined>(undefined);
  const [hist, setHist] = useState<[string, number][]>([]);
  useEffect(() => {
    longCache ??= get("analyses.json");
    histCache ??= get("history.json");
    longCache.then((d) => setA(d[g.id] ?? null)).catch(() => setA(null));
    histCache.then((d) => setHist(d[g.id] ?? [])).catch(() => setHist([]));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [g.id, onClose]);
  const row = (title: string, items: string[]) =>
    items.length ? (
      <div className="detail-row">
        <h4>{title}</h4>
        <div className="tags">{items.map((i) => <span key={i} className="tag">{pretty(i)}</span>)}</div>
      </div>
    ) : null;
  return (
    <div className="overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={g.name}>
        <button className="close" onClick={onClose} aria-label="Close">×</button>
        <div className="g-card-head">
          <Icon src={g.icon} name={g.name} />
          <div className="g-title">
            <h2 className="drawer-title">{g.name}</h2>
            <p className="muted small">{g.dev} · {PLATFORM[g.p]}</p>
          </div>
        </div>
        <div className="card-stats">
          <span className="stat"><strong>{size(g.size)}</strong></span>
          <span className="stat">{ratingText(g)}</span>
          <span className="stat">{g.price ? `${g.price} ${g.cur ?? ""}` : "free"}</span>
          {g.owners && <span className="stat">{g.owners} owners</span>}
        </div>
        <div className="drawer-links">
          <a href={g.url} target="_blank" rel="noreferrer">Open store page ↗</a>
        </div>
        {a === undefined ? (
          <p className="notice">Loading analysis…</p>
        ) : a ? (
          <>
            <div className="detail-row"><h4>Core loop</h4><p>{a.core_loop}</p></div>
            <div className="detail-row"><h4>Why it hooks players</h4><p>{a.hook}</p></div>
            <div className="detail-row">
              <h4>Commuter fit</h4>
              <p><FitBadge fit={g.fit} /> {a.commuter_rationale}</p>
              <p className="muted small">
                {g.sess} min sessions · {g.oneHand ? "one hand" : "two hands"} · {g.orient} · offline: {g.offline} ·{" "}
                {g.interrupt ? "can stop any second" : "hard to interrupt"}
              </p>
            </div>
            <div className="detail-row">
              <h4>Can a solo developer build this style?</h4>
              <p><strong>{g.feas}/5</strong>: {a.scope_note}</p>
            </div>
            {row("Mechanics", g.mech)}
            {row("Mood", g.mood)}
            {row("Retention hooks", g.ret)}
            {row("Monetisation", g.monet)}
            <div className="detail-row">
              <h4>Original game ideas using this mechanic</h4>
              <ul className="ideas">{a.original_twists.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
            <div className="detail-row"><h4>Best chart rank per day</h4><Sparkline points={hist} /></div>
            <p className="muted small">AI reading of the store page · confidence {a.confidence}. Genres: {[...g.genres, ...g.tags.slice(0, 4)].join(", ")}.</p>
          </>
        ) : (
          <p className="notice">No AI analysis for this game yet.</p>
        )}
      </aside>
    </div>
  );
}

/* ================================================================== daily movers */
function MoversView({ movers }: { movers: Record<Platform, Movers> }) {
  const [p, setP] = useState<Platform>("apple");
  const m = movers[p];
  const ready = m && m.from;
  return (
    <>
      <div className="toolbar g-movers-bar">
        <div className="seg" role="group" aria-label="Platform">
          {(["apple", "steam"] as Platform[]).map((x) => (
            <button key={x} className={p === x ? "active" : ""} aria-pressed={p === x} onClick={() => setP(x)}>{PLATFORM[x]}</button>
          ))}
        </div>
        <span className="muted">
          {ready ? <>Comparing <strong>{m.from}</strong> → <strong>{m.to}</strong> across every chart, country and genre (top 100)</> : null}
        </span>
      </div>
      {!ready ? (
        <div className="state">
          Rank tracking needs at least two daily snapshots{m?.to ? ` (first snapshot: ${m.to})` : ""}. Run{" "}
          <code>python -m game_radar daily</code> once a day and risers will appear here.
        </div>
      ) : (
        <div className="chart-grid">
          <MoveList title="Climbing fastest" sub="Biggest rank gains, weighted toward the top of each chart" rows={m.rising} kind="up" />
          <MoveList title="New on the charts" sub={"Entered a top-100 chart since the previous snapshot" + (p === "steam" ? " (official Steam charts only, not tag lists)" : "")} rows={m.new} kind="new" />
          <MoveList title="Falling" sub="Biggest drops" rows={m.falling} kind="down" />
        </div>
      )}
    </>
  );
}

function MoveList({ title, sub, rows, kind }: { title: string; sub: string; rows: Move[]; kind: "up" | "down" | "new" }) {
  const [n, setN] = useState(15);
  return (
    <section className="chart-card">
      <header className="chart-head">
        <div>
          <h3>{title}</h3>
          <p className="chart-sub">{sub}</p>
        </div>
      </header>
      {rows.length === 0 ? (
        <p className="muted">Nothing yet.</p>
      ) : (
        <ol className="moves">
          {rows.slice(0, n).map((r) => (
            <li key={r.id + r.country + r.chart + r.seg}>
              <Icon src={r.icon} name={r.name ?? "?"} />
              <div className="move-main">
                <a href={r.url} target="_blank" rel="noreferrer">{r.name ?? r.id}</a>
                <span className="muted small">{chartLabel(r)} · {size(r.size)}{r.genres?.length ? ` · ${r.genres.join(", ")}` : ""}</span>
              </div>
              <div className={`move-delta ${kind}`}>
                {kind === "new" ? <>NEW <b>#{r.rank}</b></> : <><span className="muted small">#{r.prev} →</span> <b>#{r.rank}</b> <em>{kind === "up" ? "▲" : "▼"}{Math.abs(r.delta ?? 0)}</em></>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {n < rows.length && <button className="table-toggle" onClick={() => setN(n + 15)}>Show more</button>}
    </section>
  );
}
