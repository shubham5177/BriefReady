import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { deleteAnalysis, getAnalysis, listAnalyses, saveAnalysis, updateBrief } from "../lib/storage";
import { demoAnalyze } from "../lib/demo";
import { validate } from "../lib/validate";

test("saved briefs are session-scoped, editable, and deletable", async () => {
  const sessionId = randomUUID().replace(/-/g, "");
  const otherSessionId = randomUUID().replace(/-/g, "");
  const requestText = "Build a project website by July 15 with a clear contact form.";
  const analysis = validate(requestText, demoAnalyze(requestText), "demo");
  const saved = await saveAnalysis(sessionId, requestText, analysis);

  try {
    const records = await listAnalyses(sessionId);
    assert.ok(records.some((record) => record.id === saved.id));
    assert.equal((await listAnalyses(otherSessionId)).some((record) => record.id === saved.id), false);

    const loaded = await getAnalysis(sessionId, saved.id);
    assert.equal(loaded?.requestText, requestText);
    assert.equal(loaded?.briefText, saved.briefText);

    assert.equal(await updateBrief(sessionId, saved.id, "Edited brief"), true);
    assert.equal((await getAnalysis(sessionId, saved.id))?.briefText, "Edited brief");
    assert.equal(await getAnalysis(otherSessionId, saved.id), null);
    assert.equal(await deleteAnalysis(sessionId, saved.id), true);
    assert.equal(await getAnalysis(sessionId, saved.id), null);
  } finally {
    await deleteAnalysis(sessionId, saved.id);
  }
});
