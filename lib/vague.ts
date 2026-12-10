import type { VagueHit } from "./schema";

export const VAGUE_TERMS = [
  "modern", "simple", "clean", "minimal", "minimalist", "nice", "good", "beautiful", "attractive", "professional",
  "user-friendly", "user friendly", "intuitive", "easy", "fast", "quick", "quickly", "asap", "soon", "urgent",
  "as soon as possible", "flexible", "scalable", "robust", "secure", "cheap", "affordable", "premium",
  "around", "approximately", "approx", "roughly", "some", "several", "many", "etc", "and so on", "as needed",
  "like", "similar to", "something like", "stuff", "better", "latest", "powerful", "smooth",
];

const RE = new RegExp(
  "(?<![\\w-])(" + [...VAGUE_TERMS].sort((a, b) => b.length - a.length).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")(?![\\w-])",
  "gi"
);

export function findVague(text: string): VagueHit[] {
  const hits: VagueHit[] = [];
  for (const m of text.matchAll(RE)) hits.push({ term: m[0], start: m.index!, end: m.index! + m[0].length });
  return hits;
}
