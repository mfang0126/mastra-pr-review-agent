import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "smol-toml";

type TomlRecord = Record<string, unknown>;

function isRecord(value: unknown): value is TomlRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function section(root: TomlRecord, name: string): TomlRecord {
  const value = root[name];
  return isRecord(value) ? value : {};
}

function stringValue(table: TomlRecord, key: string, fallback: string): string {
  return typeof table[key] === "string" ? table[key] : fallback;
}

function numberValue(table: TomlRecord, key: string, fallback: number): number {
  return typeof table[key] === "number" && Number.isFinite(table[key])
    ? table[key]
    : fallback;
}

function booleanValue(
  table: TomlRecord,
  key: string,
  fallback: boolean,
): boolean {
  return typeof table[key] === "boolean" ? table[key] : fallback;
}

function stringArrayValue(
  table: TomlRecord,
  key: string,
  fallback: string[],
): string[] {
  const value = table[key];
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? [...value]
    : fallback;
}

export interface PrAgentConfig {
  config: {
    model: string;
    fallbackModels: string[];
    publishOutput: boolean;
    responseLanguage: string;
    repoContextFiles: string[];
    repoContextMaxLines: number;
    patchExtensionSkipTypes: string[];
    allowDynamicContext: boolean;
    maxExtraLinesBeforeDynamicContext: number;
    patchExtraLinesBefore: number;
    patchExtraLinesAfter: number;
    maxModelTokens: number;
    modelTokenCountEstimateFactor: number;
    largePatchPolicy: "clip" | "skip";
    duplicatePromptExamples: boolean;
    temperature: number;
  };
  prReviewer: {
    requireScoreReview: boolean;
    requireTestsReview: boolean;
    requireEstimateEffortToReview: boolean;
    requireCanBeSplitReview: boolean;
    requireSecurityReview: boolean;
    requireEstimateContributionTimeCost: boolean;
    requireTodoScan: boolean;
    requireTicketAnalysisReview: boolean;
    publishOutputNoSuggestions: boolean;
    persistentComment: boolean;
    numMaxFindings: number;
    enableReviewLabelsSecurity: boolean;
    enableReviewLabelsEffort: boolean;
    extraInstructions: string;
  };
  prDescription: {
    publishLabels: boolean;
    enablePRDiagram: boolean;
    maxAICalls: number;
    enableSemanticFilesTypes: boolean;
  };
  prCodeSuggestions: {
    focusOnlyOnProblems: boolean;
    suggestionsScoreThreshold: number;
    newScoreMechanism: boolean;
    highScoreThreshold: number;
    mediumScoreThreshold: number;
    maxNumberOfCalls: number;
    numCodeSuggestionsPerChunk: number;
    largePatchPolicy: "clip" | "skip";
  };
  github: {
    baseURL: string;
    persistentInlineComments: boolean;
    tryFixInvalidInlineComments: boolean;
  };
}

export const defaultPrAgentConfig: PrAgentConfig = {
  config: {
    model: "anthropic/claude-sonnet-4.5",
    fallbackModels: ["anthropic/claude-haiku-4.5"],
    publishOutput: true,
    responseLanguage: "en-US",
    repoContextFiles: ["AGENTS.md", "CLAUDE.md", "CONTRIBUTING.md"],
    repoContextMaxLines: 500,
    patchExtensionSkipTypes: [".md", ".txt"],
    allowDynamicContext: true,
    maxExtraLinesBeforeDynamicContext: 10,
    patchExtraLinesBefore: 5,
    patchExtraLinesAfter: 1,
    maxModelTokens: 32_000,
    modelTokenCountEstimateFactor: 0.3,
    largePatchPolicy: "clip",
    duplicatePromptExamples: false,
    temperature: 0.2,
  },
  prReviewer: {
    requireScoreReview: false,
    requireTestsReview: true,
    requireEstimateEffortToReview: true,
    requireCanBeSplitReview: false,
    requireSecurityReview: true,
    requireEstimateContributionTimeCost: false,
    requireTodoScan: false,
    requireTicketAnalysisReview: true,
    publishOutputNoSuggestions: true,
    persistentComment: true,
    numMaxFindings: 3,
    enableReviewLabelsSecurity: true,
    enableReviewLabelsEffort: true,
    extraInstructions: "",
  },
  prDescription: {
    publishLabels: false,
    enablePRDiagram: true,
    maxAICalls: 4,
    enableSemanticFilesTypes: true,
  },
  prCodeSuggestions: {
    focusOnlyOnProblems: true,
    suggestionsScoreThreshold: 0,
    newScoreMechanism: true,
    highScoreThreshold: 9,
    mediumScoreThreshold: 7,
    maxNumberOfCalls: 3,
    numCodeSuggestionsPerChunk: 3,
    largePatchPolicy: "clip",
  },
  github: {
    baseURL: "https://api.github.com",
    persistentInlineComments: false,
    tryFixInvalidInlineComments: true,
  },
};

function readConfig(root: TomlRecord): PrAgentConfig {
  const config = section(root, "config");
  const reviewer = section(root, "pr_reviewer");
  const description = section(root, "pr_description");
  const suggestions = section(root, "pr_code_suggestions");
  const github = section(root, "github");
  const defaults = defaultPrAgentConfig;

  const largePatchPolicy = stringValue(
    config,
    "large_patch_policy",
    defaults.config.largePatchPolicy,
  );
  const suggestionPatchPolicy = stringValue(
    suggestions,
    "large_patch_policy",
    defaults.prCodeSuggestions.largePatchPolicy,
  );

  return {
    config: {
      model: stringValue(config, "model", defaults.config.model),
      fallbackModels: stringArrayValue(
        config,
        "fallback_models",
        defaults.config.fallbackModels,
      ),
      publishOutput: booleanValue(
        config,
        "publish_output",
        defaults.config.publishOutput,
      ),
      responseLanguage: stringValue(
        config,
        "response_language",
        defaults.config.responseLanguage,
      ),
      repoContextFiles: stringArrayValue(
        config,
        "repo_context_files",
        defaults.config.repoContextFiles,
      ),
      repoContextMaxLines: numberValue(
        config,
        "repo_context_max_lines",
        defaults.config.repoContextMaxLines,
      ),
      patchExtensionSkipTypes: stringArrayValue(
        config,
        "patch_extension_skip_types",
        defaults.config.patchExtensionSkipTypes,
      ),
      allowDynamicContext: booleanValue(
        config,
        "allow_dynamic_context",
        defaults.config.allowDynamicContext,
      ),
      maxExtraLinesBeforeDynamicContext: numberValue(
        config,
        "max_extra_lines_before_dynamic_context",
        defaults.config.maxExtraLinesBeforeDynamicContext,
      ),
      patchExtraLinesBefore: numberValue(
        config,
        "patch_extra_lines_before",
        defaults.config.patchExtraLinesBefore,
      ),
      patchExtraLinesAfter: numberValue(
        config,
        "patch_extra_lines_after",
        defaults.config.patchExtraLinesAfter,
      ),
      maxModelTokens: numberValue(
        config,
        "max_model_tokens",
        defaults.config.maxModelTokens,
      ),
      modelTokenCountEstimateFactor: numberValue(
        config,
        "model_token_count_estimate_factor",
        defaults.config.modelTokenCountEstimateFactor,
      ),
      largePatchPolicy: largePatchPolicy === "skip" ? "skip" : "clip",
      duplicatePromptExamples: booleanValue(
        config,
        "duplicate_prompt_examples",
        defaults.config.duplicatePromptExamples,
      ),
      temperature: numberValue(
        config,
        "temperature",
        defaults.config.temperature,
      ),
    },
    prReviewer: {
      requireScoreReview: booleanValue(
        reviewer,
        "require_score_review",
        defaults.prReviewer.requireScoreReview,
      ),
      requireTestsReview: booleanValue(
        reviewer,
        "require_tests_review",
        defaults.prReviewer.requireTestsReview,
      ),
      requireEstimateEffortToReview: booleanValue(
        reviewer,
        "require_estimate_effort_to_review",
        defaults.prReviewer.requireEstimateEffortToReview,
      ),
      requireCanBeSplitReview: booleanValue(
        reviewer,
        "require_can_be_split_review",
        defaults.prReviewer.requireCanBeSplitReview,
      ),
      requireSecurityReview: booleanValue(
        reviewer,
        "require_security_review",
        defaults.prReviewer.requireSecurityReview,
      ),
      requireEstimateContributionTimeCost: booleanValue(
        reviewer,
        "require_estimate_contribution_time_cost",
        defaults.prReviewer.requireEstimateContributionTimeCost,
      ),
      requireTodoScan: booleanValue(
        reviewer,
        "require_todo_scan",
        defaults.prReviewer.requireTodoScan,
      ),
      requireTicketAnalysisReview: booleanValue(
        reviewer,
        "require_ticket_analysis_review",
        defaults.prReviewer.requireTicketAnalysisReview,
      ),
      publishOutputNoSuggestions: booleanValue(
        reviewer,
        "publish_output_no_suggestions",
        defaults.prReviewer.publishOutputNoSuggestions,
      ),
      persistentComment: booleanValue(
        reviewer,
        "persistent_comment",
        defaults.prReviewer.persistentComment,
      ),
      numMaxFindings: numberValue(
        reviewer,
        "num_max_findings",
        defaults.prReviewer.numMaxFindings,
      ),
      enableReviewLabelsSecurity: booleanValue(
        reviewer,
        "enable_review_labels_security",
        defaults.prReviewer.enableReviewLabelsSecurity,
      ),
      enableReviewLabelsEffort: booleanValue(
        reviewer,
        "enable_review_labels_effort",
        defaults.prReviewer.enableReviewLabelsEffort,
      ),
      extraInstructions: stringValue(
        reviewer,
        "extra_instructions",
        defaults.prReviewer.extraInstructions,
      ),
    },
    prDescription: {
      publishLabels: booleanValue(
        description,
        "publish_labels",
        defaults.prDescription.publishLabels,
      ),
      enablePRDiagram: booleanValue(
        description,
        "enable_pr_diagram",
        defaults.prDescription.enablePRDiagram,
      ),
      maxAICalls: numberValue(
        description,
        "max_ai_calls",
        defaults.prDescription.maxAICalls,
      ),
      enableSemanticFilesTypes: booleanValue(
        description,
        "enable_semantic_files_types",
        defaults.prDescription.enableSemanticFilesTypes,
      ),
    },
    prCodeSuggestions: {
      focusOnlyOnProblems: booleanValue(
        suggestions,
        "focus_only_on_problems",
        defaults.prCodeSuggestions.focusOnlyOnProblems,
      ),
      suggestionsScoreThreshold: numberValue(
        suggestions,
        "suggestions_score_threshold",
        defaults.prCodeSuggestions.suggestionsScoreThreshold,
      ),
      newScoreMechanism: booleanValue(
        suggestions,
        "new_score_mechanism",
        defaults.prCodeSuggestions.newScoreMechanism,
      ),
      highScoreThreshold: numberValue(
        suggestions,
        "new_score_mechanism_th_high",
        defaults.prCodeSuggestions.highScoreThreshold,
      ),
      mediumScoreThreshold: numberValue(
        suggestions,
        "new_score_mechanism_th_medium",
        defaults.prCodeSuggestions.mediumScoreThreshold,
      ),
      maxNumberOfCalls: numberValue(
        suggestions,
        "max_number_of_calls",
        defaults.prCodeSuggestions.maxNumberOfCalls,
      ),
      numCodeSuggestionsPerChunk: numberValue(
        suggestions,
        "num_code_suggestions_per_chunk",
        defaults.prCodeSuggestions.numCodeSuggestionsPerChunk,
      ),
      largePatchPolicy: suggestionPatchPolicy === "skip" ? "skip" : "clip",
    },
    github: {
      baseURL: stringValue(github, "base_url", defaults.github.baseURL),
      persistentInlineComments: booleanValue(
        config,
        "persistent_inline_comments",
        defaults.github.persistentInlineComments,
      ),
      tryFixInvalidInlineComments: booleanValue(
        github,
        "try_fix_invalid_inline_comments",
        defaults.github.tryFixInvalidInlineComments,
      ),
    },
  };
}

export function parsePrAgentConfig(contents: string): PrAgentConfig {
  return readConfig(parse(contents) as unknown as TomlRecord);
}

export function loadLocalPrAgentConfig(
  basePath = process.cwd(),
): PrAgentConfig {
  const paths = [
    join(basePath, ".pr_agent.toml"),
    join(basePath, ".pr-agent.toml"),
  ];
  const path = paths.find((candidate) => existsSync(candidate));
  if (!path) return defaultPrAgentConfig;
  try {
    return parsePrAgentConfig(readFileSync(path, "utf8"));
  } catch {
    return defaultPrAgentConfig;
  }
}

export function clampPatchContext(value: number): number {
  return Math.min(10, Math.max(0, Math.trunc(value)));
}
