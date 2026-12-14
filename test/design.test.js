import test from "node:test";
import assert from "node:assert/strict";
import { parseDesign } from "../src/design.js";

test("imports versioned cosmetic data from Markdown", () => {
  const result = parseDesign("# Design\n\n```json\n{\"schemaVersion\":1,\"shell\":\"orb\",\"tentacle\":\"forked\"}\n```");
  assert.deepEqual(result, { shell: "orb", tentacle: "forked" });
});

test("rejects malformed or unsupported design data without returning partial selections", () => {
  assert.throws(() => parseDesign("# no JSON block"), /No fenced JSON block/);
  assert.throws(() => parseDesign("```json\n{broken}\n```"), /malformed/);
  assert.throws(() => parseDesign('```json\n{"schemaVersion":2,"shell":"orb","tentacle":"long"}\n```'), /Unsupported/);
  assert.throws(() => parseDesign('```json\n{"schemaVersion":1,"shell":"other","tentacle":"long"}\n```'), /Unsupported/);
});
