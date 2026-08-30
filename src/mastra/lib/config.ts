import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadLocalPrAgentConfig } from "./pr-agent-config";

function parseDotEnv(contents: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const separator = line.indexOf("=");
    if (separator <= 0) continue;
    const key = line.slice(0, separator).trim();
    const rawValue = line.slice(separator + 1).trim();
    const value = rawValue.replace(/^(['"])(.*)\1$/, "$2");
    values[key] = value;
  }
  return values;
}

function loadEnvFile(path: string): void {
  try {
    const values = parseDotEnv(readFileSync(path, "utf8"));
    for (const [key, value] of Object.entries(values)) {
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    // Environment files are optional; deployment environments may inject vars directly.
  }
}

loadEnvFile(join(homedir(), ".hermes", ".env"));
loadEnvFile(join(process.cwd(), ".env"));

const prAgent = loadLocalPrAgentConfig();

function numberFromEnv(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) ? value : fallback;
}

export const config = {
  model: process.env.OPENROUTER_MODEL ?? prAgent.config.model,
  fastModel:
    process.env.OPENROUTER_FAST_MODEL ?? prAgent.config.fallbackModels[0],
  fallbackModels: prAgent.config.fallbackModels,
  maxModelTokens: numberFromEnv(
    "PR_REVIEW_MAX_MODEL_TOKENS",
    Math.min(prAgent.config.maxModelTokens, 12_000),
  ),
  maxFindings: numberFromEnv(
    "PR_REVIEW_MAX_FINDINGS",
    prAgent.prReviewer.numMaxFindings,
  ),
  maxBatchTokens: numberFromEnv("PR_REVIEW_MAX_BATCH_TOKENS", 9000),
  maxBatchFiles: numberFromEnv("PR_REVIEW_MAX_BATCH_FILES", 20),
  patchExtraLinesBefore: numberFromEnv(
    "PR_REVIEW_PATCH_LINES_BEFORE",
    prAgent.config.patchExtraLinesBefore,
  ),
  patchExtraLinesAfter: numberFromEnv(
    "PR_REVIEW_PATCH_LINES_AFTER",
    prAgent.config.patchExtraLinesAfter,
  ),
  patchExtensionSkipTypes: prAgent.config.patchExtensionSkipTypes,
  allowDynamicContext: prAgent.config.allowDynamicContext,
  maxExtraLinesBeforeDynamicContext:
    prAgent.config.maxExtraLinesBeforeDynamicContext,
  largePatchPolicy: prAgent.config.largePatchPolicy,
  repoContextFiles: prAgent.config.repoContextFiles,
  repoContextMaxLines: prAgent.config.repoContextMaxLines,
  temperature: numberFromEnv(
    "PR_REVIEW_TEMPERATURE",
    prAgent.config.temperature,
  ),
  prAgent,
  openRouterApiKey: process.env.OPENROUTER_API_KEY,
  githubToken: process.env.GITHUB_TOKEN,
  extraInstructions:
    process.env.PR_REVIEW_EXTRA_INSTRUCTIONS ??
    prAgent.prReviewer.extraInstructions,
} as const;

export function assertModelCredentials(): void {
  if (!config.openRouterApiKey) {
    throw new Error(
      "OPENROUTER_API_KEY is not set. Put it in ~/.hermes/.env or .env.",
    );
  }
}
