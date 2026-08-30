import assert from "node:assert/strict";
import test from "node:test";
import {
  parseGitHubIssueUrl,
  parseGitHubPRUrl,
} from "../src/mastra/lib/github";

test("parses a GitHub PR URL", () => {
  assert.deepEqual(
    parseGitHubPRUrl("https://github.com/acme/service/pull/42"),
    {
      owner: "acme",
      repo: "service",
      pullNumber: 42,
    },
  );
});

test("rejects non-GitHub or non-PR URLs", () => {
  assert.throws(() =>
    parseGitHubPRUrl("https://gitlab.com/acme/service/-/merge_requests/42"),
  );
  assert.throws(() =>
    parseGitHubPRUrl("https://github.com/acme/service/issues/42"),
  );
});

test("parses a GitHub issue URL", () => {
  assert.deepEqual(
    parseGitHubIssueUrl("https://github.com/acme/service/issues/17"),
    { owner: "acme", repo: "service", issueNumber: 17 },
  );
});
