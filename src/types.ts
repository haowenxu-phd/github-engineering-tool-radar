/** Classification fields shipped in tools.json (used by lists, filters and charts). */
export interface ClassificationLite {
  is_engineering_relevant: boolean;
  summary: string;
  primary_category: string;
  lifecycle_phases: string[];
  disciplines: string[];
  career_roles: string[];
  trl: number;
  keywords: string[];
}

/** Drawer-only fields, loaded on demand from data/details/<shard>.json. */
export interface ClassificationDetail {
  relevance: number;
  what_it_does: string;
  subcategories: string[];
  trl_rationale: string;
  learning_curve: "beginner" | "intermediate" | "advanced";
  prerequisites: string[];
  cost_model: string;
  platforms: string[];
  teaching_uses: string[];
  student_project_ideas: string[];
  relations: { alternatives_to: string[]; integrates_with: string[]; built_on: string[] };
  confidence: "low" | "medium" | "high";
}

export type Classification = ClassificationLite & ClassificationDetail;

export interface ToolDetail {
  home: string | null;
  lic: string | null;
  forks: number;
  desc: string;
  cls?: ClassificationDetail;
}

export interface Tool {
  id: string;
  name: string;
  /** only present when not derivable (non-GitHub); use toolUrl() */
  url?: string;
  desc: string;
  lang: string | null;
  topics: string[];
  stars: number;
  created: string;
  pushed: string;
  spd: number;
  d7?: number;
  d30?: number;
  domains: string[];
  cls: ClassificationLite | null;
}

export interface Meta {
  generated_at: string;
  count: number;
  classified: number;
  domains: Record<string, string>;
}

interface Labeled {
  id: string;
  label: string;
  description?: string;
}

export interface Taxonomy {
  version: string;
  categories: (Labeled & { subcategories: Labeled[] })[];
  lifecycle_phases: Labeled[];
  disciplines: Labeled[];
  career_roles: Labeled[];
  trl_scale: { level: number; label: string; evidence: string }[];
  teaching_uses: Labeled[];
}

export type SortKey = "rising" | "week" | "stars" | "new" | "updated";
export type AgeKey = "all" | "90" | "365";

export interface Filters {
  q: string;
  domain: string | null;
  category: string | null;
  phase: string | null;
  discipline: string | null;
  role: string | null;
  minTrl: number;
  age: AgeKey;
  /** include tools the AI marked as not engineering-relevant */
  showOther: boolean;
}
