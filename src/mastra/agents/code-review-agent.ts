import { Agent } from "@mastra/core/agent";
import { Memory } from "@mastra/memory";
import { fastReviewModel, reviewModel } from "../lib/openrouter";
import {
  getFileContent,
  getPullRequest,
  getPullRequestDiff,
  getPullRequestFiles,
  parseGitHubPRUrl,
} from "../tools/github";
import { REVIEW_AGENT_INSTRUCTIONS } from "../lib/prompts";

export const codeReviewAgent = new Agent({
  id: "code-review-agent",
  name: "GitHub PR Code Reviewer",
  model: reviewModel,
  instructions: `${REVIEW_AGENT_INSTRUCTIONS}

When a user gives a GitHub PR URL, parse it, fetch PR metadata and files, paginate through all changed files, and fetch head-file content only when deeper context is needed. For large PRs, review files page by page instead of attempting to put the entire repository in one prompt. Return a concise Markdown review with summary, verdict, critical issues, security concerns, performance notes, suggestions, and positive notes. For precise machine-readable output, tell the user to run the registered pr-review-workflow or the CLI harness.

Available commands in the CLI are review, improve, describe, ask, ask_line, add_docs, generate_labels, similar_issue, update_changelog, help, help_docs, and config.`,
  tools: {
    parseGitHubPRUrl,
    getPullRequest,
    getPullRequestDiff,
    getPullRequestFiles,
    getFileContent,
  },
  memory: new Memory({
    options: {
      observationalMemory: { model: fastReviewModel },
    },
  }),
});
