import test from "node:test";
import assert from "node:assert/strict";
import { buildSystemPrompt } from "../lib/gemini";

test("analysis prompt supports explicit output languages without translating evidence", () => {
  const hindi = buildSystemPrompt("hi");
  assert.match(hindi, /in Hindi/);
  assert.match(hindi, /Evidence quotes must remain verbatim in the original language/);
  assert.match(buildSystemPrompt("mr"), /in Marathi/);
  assert.match(buildSystemPrompt("en"), /in English/);
  assert.match(buildSystemPrompt("auto"), /same language as the request/);
});
