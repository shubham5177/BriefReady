import test from "node:test";
import assert from "node:assert/strict";
import { validate, locate } from "../lib/validate";
import { demoAnalyze } from "../lib/demo";
import type { Analysis } from "../lib/schema";

const ORIG = "Need a modern website for my shop. Add an online payment option. Budget is around 20k.";
const mk = (items: Analysis["items"]): Analysis => ({ summary: "", items, conflicts: [], questions: [] });

test("fabricated evidence is never confirmed", () => {
  const r = validate(ORIG, mk([{ id: "a", category: "feature", text: "Login", status: "confirmed", evidence: "Users must log in with Google", issue: "" }]), "gemini");
  assert.equal(r.items[0].status, "unclear");
  assert.equal(r.items[0].verified, false);
  assert.equal(r.warnings.length, 1);
});
test("confirmed item with vague wording is downgraded", () => {
  const r = validate(ORIG, mk([{ id: "a", category: "deliverable", text: "Modern website", status: "confirmed", evidence: "a modern website for my shop", issue: "" }]), "gemini");
  assert.equal(r.items[0].status, "unclear");
});
test("exact evidence stays confirmed, case/whitespace tolerant, with offsets", () => {
  const r = validate(ORIG, mk([{ id: "a", category: "feature", text: "Payment", status: "confirmed", evidence: "add an  ONLINE payment option", issue: "" }]), "gemini");
  assert.equal(r.items[0].status, "confirmed");
  assert.equal(ORIG.slice(r.items[0].start, r.items[0].end), "Add an online payment option");
});
test("conflict with invented quotes is dropped", () => {
  const raw = mk([]); raw.conflicts = [{ description: "x", evidence: ["totally invented quote"] }];
  assert.equal(validate(ORIG, raw, "gemini").conflicts.length, 0);
});
test("locate rejects empty/short evidence", () => { assert.equal(locate(ORIG, ""), null); assert.equal(locate(ORIG, "ab"), null); });
test("demo analysis never confirms vague or unverifiable items", () => {
  const r = validate(ORIG, demoAnalyze(ORIG), "demo");
  for (const i of r.items.filter((x) => x.status === "confirmed")) assert.ok(i.verified && i.evidence.length > 0);
  assert.ok(r.items.some((i) => i.status === "missing"));
  assert.equal(r.items.find((i) => i.text.includes("modern"))?.status, "unclear");
});
