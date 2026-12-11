import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createShare,
  deleteAnalysis,
  getAnalysis,
  getSharedBrief,
  listAnalyses,
  revokeShare,
  saveAnalysis,
  updateBrief,
} from "../lib/storage";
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

    const share = await createShare(sessionId, saved.id);
    assert.ok(share);
    assert.match(share.token, /^[a-f0-9]{64}$/);
    assert.ok(Date.parse(share.expiresAt) > Date.now());
    assert.equal((await getSharedBrief(share.token))?.briefText, "Edited brief");
    assert.equal(await createShare(otherSessionId, saved.id), null);
    assert.equal(await revokeShare(otherSessionId, saved.id), false);

    const replacement = await createShare(sessionId, saved.id);
    assert.ok(replacement);
    assert.equal(await getSharedBrief(share.token), null);
    assert.equal((await getSharedBrief(replacement.token))?.summary, analysis.summary);
    assert.equal(await revokeShare(sessionId, saved.id), true);
    assert.equal(await getSharedBrief(replacement.token), null);

    const activeShare = await createShare(sessionId, saved.id);
    assert.ok(activeShare);
    assert.equal(await deleteAnalysis(sessionId, saved.id), true);
    assert.equal(await getSharedBrief(activeShare.token), null);
    assert.equal(await getAnalysis(sessionId, saved.id), null);
  } finally {
    await deleteAnalysis(sessionId, saved.id);
  }
});
