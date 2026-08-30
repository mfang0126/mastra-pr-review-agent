import { getEncoding } from "js-tiktoken";
import { config } from "./config";

const encoders = new Map<string, ReturnType<typeof getEncoding>>();

function encodingName(model: string): "cl100k_base" | "o200k_base" {
  const lower = model.toLowerCase();
  return lower.includes("gpt-3.5") || lower.includes("gpt-4")
    ? "cl100k_base"
    : "o200k_base";
}

export function countTokens(value: string, model = config.model): number {
  const name = encodingName(model);
  let encoder = encoders.get(name);
  if (!encoder) {
    encoder = getEncoding(name);
    encoders.set(name, encoder);
  }
  return encoder.encode(value, "all").length;
}

export function estimateTokens(value: string, model = config.model): number {
  const estimate = countTokens(value, model);
  return Math.ceil(
    estimate * (1 + config.prAgent.config.modelTokenCountEstimateFactor),
  );
}

export function modelContextLimit(model = config.model): number {
  const lower = model.toLowerCase();
  const knownLargeContext = ["claude", "gpt-4", "gpt-5", "gemini", "deepseek"];
  const defaultLimit = knownLargeContext.some((name) => lower.includes(name))
    ? 128_000
    : 32_000;
  return Math.min(config.maxModelTokens, defaultLimit);
}
