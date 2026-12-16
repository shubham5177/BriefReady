import test from "node:test";
import assert from "node:assert/strict";
import { analyzeWithGemini, buildSystemPrompt } from "../lib/gemini";

test("analysis prompt supports explicit output languages without translating evidence", () => {
  const hindi = buildSystemPrompt("hi");
  assert.match(hindi, /in Hindi/);
  assert.match(hindi, /Evidence quotes must remain verbatim in the original language/);
  assert.match(buildSystemPrompt("mr"), /in Marathi/);
  assert.match(buildSystemPrompt("en"), /in English/);
  assert.match(buildSystemPrompt("auto"), /same language as the request/);
});

test("a timed-out Gemini request fails promptly with an actionable error", async () => {
  const originalFetch = globalThis.fetch;
  const originalSetTimeout = globalThis.setTimeout;
  globalThis.setTimeout = ((callback) => {
    (callback as () => void)();
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout;
  globalThis.fetch = (async (_input, init) => {
    assert.equal((init?.signal as AbortSignal | undefined)?.aborted, true);
    throw new Error("Request aborted");
  }) as typeof fetch;

  try {
    await assert.rejects(
      analyzeWithGemini("A project request long enough to analyse.", "test-key"),
      /Gemini API request timed out after 20 seconds/,
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.setTimeout = originalSetTimeout;
  }
});
