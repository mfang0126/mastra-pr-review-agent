import assert from "node:assert/strict";
import test from "node:test";
import {
  addLineNumbersToPatch,
  collectTodos,
  compressFiles,
  extendPatchWithContext,
  removeDeletionOnlyHunks,
  toStructuredHunks,
} from "../src/mastra/lib/diff";

test("adds new-file line numbers to unified diff hunks", () => {
  const patch =
    "@@ -1,3 +10,4 @@\n line one\n+line two\n-line old\n line three";
  const numbered = addLineNumbersToPatch(patch);
  assert.match(numbered, /10  line one/);
  assert.match(numbered, /11 \+line two/);
  assert.match(numbered, /     -line old/);
  assert.match(numbered, /12  line three/);
});

test("removes deletion-only hunks while preserving added hunks", () => {
  const patch = "@@ -1,2 +1,1 @@\n-old\n keep\n@@ -10,1 +9,2 @@\n+new\n keep";
  const result = removeDeletionOnlyHunks(patch);
  assert.equal(result.removed, true);
  assert.doesNotMatch(result.patch, /-old/);
  assert.match(result.patch, /\+new/);
});

test("compresses changes into bounded batches and skips generated files", () => {
  const result = compressFiles(
    [
      {
        filename: "src/a.ts",
        status: "modified",
        additions: 2,
        deletions: 1,
        changes: 3,
        patch: "@@ -1 +1,2 @@\n+const a = 1\n+const b = 2",
      },
      {
        filename: "src/b.ts",
        status: "modified",
        additions: 2,
        deletions: 1,
        changes: 3,
        patch: "@@ -1 +1,2 @@\n+const c = 1\n+const d = 2",
      },
      {
        filename: "dist/bundle.js",
        status: "modified",
        additions: 10,
        deletions: 1,
        changes: 11,
        patch: "@@ -1 +1 @@\n+bundle",
      },
    ],
    { maxTokens: 2000, maxFilesPerBatch: 1, includeFullContent: false },
  );
  assert.deepEqual(result.skippedFiles, ["dist/bundle.js"]);
  assert.equal(result.batches.length, 2);
  assert.deepEqual(result.unreviewedFiles, []);
  assert.equal(result.batches[0]?.files.length, 1);
});

test("collects TODO markers with file and line references", () => {
  const todos = collectTodos([
    {
      filename: "src/a.ts",
      status: "modified",
      additions: 1,
      deletions: 0,
      changes: 1,
      content: "const x = 1;\n// TODO: add validation",
    },
  ]);
  assert.deepEqual(todos, [
    { relevantFile: "src/a.ts", lineNumber: 2, content: "add validation" },
  ]);
});

test("renders PR-Agent structured hunks with new-file line numbers", () => {
  const structured = toStructuredHunks(
    "@@ -2,2 +2,3 @@\n keep\n-old\n+new\n+added",
    "src/a.ts",
  );
  assert.match(structured, /## File: 'src\/a\.ts'/);
  assert.match(structured, /__new hunk__/);
  assert.match(structured, /3 \+new/);
  assert.match(structured, /__old hunk__/);
  assert.match(structured, /-old/);
});

test("extends a hunk only with matching old/new context", () => {
  const patch = "@@ -3,1 +3,1 @@\n-old\n+new";
  const extended = extendPatchWithContext(
    patch,
    "one\ntwo\nold\nfour",
    "one\ntwo\nnew\nfour",
    1,
    1,
    "src/a.ts",
  );
  assert.match(extended, /@@ -2,3 \+2,3 @@/);
  assert.match(extended, / two/);
  assert.match(extended, / four/);
});
