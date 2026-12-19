import { z } from "zod";
import { memoryHint } from "../memory/index.js";
import { CodeOperation } from "../../client/code.js";
import { SashidoClient } from "../../client/sashido.js";
import { ToolContext, ToolServer } from "../../context.js";
import { findFile, withPackage } from "./files.js";
import { findSecrets, refusal } from "./secrets.js";
import { registerCodeEdit } from "./edit.js";
import { registerCodeFromPath } from "./fromPath.js";
import { describeDraft, describeOperation, describePublishWaits, describeSettings, size } from "./format.js";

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
  registerCodeFromPath(server, ctx);
  registerCodeEdit(server, ctx);
  server.tool(
    "get_code_status",
    "The app's code draft: the files written through write_code_file that are not in the app's repository yet, what the draft removes, its size against the limits, and how the last load into the running app or restart went (with the error and the place in the code when it failed).",
    { appObjectId },
    async (args) => {
      const client = ctx.sashido();
      const [draft, last, memory] = await Promise.all([
        client.getCodeDraft(args.appObjectId),
        client.getCodeOperation(args.appObjectId, "latest"),
        // work in an app starts here: say that it has a memory, and its rules
        client.getAppMemory(args.appObjectId).catch(() => null),
      ]);
      const hint = memory ? memoryHint(memory) : "";
      return text(describeDraft(draft, last).concat(hint ? ["", hint] : []).join("\n"));
    },
  );

  server.tool(
    "read_code_file",
    "Read a file of the app's code as the next change should start from: the draft's copy when the draft holds the file, otherwise the file as the app's repository has it. It says which of the two it is. Read a file before writing it again, so nothing that is there is lost; this matters most for package.json.",
    { appObjectId, path },
    async (args) => {
      const found = await findFile(ctx.sashido(), args.appObjectId, args.path);
      if (found.from === "nowhere") {
        return text(
          found.unknown
            ? `${args.path} is not in the draft, and the app's container could not say whether the repository has it (the app runs an older image or more than one container, or does not answer). read_cloud_code reads the repository's server code.`
            : `${args.path} is neither in the draft nor in the app's repository.`,
        );
      }
      const { file } = found;
      const where = found.from === "draft" ? "in the draft" : "as the app's repository has it (not in the draft)";
      if (file.encoding !== "utf8" || file.content === undefined) {
        return text(`${file.path} is not text or too large to show (${size(file.size || 0)}), ${where}.`);
      }
      return text(`${file.path} (${size(file.size || 0)}), ${where}:\n\n${file.content}`);
    },
  );

  server.tool(
    "add_package",
    "Add an npm package to the app, or change its version: one line of the app's package.json, with everything else in it left as it is. The change goes into the draft; apply_code installs it in the running app. Use this, not write_code_file, for packages: writing package.json whole can drop the packages the app already has. Many packages are there without it (express, stripe, twilio, sendgrid, aws-sdk, jsonwebtoken, moment and others), so check whether the code already loads before adding one.",
    {
      appObjectId,
      name: z.string().describe('The package\'s name on npm, e.g. "zod" or "@sendgrid/mail"'),
      version: z.string().describe('A version or a range, e.g. "3.23.8" or "^3.23.8"; not "latest"'),
      dev: z.boolean().optional().describe("A package only the tests need (devDependencies). Default: a package the app runs with"),
    },
    async (args) => {
      const client = ctx.sashido();
      const found = await findFile(client, args.appObjectId, "package.json");
      if (found.from === "nowhere" && found.unknown) {
        return text(
          "Not added: package.json is not in the draft and the app's container could not say what the repository has, so writing one could drop the packages the app has. Read the app's package.json another way and write it whole with write_code_file.",
        );
      }
      const current = found.from === "nowhere" ? null : (found.file.content ?? null);
      let next;
      try {
        next = withPackage(current, { name: args.name, version: args.version, dev: args.dev });
      } catch (error) {
        return { ...text(`Not added: ${(error as Error).message}`), isError: true };
      }
      const change = await client.writeCodeFile(args.appObjectId, { path: "package.json", content: next.content });
      const what = next.before === null ? `Added ${args.name} ${args.version}` : `Changed ${args.name} from ${next.before} to ${args.version}`;
      const started = found.from === "nowhere" ? " The app had no package.json; a new one was made." : "";
      return text(`${what} in package.json${args.dev ? " (devDependencies)" : ""}, draft version ${change.version}.${started} It is not installed yet: apply_code loads the draft and installs it.`);
    },
  );

  server.tool(
    "write_code_file",
    "Write a file of the app's server code (cloud/, e.g. cloud/main.js) or of its website (public/), or its package.json, into the app's code draft, whole. For a file that is already there edit_code_file is faster: it sends only what changes. Nothing runs yet: apply_code loads the draft into the running app. The draft is kept outside the app's repository, so no GitHub account is needed. Server code runs with full access to the app's data: write what the person asked for. Never put a key, a password or another secret in a file: code reads it from process.env, and the person sets the variable in the SashiDo Dashboard (Runtime › Environment Variables), so its value never passes through you; a file that holds one is refused. In server code log with console.info, console.warn and console.error, which reach the app's logs (get_logs); console.log does not.",
    {
      appObjectId,
      path,
      content: z.string().describe("The whole content of the file"),
      encoding: z.enum(["utf8", "base64"]).optional().describe("base64 for a file that is not text, e.g. an image (default utf8)"),
      allowSecretLookalike: z
        .boolean()
        .optional()
        .describe("Write the file although something in it looks like a secret. Only for a value that is not one (a test value, a public key), checked with the person"),
    },
    async (args) => {
      if (args.encoding !== "base64" && !args.allowSecretLookalike) {
        const secrets = findSecrets(args.content);
        if (secrets.length) {
          return { ...text(refusal(args.path, secrets)), isError: true };
        }
      }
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
    "Throw the whole code draft away: every file written and every removal. It cannot be undone. Use it when the draft broke the app: after it, no new container of the app takes the draft again. The container that runs now keeps what was loaded into it until the app is deployed; restoreRepository does that in the same step and brings back the code of the repository. Only after the person said to.",
    {
      appObjectId,
      restoreRepository: z
        .boolean()
        .optional()
        .describe("Also deploy the app again, so it runs the code of its repository (needs the deploy scope; the app restarts)"),
    },
    async (args) => {
      const client = ctx.sashido();
      const change = await client.discardCodeDraft(args.appObjectId);
      const done = `The draft is discarded (version ${change.version}): no new container of the app takes it again.`;
      if (!args.restoreRepository) {
        return text(`${done} If it was loaded into the running app, the app still runs it: deploy_app brings back the code of the repository.`);
      }
      try {
        await client.deployApp(args.appObjectId);
      } catch (error) {
        const why = error instanceof Error ? error.message : String(error);
        return text(`${done}\n\n❌ The app was not deployed again, so it still runs what was loaded into it: ${why}`);
      }
      return text(`${done} The app is being deployed again with the code of its repository: wait_for_deployment says when it serves.`);
    },
  );

  server.tool(
    "update_code_settings",
    "Turn on or off whether a new container of the app takes the code draft by itself (restoreAtStart). On: when the app's container is replaced, for a deployment or by the platform, it loads the draft that last loaded and ran. Off: a new container starts with the code of the repository, and the draft is loaded again only with apply_code. get_code_status shows the current value.",
    {
      appObjectId,
      restoreAtStart: z.boolean().describe("true: a new container takes the draft; false: it starts with the repository's code"),
    },
    async (args) => {
      const settings = await ctx.sashido().updateCodeSettings(args.appObjectId, { restoreAtStart: args.restoreAtStart });
      return text(describeSettings(settings));
    },
  );

  server.tool(
    "apply_code",
    "Load the code draft into the running app: the files are put in place, npm install runs when package.json changed, and the app's processes restart, so the app stops answering for some seconds up to a minute. A version that changes only the website's files (public/) restarts nothing and the app keeps answering. Waits for it and says how it went: when the code does not load (a syntax error, a package that is not installed, an error thrown at load) it says why and where. The code is then live but still a draft, not in the app's repository. Tell the person the app restarts before calling it on an app with users.",
    { appObjectId, timeoutSeconds },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.applyCodeDraft(args.appObjectId);
      return text(report(await follow(client, args.appObjectId, op, args.timeoutSeconds)));
    },
  );

  server.tool(
    "publish_code",
    "Keep the code draft for good: put it into the app's repository as one commit in the person's name. Only a version that was loaded with apply_code and ran is published: one that did not load, or whose tests (test_code) did not pass, is refused; one that was never loaded needs untested. The app then builds and deploys from the repository by itself, which restarts it, and the draft is emptied. Use it when the person says the draft is ready; until then apply_code is enough to try it. If the repository changed meanwhile nothing is pushed and it says so. Waits for the commit and says what it changed; follow with wait_for_deployment. Only after the person said to publish. In an app whose owner does Commit & Deploy themselves, which is so unless they turned it off, this commits nothing: it leaves a request that the person answers in the Dashboard (the app, Coding with AI) by looking the changes over and pressing Commit & Deploy, and says so; get_request then shows their answer and the operation to follow.",
    {
      appObjectId,
      message: z.string().max(1000).optional().describe("What changed, in a sentence, for the commit (default: \"Publish the code draft\")"),
      untested: z
        .boolean()
        .optional()
        .describe("Publish a version that was not loaded into the app first. Only when it cannot be loaded (an app with several containers) or the person said to publish without trying it"),
      timeoutSeconds,
    },
    async (args) => {
      const client = ctx.sashido();
      const answer = await client.publishCodeDraft(args.appObjectId, args.message, args.untested);
      if ("waiting" in answer) {
        return text(describePublishWaits(answer.waiting));
      }
      return text(report(await follow(client, args.appObjectId, answer, args.timeoutSeconds)));
    },
  );

  server.tool(
    "test_code",
    "Run the app's own tests (the test script of its package.json) in the app's container, with the draft's code in place, and say which passed and what they printed. Use it after apply_code and before publish_code: loading says the code starts, the tests say it does the right thing. Tests that do not pass keep that version of the draft out of the repository. An app without a test script is told so; write tests into the draft then (a test script and the test files), so the work is known to be right. The tests run inside the running app, with its data: write them so they clean up after themselves.",
    { appObjectId, timeoutSeconds },
    async (args) => {
      const client = ctx.sashido();
      const op = await client.testCodeDraft(args.appObjectId);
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
