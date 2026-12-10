import type { Analysis, Item, Question } from "./schema";
import { findVague } from "./vague";

const TOPICS = [
  { label: "Deadline / delivery date", test: /(deadline|\bdue\b|\bby\s+(mon|tue|wed|thu|fri|sat|sun|\d)|\d{1,2}[\/-]\d{1,2}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i, q: "What is the exact deadline or delivery date?", p: "high" },
  { label: "Budget", test: /(budget|price|cost|₹|\brs\.?\b|\binr\b|\$|€|\d\s?k\b)/i, q: "What is the budget, in which currency, and is it a fixed limit?", p: "high" },
  { label: "Target users", test: /(users?|customers?|audience|students?|visitors?|clients?)/i, q: "Who are the target users?", p: "medium" },
  { label: "Platform", test: /(web|website|app|android|ios|mobile|desktop)/i, q: "Which platform(s) must it run on?", p: "medium" },
  { label: "Content (text, logo, images)", test: /(content|logo|images?|photos?|text|copy)/i, q: "Who will provide the content, logo and images?", p: "medium" },
  { label: "Number of pages / screens", test: /\b(\d+|one|two|three|four|five|several)\s+(pages?|screens?|sections?)\b/i, q: "How many pages or screens are needed?", p: "medium" },
  { label: "Approval process", test: /(approv|sign.?off|review)/i, q: "Who approves the final deliverable?", p: "low" },
] as const;

const CONFLICTS = [
  { a: /(asap|urgent|tomorrow|this week)/i, b: /(many|multiple|complete|full|advanced|everything|all features)/i, d: "Very short timeline combined with a large scope." },
  { a: /(cheap|low budget|affordable)/i, b: /(premium|high.?end|luxury|enterprise)/i, d: "Low cost combined with premium expectations." },
];

export function demoAnalyze(text: string): Analysis {
  const items: Item[] = [];
  const questions: Question[] = [];
  const re = /[^.!?\n]+[.!?]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0].trim();
    if (s.length < 4 || (s.length < 25 && /^(hi|hello|hey|dear|thanks|thank you|regards)\b/i.test(s))) continue;
    const category: Item["category"] =
      /(deadline|\bby\s+\w+day|\d{1,2}[\/-]\d{1,2})/i.test(s) ? "date"
      : /(budget|price|cost|₹|\$|€|\d\s?k\b)/i.test(s) ? "constraint"
      : /\b(add|include|feature|login|payment|search|upload|support)\b/i.test(s) ? "feature"
      : /\b(website|app|logo|design|report|dashboard|page|document|software)\b/i.test(s) ? "deliverable"
      : "requirement";
    const vague = findVague(s);
    const terms = [...new Set(vague.map((v) => v.term.toLowerCase()))];
    const id = `d${items.length + 1}`;
    items.push({ id, category, text: s.replace(/[.!?]+$/, ""), status: vague.length ? "unclear" : "confirmed", evidence: s, issue: vague.length ? `Vague wording: ${terms.map((t) => `"${t}"`).join(", ")}` : "" });
    if (vague.length) questions.push({ question: `What exactly do you mean by "${terms[0]}"? Please give an example or a measurable target.`, priority: /asap|soon|around|urgent/i.test(terms.join(" ")) ? "high" : "medium", itemId: id });
  }
  for (const t of TOPICS) {
    if (t.test.test(text)) continue;
    const id = `d${items.length + 1}`;
    items.push({ id, category: "requirement", text: t.label, status: "missing", evidence: "", issue: "Not mentioned in the request." });
    questions.push({ question: t.q, priority: t.p, itemId: id });
  }
  const conflicts = CONFLICTS.flatMap((c) => {
    const a = c.a.exec(text), b = c.b.exec(text);
    return a && b ? [{ description: c.d, evidence: [a[0], b[0]] }] : [];
  });
  const order = { high: 0, medium: 1, low: 2 };
  questions.sort((x, y) => order[x.priority] - order[y.priority]);
  return { summary: "", items, conflicts, questions };
}
