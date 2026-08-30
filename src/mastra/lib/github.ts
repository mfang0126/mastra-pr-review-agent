import { config } from "./config";
import type { FileChange, Issue, PR } from "./schemas";

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown, label: string): JsonRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`GitHub returned an invalid ${label}.`);
  }
  return value as JsonRecord;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string")
    throw new Error(`GitHub response is missing ${label}.`);
  return value;
}

function asNumber(value: unknown, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`GitHub response is missing ${label}.`);
  }
  return value;
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export async function githubFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Accept", headers.get("Accept") ?? "application/vnd.github+json");
  headers.set("User-Agent", "mastra-pr-review-agent");
  headers.set("X-GitHub-Api-Version", "2022-11-28");
  if (config.githubToken)
    headers.set("Authorization", `Bearer ${config.githubToken}`);

  const response = await fetch(`${config.prAgent.github.baseURL}${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(
      `GitHub API error ${response.status}: ${body.slice(0, 500)}`,
    );
  }
  return response;
}

export function parseGitHubPRUrl(url: string): {
  owner: string;
  repo: string;
  pullNumber: number;
} {
  const parsed = new URL(url);
  if (parsed.hostname !== "github.com")
    throw new Error("Only github.com PR URLs are supported.");
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length !== 4 || parts[2] !== "pull" || !/^\d+$/.test(parts[3])) {
    throw new Error(`Invalid GitHub PR URL: ${url}`);
  }
  return { owner: parts[0], repo: parts[1], pullNumber: Number(parts[3]) };
}

export function parseGitHubIssueUrl(url: string): {
  owner: string;
  repo: string;
  issueNumber: number;
} {
  const parsed = new URL(url);
  if (parsed.hostname !== "github.com")
    throw new Error("Only github.com issue URLs are supported.");
  const parts = parsed.pathname.split("/").filter(Boolean);
  if (parts.length !== 4 || parts[2] !== "issues" || !/^\d+$/.test(parts[3])) {
    throw new Error(`Invalid GitHub issue URL: ${url}`);
  }
  return { owner: parts[0], repo: parts[1], issueNumber: Number(parts[3]) };
}

export function mapPRResponse(value: unknown): PR {
  const data = asRecord(value, "pull request");
  const base = asRecord(data.base, "base branch");
  const head = asRecord(data.head, "head branch");
  const user = asRecord(data.user, "author");
  const labels = Array.isArray(data.labels)
    ? data.labels.map((label) =>
        asString(asRecord(label, "label").name, "label name"),
      )
    : [];

  return {
    title: asString(data.title, "title"),
    body: optionalString(data.body),
    state: asString(data.state, "state"),
    author: asString(user.login, "author login"),
    baseBranch: asString(base.ref, "base branch name"),
    headBranch: asString(head.ref, "head branch name"),
    headSha: asString(head.sha, "head commit SHA"),
    labels,
    createdAt: asString(data.created_at, "created_at"),
    updatedAt: asString(data.updated_at, "updated_at"),
    additions: asNumber(data.additions, "additions"),
    deletions: asNumber(data.deletions, "deletions"),
    changedFiles: asNumber(data.changed_files, "changed_files"),
    htmlUrl: asString(data.html_url, "html_url"),
  };
}

export function mapFilesResponse(value: unknown): FileChange[] {
  if (!Array.isArray(value))
    throw new Error("GitHub returned an invalid file list.");
  return value.map((raw) => {
    const file = asRecord(raw, "changed file");
    const patch = typeof file.patch === "string" ? file.patch : undefined;
    return {
      filename: asString(file.filename, "file name"),
      ...(typeof file.previous_filename === "string"
        ? { previousFilename: file.previous_filename }
        : {}),
      status: asString(file.status, "file status"),
      additions: asNumber(file.additions, "file additions"),
      deletions: asNumber(file.deletions, "file deletions"),
      changes: asNumber(file.changes, "file changes"),
      ...(patch === undefined ? {} : { patch }),
    };
  });
}

export function mapIssueResponse(value: unknown): Issue {
  const data = asRecord(value, "issue");
  const labels = Array.isArray(data.labels)
    ? data.labels
        .map((label) => {
          if (!label || typeof label !== "object") return null;
          const name = (label as JsonRecord).name;
          return typeof name === "string" ? name : null;
        })
        .filter((label): label is string => Boolean(label))
    : [];
  return {
    number: asNumber(data.number, "issue number"),
    title: asString(data.title, "issue title"),
    body: optionalString(data.body),
    state: asString(data.state, "issue state"),
    labels,
    htmlUrl: asString(data.html_url, "issue URL"),
  };
}

export async function fetchIssue(
  owner: string,
  repo: string,
  issueNumber: number,
): Promise<Issue> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}`,
  );
  return mapIssueResponse(await response.json());
}

export async function fetchRepositoryIssues(
  owner: string,
  repo: string,
  limit = 50,
): Promise<Issue[]> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=all&per_page=${Math.min(100, Math.max(1, limit))}`,
  );
  const data = await response.json();
  if (!Array.isArray(data)) return [];
  return data
    .filter((item) => {
      if (!item || typeof item !== "object") return false;
      return !(item as JsonRecord).pull_request;
    })
    .map((item) => {
      try {
        return mapIssueResponse(item);
      } catch {
        return null;
      }
    })
    .filter((item): item is Issue => item !== null);
}

export async function fetchPullRequest(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<PR> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}`,
  );
  return mapPRResponse(await response.json());
}

export async function fetchPullRequestDiff(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<string> {
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}`,
    {
      headers: { Accept: "application/vnd.github.diff" },
    },
  );
  return response.text();
}

export async function fetchAllPRFiles(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<FileChange[]> {
  const allFiles: FileChange[] = [];
  for (let page = 1; page <= 100; page += 1) {
    const response = await githubFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}/files?per_page=100&page=${page}`,
    );
    const files = mapFilesResponse(await response.json());
    if (files.length === 0) break;
    allFiles.push(...files);
    if (files.length < 100) break;
  }
  return allFiles;
}

export async function fetchFileContent(
  owner: string,
  repo: string,
  path: string,
  ref: string,
): Promise<string | null> {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  try {
    const response = await githubFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    );
    const data = asRecord(await response.json(), "file content");
    if (data.type !== "file" || typeof data.content !== "string") return null;
    return Buffer.from(data.content, "base64").toString("utf8");
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith("GitHub API error 404") ||
        error.message.startsWith("GitHub API error 403"))
    )
      return null;
    throw error;
  }
}

export async function fetchFileMetadata(
  owner: string,
  repo: string,
  path: string,
  ref: string,
): Promise<{ content: string; sha: string } | null> {
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  try {
    const response = await githubFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    );
    const data = asRecord(await response.json(), "file content");
    if (data.type !== "file" || typeof data.content !== "string") return null;
    return {
      content: Buffer.from(data.content, "base64").toString("utf8"),
      sha: asString(data.sha, "file sha"),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.startsWith("GitHub API error 404") ||
        error.message.startsWith("GitHub API error 403"))
    )
      return null;
    throw error;
  }
}

export async function fetchRepositoryLanguages(
  owner: string,
  repo: string,
): Promise<Record<string, number>> {
  try {
    const response = await githubFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/languages`,
    );
    const data = asRecord(await response.json(), "repository languages");
    return Object.fromEntries(
      Object.entries(data).filter(
        (entry): entry is [string, number] =>
          typeof entry[1] === "number" && Number.isFinite(entry[1]),
      ),
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("GitHub API error 403")
    )
      return {};
    throw error;
  }
}

export async function fetchPullRequestCommits(
  owner: string,
  repo: string,
  pullNumber: number,
): Promise<string> {
  let response: Response;
  try {
    response = await githubFetch(
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}/commits?per_page=100`,
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("GitHub API error 403")
    )
      return "";
    throw error;
  }
  const data = await response.json();
  if (!Array.isArray(data)) return "";
  return data
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const record = item as JsonRecord;
      const commit = record.commit;
      if (!commit || typeof commit !== "object") return null;
      const message = (commit as JsonRecord).message;
      return typeof message === "string" ? message.split("\n")[0] : null;
    })
    .filter((message): message is string => Boolean(message))
    .join("\n");
}

export async function fetchRepositoryContext(
  owner: string,
  repo: string,
  ref: string,
): Promise<string> {
  const candidates = config.repoContextFiles;
  const chunks: string[] = [];
  for (const path of candidates) {
    const content = await fetchFileContent(owner, repo, path, ref);
    if (content) chunks.push(`### ${path}\n${content}`);
  }
  return chunks
    .join("\n\n")
    .split(/\r?\n/)
    .slice(0, config.repoContextMaxLines)
    .join("\n");
}

export async function addIssueComment(
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
): Promise<string> {
  if (!config.githubToken)
    throw new Error("GITHUB_TOKEN is required to publish a GitHub comment.");
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${pullNumber}/comments`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    },
  );
  const data = asRecord(await response.json(), "comment");
  return asString(data.html_url, "comment URL");
}

export interface InlineReviewComment {
  path: string;
  line: number;
  body: string;
  side?: "RIGHT" | "LEFT";
  startLine?: number;
}

export async function createPullRequestReview(
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
  event: "APPROVE" | "REQUEST_CHANGES" | "COMMENT" = "COMMENT",
  comments: InlineReviewComment[] = [],
): Promise<string> {
  if (!config.githubToken)
    throw new Error("GITHUB_TOKEN is required to publish a GitHub review.");
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}/reviews`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        body,
        event,
        comments: comments.map((comment) => ({
          path: comment.path,
          line: comment.line,
          side: comment.side ?? "RIGHT",
          body: comment.body,
          ...(comment.startLine
            ? {
                start_line: comment.startLine,
                start_side: comment.side ?? "RIGHT",
              }
            : {}),
        })),
      }),
    },
  );
  const data = asRecord(await response.json(), "pull request review");
  return asString(data.html_url, "review URL");
}

export async function replacePullRequestLabels(
  owner: string,
  repo: string,
  pullNumber: number,
  labels: string[],
): Promise<string[]> {
  if (!config.githubToken)
    throw new Error("GITHUB_TOKEN is required to publish GitHub labels.");
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${pullNumber}/labels`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ labels }),
    },
  );
  const data = await response.json();
  if (!Array.isArray(data)) return labels;
  return data
    .map((item) =>
      item &&
      typeof item === "object" &&
      typeof (item as JsonRecord).name === "string"
        ? (item as JsonRecord).name
        : null,
    )
    .filter((label): label is string => Boolean(label));
}

export async function updatePullRequestDescription(
  owner: string,
  repo: string,
  pullNumber: number,
  body: string,
  title?: string,
): Promise<string> {
  if (!config.githubToken)
    throw new Error("GITHUB_TOKEN is required to update a pull request.");
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls/${pullNumber}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, ...(title ? { title } : {}) }),
    },
  );
  const data = asRecord(await response.json(), "updated pull request");
  return asString(data.html_url, "pull request URL");
}

export async function createOrUpdatePullRequestFile(
  owner: string,
  repo: string,
  path: string,
  branch: string,
  contents: string,
  message: string,
): Promise<string> {
  if (!config.githubToken)
    throw new Error("GITHUB_TOKEN is required to push repository changes.");
  const existing = await fetchFileMetadata(owner, repo, path, branch);
  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  const response = await githubFetch(
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        branch,
        content: Buffer.from(contents, "utf8").toString("base64"),
        ...(existing ? { sha: existing.sha } : {}),
      }),
    },
  );
  const data = asRecord(await response.json(), "repository file update");
  const commit = asRecord(data.commit, "repository commit");
  return asString(commit.html_url, "commit URL");
}
