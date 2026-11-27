import { Suspense, lazy, useEffect, useState } from "react";
import About, { AUTHOR_NAME, AUTHOR_URL } from "./About";
import Dashboard from "./dashboard/Dashboard";
import Explorer from "./Explorer";
import type { Meta, Taxonomy, Tool } from "./types";
import VModel from "./vmodel/VModel";

const KnowledgeGraph = lazy(() => import("./graph/KnowledgeGraph"));
const GameRadar = lazy(() => import("./games/GameRadar"));

const isGamesHash = () => window.location.hash.slice(1).split("/")[0] === "games";

/** Two apps on one site: the tool radar (default) and the game market radar (#games/...). */
export default function App() {
  const [games, setGames] = useState(isGamesHash);
  useEffect(() => {
    const onHash = () => {
      const g = isGamesHash();
      setGames((prev) => {
        if (prev !== g) window.scrollTo({ top: 0 });
        return g;
      });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    document.title = games ? "Game Market Radar" : "Digital Engineering Tool Radar";
  }, [games]);
  return games ? (
    <Suspense fallback={<div className="state">Loading game radar…</div>}>
      <GameRadar />
    </Suspense>
  ) : (
    <ToolRadar />
  );
}

type Tab = "explorer" | "dashboard" | "vmodel" | "graph" | "about";
const TABS: Tab[] = ["explorer", "dashboard", "vmodel", "graph", "about"];
const tabFromHash = (): Tab => {
  const h = window.location.hash.slice(1) as Tab;
  return TABS.includes(h) ? h : "explorer";
};

function ToolRadar() {
  const [tools, setTools] = useState<Tool[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [tax, setTax] = useState<Taxonomy | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(tabFromHash);

  useEffect(() => {
    // "no-cache" = always revalidate, so a daily data refresh shows up without a hard reload
    Promise.all([
      fetch("data/tools.json", { cache: "no-cache" }).then((r) => r.json()),
      fetch("data/taxonomy.json", { cache: "no-cache" }).then((r) => r.json()),
    ])
      .then(([d, t]) => {
        setTools(d.tools);
        setMeta(d.meta);
        setTax(t);
      })
      .catch((e) => setError(String(e)));
    const onHash = () => {
      setTab(tabFromHash());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (error) return <div className="state">Could not load data: {error}</div>;
  if (!tools || !meta) return <div className="state">Loading tools…</div>;

  const tabLink = (id: Tab, label: string) => (
    <a href={`#${id}`} className={tab === id ? "active" : ""} aria-current={tab === id ? "page" : undefined}>
      {label}
    </a>
  );

  return (
    <div className="app">
      <div className="byline">
        <a href="#games">Game Market Radar</a>
        <span aria-hidden="true">·</span>
        <a href="#about" className={tab === "about" ? "active" : ""}>About</a>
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
          <h1>Digital Engineering Tool Radar</h1>
          <p>
            Trending open-source tools for Digital &amp; Systems Engineering students: what is rising on GitHub, what it is
            for, and where it fits in the engineering lifecycle.
          </p>
        </div>
        <nav className="tabs" aria-label="Views">
          {tabLink("explorer", "Explorer")}
          {tabLink("dashboard", "Trends")}
          {tabLink("vmodel", "V-model")}
          {tabLink("graph", "Graph")}
          {tabLink("about", "About")}
        </nav>
      </header>

      {tab === "explorer" && <Explorer tools={tools} meta={meta} tax={tax} />}
      {tab === "dashboard" && <Dashboard tools={tools} meta={meta} tax={tax} />}
      {tab === "vmodel" && <VModel tools={tools} meta={meta} tax={tax} />}
      {tab === "graph" && (
        <Suspense fallback={<div className="state">Loading graph…</div>}>
          <KnowledgeGraph tools={tools} meta={meta} tax={tax} />
        </Suspense>
      )}
      {tab === "about" && <About meta={meta} />}

      <footer className="foot">
        Data from the GitHub and GitLab APIs ({meta.count.toLocaleString()} tools, updated {meta.generated_at.slice(0, 10)}).
        Star counts are a popularity signal, not a quality guarantee: check maturity and licence before adopting a tool.
        <br />
        Designed and developed by{" "}
        <a href={AUTHOR_URL} target="_blank" rel="noreferrer">
          {AUTHOR_NAME}
        </a>
        .
      </footer>
    </div>
  );
}
