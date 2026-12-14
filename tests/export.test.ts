import test from "node:test";
import assert from "node:assert/strict";
import { POST } from "../app/api/export/docx/route";

test("DOCX export returns a Word document for a non-empty brief", async () => {
  const response = await POST(new Request("http://localhost/api/export/docx", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ briefText: "# Project Brief\n\n## Confirmed\n- Build a website" }),
  }));
  const bytes = new Uint8Array(await response.arrayBuffer());

  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.match(response.headers.get("content-disposition") ?? "", /briefready-brief\.docx/);
  assert.deepEqual([...bytes.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
});

test("DOCX export rejects empty and malformed requests", async () => {
  const empty = await POST(new Request("http://localhost/api/export/docx", {
    method: "POST",
    body: JSON.stringify({ briefText: "  " }),
  }));
  const malformed = await POST(new Request("http://localhost/api/export/docx", {
    method: "POST",
    body: "{",
  }));

  assert.equal(empty.status, 400);
  assert.equal(malformed.status, 400);
});
