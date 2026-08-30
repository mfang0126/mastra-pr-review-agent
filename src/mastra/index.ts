import { resolve } from "node:path";
import { Mastra } from "@mastra/core/mastra";
import { LocalFilesystem, Workspace } from "@mastra/core/workspace";
import { LibSQLStore } from "@mastra/libsql";
import { PinoLogger } from "@mastra/loggers";
import {
  askAgent,
  changelogAgent,
  describeAgent,
  docsAgent,
  helpAgent,
  improveAgent,
  labelsAgent,
  similarIssueAgent,
} from "./agents/pr-command-agents";
import { codeReviewAgent } from "./agents/code-review-agent";
import { workflowReviewAgent } from "./agents/workflow-review-agent";
import { prReviewWorkflow } from "./workflows/pr-review-workflow";

const workspace = new Workspace({
  filesystem: new LocalFilesystem({
    basePath: resolve(import.meta.dirname, "../../workspace"),
  }),
  skills: ["skills"],
});

export const mastra = new Mastra({
  workspace,
  agents: {
    codeReviewAgent,
    workflowReviewAgent,
    improveAgent,
    describeAgent,
    askAgent,
    labelsAgent,
    changelogAgent,
    docsAgent,
    helpAgent,
    similarIssueAgent,
  },
  workflows: { prReviewWorkflow },
  storage: new LibSQLStore({ id: "mastra-storage", url: "file:./mastra.db" }),
  logger: new PinoLogger({ name: "MastraPRReview", level: "info" }),
});
