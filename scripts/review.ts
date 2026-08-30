import {
  formatChangelogMarkdown,
  formatConfigMarkdown,
  formatDocsMarkdown,
  formatHelpMarkdown,
  formatLabelsMarkdown,
  formatSimilarIssueMarkdown,
  formatAskMarkdown,
  formatDescribeMarkdown,
  formatImproveMarkdown,
  formatReviewMarkdown,
  getLineContext,
  prepareCommandContext,
  publishReview,
  runAsk,
  runAddDocs,
  runGenerateLabels,
  runHelp,
  runUpdateChangelog,
  runDescribe,
  runImprove,
  runReviewWorkflow,
  runSimilarIssue,
  publishChangelog,
  publishDescription,
  publishInlineDocs,
  publishLabels,
  publishInlineReview,
  publishInlineSuggestions,
} from "../src/mastra/lib/commands";
import {
  parseGitHubIssueUrl,
  parseGitHubPRUrl,
} from "../src/mastra/lib/github";

function printUsage(): void {
  console.log(`Usage:
  pnpm review -- review <github-pr-url> [--publish] [--inline]
  pnpm review -- improve <github-pr-url> [--publish] [--inline]
  pnpm review -- describe <github-pr-url> [--publish]
  pnpm review -- ask <github-pr-url> <question> [--publish]
  pnpm review -- ask_line <github-pr-url> --file <path> --line <number> <question> [--publish]
  pnpm review -- generate_labels <github-pr-url> [--publish]
  pnpm review -- update_changelog <github-pr-url> [--publish] [--push]
  pnpm review -- add_docs <github-pr-url> [--publish] [--inline]
  pnpm review -- similar_issue <github-issue-url>
  pnpm review -- config
  pnpm review -- help <question>

The CLI reads OPENROUTER_API_KEY from ~/.hermes/.env or .env.
GitHub reads are public by default; publishing requires GITHUB_TOKEN.`);
}

function takeFlag(args: string[], flag: string): boolean {
  const index = args.indexOf(flag);
  if (index === -1) return false;
  args.splice(index, 1);
  return true;
}

function takeOption(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  if (index === -1) return undefined;
  const value = args[index + 1];
  args.splice(index, 2);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args[0] === "--") args.shift();
  const command = args.shift();
  if (!command || command === "--help" || command === "-h") {
    printUsage();
    return;
  }
  const publish = takeFlag(args, "--publish");
  const inline = takeFlag(args, "--inline");
  const push = takeFlag(args, "--push");

  if (command === "config") {
    console.log(formatConfigMarkdown());
    return;
  }

  if (command === "help" || command === "help_docs") {
    const question =
      args.join(" ").trim() || "How do review, improve, and describe work?";
    console.log(formatHelpMarkdown(question, await runHelp(question)));
    return;
  }

  if (command === "similar_issue") {
    const issueUrl = args.shift();
    if (!issueUrl) throw new Error("A GitHub issue URL is required.");
    const identifier = parseGitHubIssueUrl(issueUrl);
    console.log(
      formatSimilarIssueMarkdown(
        await runSimilarIssue(
          identifier.owner,
          identifier.repo,
          identifier.issueNumber,
        ),
      ),
    );
    return;
  }

  const url = args.shift();
  if (!url) throw new Error("A GitHub PR URL is required.");
  const identifier = parseGitHubPRUrl(url);

  let markdown: string;
  let reviewOutput: Awaited<ReturnType<typeof runReviewWorkflow>> | undefined;
  let inlineOnly = false;
  let context: Awaited<ReturnType<typeof prepareCommandContext>> | undefined;
  let publishAction: (() => Promise<string>) | undefined;
  if (command === "review") {
    reviewOutput = await runReviewWorkflow(
      identifier.owner,
      identifier.repo,
      identifier.pullNumber,
    );
    markdown = formatReviewMarkdown(reviewOutput);
  } else {
    context = await prepareCommandContext(
      identifier.owner,
      identifier.repo,
      identifier.pullNumber,
    );
    if (command === "improve") {
      const output = await runImprove(context);
      markdown = formatImproveMarkdown(output);
      if (publish && inline) {
        inlineOnly = true;
        publishAction = () =>
          publishInlineSuggestions(context!, markdown, output);
      }
    } else if (command === "describe") {
      const output = await runDescribe(context);
      markdown = formatDescribeMarkdown(output);
      if (publish && takeFlag(args, "--update-description")) {
        publishAction = () =>
          publishDescription(context!, output.title, output.summary);
      }
    } else if (command === "generate_labels") {
      const output = await runGenerateLabels(context);
      markdown = formatLabelsMarkdown(output);
      if (publish)
        publishAction = async () =>
          (await publishLabels(context!, output.labels)).join(", ");
    } else if (command === "update_changelog") {
      const output = await runUpdateChangelog(context);
      markdown = formatChangelogMarkdown(output);
      if (push)
        publishAction = () => publishChangelog(context!, output.updated);
    } else if (command === "add_docs") {
      const output = await runAddDocs(context);
      markdown = formatDocsMarkdown(output);
      if (publish && inline) {
        inlineOnly = true;
        publishAction = () => publishInlineDocs(context!, markdown, output);
      }
    } else if (command === "ask" || command === "ask_line") {
      const file =
        command === "ask_line" ? takeOption(args, "--file") : undefined;
      const lineValue =
        command === "ask_line" ? takeOption(args, "--line") : undefined;
      if (
        command === "ask_line" &&
        (!file || !lineValue || !/^\d+$/.test(lineValue))
      ) {
        throw new Error("ask_line requires --file <path> and --line <number>.");
      }
      const question = args.join(" ").trim();
      if (!question) throw new Error("A question is required.");
      const lineContext =
        file && lineValue
          ? getLineContext(context, file, Number(lineValue))
          : undefined;
      markdown = formatAskMarkdown(
        question,
        await runAsk(context, question, lineContext),
      );
    } else {
      throw new Error(`Unknown command: ${command}`);
    }
  }

  console.log(markdown);
  if (publish && !inlineOnly) {
    const commentUrl =
      inline && reviewOutput
        ? await publishInlineReview(
            identifier.owner,
            identifier.repo,
            identifier.pullNumber,
            markdown,
            reviewOutput,
          )
        : await publishReview(
            identifier.owner,
            identifier.repo,
            identifier.pullNumber,
            markdown,
          );
    console.error(`Published: ${commentUrl}`);
  }
  if (publishAction) console.error(`Published: ${await publishAction()}`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Error: ${message}`);
  process.exitCode = 1;
});
