import type { AnalysisResult, ReviewItem } from "./schema";

const GROUPS: [ReviewItem["category"], string][] = [
  ["deliverable", "Deliverables"], ["feature", "Features"], ["requirement", "Requirements"],
  ["constraint", "Constraints"], ["date", "Dates"], ["responsibility", "Responsibilities"],
];

export function buildChecklist(r: AnalysisResult): string[] {
  return r.items.filter((i) => i.status === "confirmed" && ["deliverable", "feature", "requirement"].includes(i.category)).map((i) => i.text);
}

/** Builds the brief from CONFIRMED items only. Everything else is listed as "To be confirmed". */
export function buildBrief(r: AnalysisResult): string {
  const L: string[] = ["# Project Brief", ""];
  const conf = r.items.filter((i) => i.status === "confirmed");
  L.push("## Confirmed");
  if (!conf.length) L.push("_Nothing confirmed yet._");
  for (const [cat, title] of GROUPS) {
    const g = conf.filter((i) => i.category === cat);
    if (!g.length) continue;
    L.push("", `**${title}**`, ...g.map((i) => `- ${i.text} (source: "${i.evidence}")`));
  }
  const cl = buildChecklist(r);
  L.push("", "## Deliverables checklist", ...(cl.length ? cl.map((t) => `- [ ] ${t}`) : ["_None confirmed yet._"]));
  const open = r.items.filter((i) => i.status !== "confirmed");
  L.push("", "## To be confirmed", ...(open.length ? open.map((i) => `- ${i.text}: To be confirmed${i.issue ? ` (${i.issue})` : ""}`) : ["_Nothing open._"]));
  if (r.conflicts.length) L.push("", "## Possible conflicts", ...r.conflicts.map((c) => `- ${c.description} (${c.evidence.map((e) => `"${e.quote}"`).join(" vs ")})`));
  return L.join("\n");
}
