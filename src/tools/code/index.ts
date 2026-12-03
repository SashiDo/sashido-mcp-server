import { z } from "zod";
import { CodeOperation } from "../../client/code.js";
import { SashidoClient } from "../../client/sashido.js";
import { ToolContext, ToolServer } from "../../context.js";
import { describeDraft, describeOperation, size } from "./format.js";

// how often a running operation is looked at (tests make it short)
const POLL_MS = Number(process.env.SASHIDO_POLL_MS) || 4000;

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const appObjectId = z.string().describe("The application object ID");
const path = z.string().describe('The file\'s path in the app\'s repository: under cloud/ or public/, or package.json, e.g. "cloud/main.js"');
const timeoutSeconds = z
  .number()
  .int()
  .min(5)
  .max(300)
  .optional()
  .describe("How long to wait for it at most (default 45; some clients give up on calls after 60s)");

/** Looks at an operation until it ends or the time is up */
async function follow(client: SashidoClient, app: string, op: CodeOperation, seconds = 45): Promise<CodeOperation> {
  const deadline = Date.now() + seconds * 1000;
  let current = op;
  while (current.state === "running" && Date.now() + POLL_MS < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    current = (await client.getCodeOperation(app, op.id)) || current;
  }
  return current;
}

function report(op: CodeOperation): string {
  const lines = describeOperation(op);
  if (op.state === "running") {
    lines.push(`It is still going: wait_for_code with operationId "${op.id}" waits for it.`);
  }
  return lines.join("\n");
}

export function registerCodeTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "get_code_status",
    "The app's code draft: the files written through write_code_file that are not in the app's repository yet, what the draft removes, its size against the limits, and how the last load into the running app or restart went (with the error and the place in the code when it failed).",
    { appObjectId },
    async (args) => {
      const client = ctx.sashido();
      const [draft, last] = await Promise.all([
        client.getCodeDraft(args.appObjectId),
        client.getCodeOperation(args.appObjectId, "latest"),
      ]);
      return text(describeDraft(draft, last).join("\n"));
    },
  );

  server.tool(
    "read_code_file",
    "Read a file of the app's code draft. For the code the app's repository holds, use read_cloud_code.",
    { appObjectId, path },
    async (args) => {
      const file = await ctx.sashido().readCodeFile(args.appObjectId, args.path);
      if (file.encoding !== "utf8") {
        return text(`${file.path} is not text (${size(file.size)}, sha256 ${file.sha256}).`);
      }
      return text(`${file.path} (${size(file.size)}), in the draft:\n\n${file.content}`);
    },
  );

  server.tool(
    "write_code_file",
    "Write a file of the app's server code (cloud/, e.g. cloud/main.js) or of its website (public/), or its package.json, into the app's code draft, whole. Nothing runs yet: apply_code loads the draft into the running app. The draft is kept outside the app's repository, so no GitHub account is needed. Server code runs with full access to the app's data: write what the person asked for. In server code log with console.info, console.warn and console.error, which reach the app's logs (get_logs); console.log does not.",
    {
      appObjectId,
      path,
      content: z.string().describe("The whole content of the file"),
      encoding: z.enum(["utf8", "base64"]).optional().describe("base64 for a file that is not text, e.g. an image (default utf8)"),
    },
    async (args) => {
      const change = await ctx.sashido().writeCodeFile(args.appObjectId, {
        path: args.path,
        content: args.content,
        encoding: args.encoding,
      });
      return text(
        `Wrote ${change.path} (${size(change.size)}) to the draft, now version ${change.version}. It does not run yet: apply_code loads the draft into the running app.`,
      );
    },
  );

  server.tool(
    "delete_code_file",
    "Remove a file from the app's code draft; a file the app's repository holds is marked to be removed when the draft is loaded. Nothing changes in the running app until apply_code.",
    { appObjectId, path },
    async (args) => {
      const change = await ctx.sashido().deleteCodeFile(args.appObjectId, args.path);
      return text(`Removed ${change.path} in the draft, now version ${change.version}. apply_code loads the draft into the running app.`);
    },
  );

  server.tool(
    "discard_code",
    "Throw the whole code draft away: every file written and every removal. It cannot be undone. The running app keeps what was loaded into it until its next deployment (deploy_app), which brings back the code of its repository. Only after the person said to.",
    { appObjectId },
    async (args) => {
      const change = await ctx.sashido().discardCodeDraft(args.appObjectId);
      return text(
        `The draft is discarded (version ${change.version}). If it was loaded into the running app, the app still runs it: deploy_app brings back the code of the repository.`,
      );
    },
  );

  server.tool(
    "apply_code",
    "Load the code draft into the running app: the files are put in place, npm install runs when package.json changed, and the app's processes restart, so the app stops answering for some seconds up to a minute. Waits for it and says how it went: when the code does not load (a syntax error, a package that is not installed, an error thrown at load) it says why and where. The code is then live but still a draft, not in the app's repository. Tell the person the app restarts before calling it on an app with users.",
    { appObjectId, timeoutSeconds },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.applyCodeDraft(args.appObjectId);
      return text(report(await follow(client, args.appObjectId, op, args.timeoutSeconds)));
    },
  );

  server.tool(
    "publish_code",
    "Keep the code draft for good: put it into the app's repository as one commit in the person's name. The app then builds and deploys from the repository by itself, which restarts it, and the draft is emptied. Use it when the person says the draft is ready; until then apply_code is enough to try it. If the repository changed meanwhile nothing is pushed and it says so. Waits for the commit and says what it changed; follow with wait_for_deployment. Only after the person said to publish.",
    {
      appObjectId,
      message: z.string().max(1000).optional().describe("What changed, in a sentence, for the commit (default: \"Publish the code draft\")"),
      timeoutSeconds,
    },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.publishCodeDraft(args.appObjectId, args.message);
      return text(report(await follow(client, args.appObjectId, op, args.timeoutSeconds)));
    },
  );

  server.tool(
    "restart_app",
    "Restart the app's processes in place, without a new deployment: the server (api) and, when it runs, the worker of the scheduled jobs. The app stops answering for some seconds up to a minute. Use it for an app that hangs or leaks memory; for a change of settings or environment variables use deploy_app. Waits for it and says how it went. Tell the person before calling it on an app with users.",
    {
      appObjectId,
      processes: z.array(z.enum(["api", "worker"])).optional().describe("Which processes (default: every one that runs)"),
      timeoutSeconds,
    },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.restartApp(args.appObjectId, args.processes);
      return text(report(await follow(client, args.appObjectId, op, args.timeoutSeconds)));
    },
  );

  server.tool(
    "wait_for_code",
    "Wait for a load of the code draft, a publish or a restart that is still going (after apply_code, publish_code or restart_app returned before it ended), and say how it went.",
    {
      appObjectId,
      operationId: z.string().optional().describe("The operation's id, from apply_code, publish_code or restart_app (default: the last one)"),
      timeoutSeconds,
    },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.getCodeOperation(args.appObjectId, args.operationId || "latest");
      if (!op) {
        return text("There is no such operation: nothing was loaded into this app or restarted yet.");
      }
      return text(report(await follow(client, args.appObjectId, op, args.timeoutSeconds)));
    },
  );
}
