import { Agent } from "@mastra/core/agent";
import { fastReviewModel } from "../lib/openrouter";
import { REVIEW_AGENT_INSTRUCTIONS } from "../lib/prompts";

export const workflowReviewAgent = new Agent({
  id: "workflow-review-agent",
  name: "Workflow PR Reviewer",
  model: fastReviewModel,
  instructions: `${REVIEW_AGENT_INSTRUCTIONS}

This agent is called by a deterministic workflow. It receives a bounded batch of PR diffs and must return only the requested structured data. Do not call tools or assume unseen files. When review depth is HIGH-LEVEL, skip minor style concerns entirely.`,
});
