import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { config } from "./config";

export const openrouter = createOpenRouter({
  apiKey: config.openRouterApiKey,
  appName: "mastra-pr-review-agent",
  appUrl: "http://localhost:4111",
});

export const reviewModel = openrouter(config.model);
export const fastReviewModel = openrouter(config.fastModel);
