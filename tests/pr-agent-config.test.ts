import assert from "node:assert/strict";
import test from "node:test";
import { parsePrAgentConfig } from "../src/mastra/lib/pr-agent-config";

test("maps the PR-Agent TOML sections into typed runtime config", () => {
  const config = parsePrAgentConfig(`
[config]
model = "openai/gpt-5"
patch_extra_lines_before = 8
large_patch_policy = "skip"
repo_context_files = ["AGENTS.md", "CLAUDE.md"]

[pr_reviewer]
num_max_findings = 5
require_todo_scan = true

[pr_code_suggestions]
new_score_mechanism_th_high = 8
`);
  assert.equal(config.config.model, "openai/gpt-5");
  assert.equal(config.config.patchExtraLinesBefore, 8);
  assert.equal(config.config.largePatchPolicy, "skip");
  assert.deepEqual(config.config.repoContextFiles, ["AGENTS.md", "CLAUDE.md"]);
  assert.equal(config.prReviewer.numMaxFindings, 5);
  assert.equal(config.prReviewer.requireTodoScan, true);
  assert.equal(config.prCodeSuggestions.highScoreThreshold, 8);
});
