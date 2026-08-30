import { Agent } from "@mastra/core/agent";
import { fastReviewModel, reviewModel } from "../lib/openrouter";
import {
  getFileContent,
  getPullRequest,
  getPullRequestFiles,
  parseGitHubPRUrl,
} from "../tools/github";
import { REVIEW_AGENT_INSTRUCTIONS } from "../lib/prompts";

const commandTools = {
  parseGitHubPRUrl,
  getPullRequest,
  getPullRequestFiles,
  getFileContent,
};

export const improveAgent = new Agent({
  id: "improve-agent",
  name: "PR Improvement Assistant",
  model: reviewModel,
  instructions: `${REVIEW_AGENT_INSTRUCTIONS}

For /improve, provide actionable code suggestions only for new lines. Include the targeted file and line range, existing code, improved code, category, short explanation, and a 0–10 utility score. Do not produce style-only nits or suggestions already implemented.`,
  tools: commandTools,
});

export const describeAgent = new Agent({
  id: "describe-agent",
  name: "PR Description Assistant",
  model: fastReviewModel,
  instructions:
    "Generate a precise PR title, type, summary, file walkthrough, labels, and Mermaid diagram only from the supplied PR context and diff.",
  tools: commandTools,
});

export const askAgent = new Agent({
  id: "ask-agent",
  name: "PR Question Answerer",
  model: fastReviewModel,
  instructions:
    "Answer questions about a PR from the supplied diff and repository context. Cite files and lines, and state uncertainty instead of guessing.",
  tools: commandTools,
});

export const labelsAgent = new Agent({
  id: "labels-agent",
  name: "PR Label Assistant",
  model: fastReviewModel,
  instructions:
    "Select semantic labels supported by the PR diff. Do not invent labels for uncertain claims.",
  tools: commandTools,
});

export const changelogAgent = new Agent({
  id: "changelog-agent",
  name: "PR Changelog Updater",
  model: fastReviewModel,
  instructions:
    "Write a short changelog entry from the PR diff and existing changelog style.",
  tools: commandTools,
});

export const docsAgent = new Agent({
  id: "docs-agent",
  name: "PR Documentation Assistant",
  model: reviewModel,
  instructions:
    "Suggest standard inline documentation only for fully visible undocumented components in added code.",
  tools: commandTools,
});

export const helpAgent = new Agent({
  id: "help-agent",
  name: "PR-Agent Help Assistant",
  model: fastReviewModel,
  instructions:
    "Answer questions about the local PR review agent from supplied documentation.",
  tools: commandTools,
});

export const similarIssueAgent = new Agent({
  id: "similar-issue-agent",
  name: "Similar Issue Assistant",
  model: fastReviewModel,
  instructions:
    "Rank genuinely related repository issues and explain the concrete overlap.",
  tools: commandTools,
});
