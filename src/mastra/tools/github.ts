import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import {
  fetchAllPRFiles,
  fetchFileContent,
  fetchPullRequest,
  fetchPullRequestDiff,
  parseGitHubPRUrl as parseUrl,
} from "../lib/github";
import { fileSchema, prIdentifierSchema, prSchema } from "../lib/schemas";
import { SKIP_PATTERNS } from "../lib/diff";

export const parseGitHubPRUrl = createTool({
  id: "parse-github-pr-url",
  description:
    "Parse a GitHub Pull Request URL into owner, repository, and pull number.",
  inputSchema: z.object({ url: z.string().url() }),
  outputSchema: prIdentifierSchema,
  execute: async ({ url }) => parseUrl(url),
});

export const getPullRequest = createTool({
  id: "get-pull-request",
  description: "Fetch GitHub PR metadata and diff statistics.",
  inputSchema: prIdentifierSchema,
  outputSchema: prSchema,
  execute: async ({ owner, repo, pullNumber }) =>
    fetchPullRequest(owner, repo, pullNumber),
});

export const getPullRequestDiff = createTool({
  id: "get-pull-request-diff",
  description: "Fetch the raw unified diff for a GitHub PR.",
  inputSchema: prIdentifierSchema,
  outputSchema: z.object({ diff: z.string() }),
  execute: async ({ owner, repo, pullNumber }) => ({
    diff: await fetchPullRequestDiff(owner, repo, pullNumber),
  }),
});

export const getPullRequestFiles = createTool({
  id: "get-pull-request-files",
  description:
    "Fetch a paginated page of reviewable PR files and per-file patches.",
  inputSchema: prIdentifierSchema.extend({
    page: z.number().int().positive().default(1),
  }),
  outputSchema: z.object({
    files: z.array(fileSchema),
    totalFiles: z.number().int(),
    reviewableCount: z.number().int(),
    hasMore: z.boolean(),
    page: z.number().int(),
  }),
  execute: async ({ owner, repo, pullNumber, page }) => {
    const allFiles = await fetchAllPRFiles(owner, repo, pullNumber);
    const reviewableFiles = allFiles.filter(
      (file) => !SKIP_PATTERNS.some((pattern) => pattern.test(file.filename)),
    );
    const pageSize = 30;
    const start = (page - 1) * pageSize;
    return {
      files: reviewableFiles.slice(start, start + pageSize),
      totalFiles: allFiles.length,
      reviewableCount: reviewableFiles.length,
      hasMore: start + pageSize < reviewableFiles.length,
      page,
    };
  },
});

export const getFileContent = createTool({
  id: "get-file-content",
  description:
    "Fetch a file at a commit SHA from GitHub for deeper review context.",
  inputSchema: z.object({
    owner: z.string(),
    repo: z.string(),
    path: z.string(),
    ref: z.string(),
  }),
  outputSchema: z.object({ content: z.string().nullable() }),
  execute: async ({ owner, repo, path, ref }) => ({
    content: await fetchFileContent(owner, repo, path, ref),
  }),
});
