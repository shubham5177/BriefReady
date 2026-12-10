import type { Analysis, AnalysisResult, ReviewConflict, ReviewItem } from "./schema";
import { findVague } from "./vague";

const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Find `evidence` inside `original` (case-insensitive, whitespace- and quote-tolerant). Returns null if absent. */
export function locate(original: string, evidence: string): { start: number; end: number } | null {
  const e = evidence.trim();
  if (e.length < 3) return null;
  const pat = e.split(/\s+/).map((w) =>
    [...w].map((ch) => (/['\u2018\u2019]/.test(ch) ? "['\u2018\u2019]" : /["\u201c\u201d]/.test(ch) ? '["\u201c\u201d]' : esc(ch))).join("")
  ).join("\\s+");
  const m = new RegExp(pat, "i").exec(original);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

/**
 * Core rule of BriefReady: nothing is "confirmed" unless its evidence really exists in the
 * original text and contains no vague wording. Everything else is downgraded to "unclear".
 */
export function validate(original: string, raw: Analysis, mode: "gemini" | "demo"): AnalysisResult {
  const warnings: string[] = [];
  const idMap = new Map<string, string>();

  const items: ReviewItem[] = raw.items.map((it, idx) => {
    const id = `i${idx + 1}`;
    if (it.id) idMap.set(it.id, id);
    if (it.status === "missing") return { ...it, id, evidence: "", verified: true };

    const loc = locate(original, it.evidence);
    if (!loc) {
      warnings.push(`"${it.text}": evidence not found in the original request, so it is marked To be confirmed.`);
      return { ...it, id, status: "unclear" as const, evidence: "", issue: "Evidence not found in the original text.", verified: false };
    }
    const quote = original.slice(loc.start, loc.end);
    const out: ReviewItem = { ...it, id, evidence: quote, verified: true, start: loc.start, end: loc.end };
    const vague = findVague(quote);
    if (it.status === "confirmed" && vague.length) {
      out.status = "unclear";
      out.issue = `Vague wording: ${[...new Set(vague.map((v) => `"${v.term}"`))].join(", ")}`;
    }
    return out;
  });

  const conflicts: ReviewConflict[] = raw.conflicts
    .map((c) => ({
      description: c.description,
      evidence: c.evidence.flatMap((q) => {
        const l = locate(original, q);
        return l ? [{ quote: original.slice(l.start, l.end), ...l }] : [];
      }),
    }))
    .filter((c) => c.evidence.length > 0);

  const questions = raw.questions.map((q) => ({ ...q, itemId: q.itemId ? idMap.get(q.itemId) : undefined }));
  const n = (s: string) => items.filter((i) => i.status === s).length;
  const summary = raw.summary || `${items.length} items found: ${n("confirmed")} confirmed, ${n("unclear")} unclear, ${n("missing")} missing.`;

  return { mode, summary, items, conflicts, questions, vague: findVague(original), warnings };
}
