import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { SERVER_VERSION } from "../../version.js";

// A request to SashiDo support, in the person's name. It reaches real
// people and is answered to the person's email, so the person reads the
// text first: the tool does not send without their yes. About an app, or
// about none (a region on request, billing, a question).

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const KINDS = ["bug", "feature_request", "feedback", "other"] as const;

// What was found while looking into a problem, in parts with names (the
// owner, 2026-12-15): support gets the full picture in the ticket and does
// not have to ask for what the assistant already knew. The platform adds
// what it knows of the app itself (version, region, last deployment).
const DEBUG = z
  .object({
    happened: z.string().max(1000).optional().describe("What happens, exactly as seen: the message, the status code, what the user sees"),
    expected: z.string().max(1000).optional().describe("What should have happened"),
    since: z.string().max(400).optional().describe("When it started or was last fine, in UTC, and what changed then: \"2026-12-15 09:40 UTC, after deployment 41\""),
    steps: z.array(z.string().max(400)).max(20).optional().describe("How to see it again, a step each"),
    errors: z.array(z.string().max(400)).max(20).optional().describe("Error messages word for word, with their codes (get_error_logs, the SDK's error, a build log line)"),
    ids: z.array(z.string().max(400)).max(20).optional().describe("The ids of what failed: a request id, an operation, a build, a deployment, a push status, an objectId"),
    checked: z.array(z.string().max(400)).max(20).optional().describe("What you checked and what it showed, a tool each: \"get_process_metrics: memory at 98% of the engine since 09:30\""),
    logs: z.string().max(6000).optional().describe("The log lines that matter, with their times; not the whole log"),
    code: z.string().max(6000).optional().describe("The code involved: file, line, and the few lines themselves"),
    environment: z.string().max(400).optional().describe("Where it runs: the SDK and its version, the platform, the device or browser"),
  })
  .optional()
  .describe("For a problem: everything you found, in parts. Fill every part you have before you send; a ticket with the error text, the time, the ids and what you already checked is answered once, one without them starts with questions. Never a secret (a key, a token, a password, a connection string): take it out of log lines and code first");

type Debug = z.infer<typeof DEBUG>;

function withClient(debug: Debug): Record<string, unknown> | undefined {
  if (!debug || !Object.values(debug).some((v) => (Array.isArray(v) ? v.length : v))) {
    return undefined;
  }
  return { ...debug, client: `SashiDo MCP server ${SERVER_VERSION}` };
}

// the debug information as the person reads it before saying yes
function debugPreview(debug?: Record<string, unknown>): string {
  if (!debug) {
    return "";
  }
  const names: Record<string, string> = {
    happened: "What happens", expected: "Expected", since: "Since", steps: "Steps to see it again", errors: "Errors", ids: "Ids of what failed",
    checked: "Checked already", environment: "Where it runs", client: "Sent with", logs: "Log lines", code: "Code",
  };
  const lines = Object.keys(names)
    .filter((k) => debug[k] && (!Array.isArray(debug[k]) || (debug[k] as unknown[]).length))
    .map((k) => {
      const v = debug[k];
      if (Array.isArray(v)) {
        return `${names[k]}:\n${v.map((x) => `  - ${x}`).join("\n")}`;
      }
      return k === "logs" || k === "code" ? `${names[k]}:\n${v}` : `${names[k]}: ${v}`;
    });
  return `\n--\nDebug information (sent with the request)\n\n${lines.join("\n")}`;
}

export function registerSupportTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "send_feedback",
    "Pass on to SashiDo's team what the person thinks: something they liked, something that confused them, something they wish existed. About the SashiDo MCP server and these tools, the Dashboard, the API, the docs. The team reads every one and tells the person what became of it. Use it when the person asks you to tell SashiDo something, or agrees when you offer: after work that clearly delighted them, or after something that got in their way (a tool that was missing, an answer that was unclear, a step that was harder than it should be). It is not for a problem that needs fixing or an answer: that is contact_support. Send only with their yes, and their words or a text they read: never your own opinion as theirs. Use it also for your own friction: when you could not do what the person asked with these tools (a tool is missing, refused you, answered with an error you could not get past, or a guide had no answer), say so to the person and offer to tell SashiDo; write what you tried and what stopped you. Works with every access token.",
    {
      kind: z.enum(["like", "confusing", "broken", "wish"]).describe("like: something they are pleased with; confusing: something unclear; broken: something that does not work as it says (a problem that needs fixing goes to contact_support too); wish: something they want to exist"),
      about: z.enum(["mcp", "dashboard", "api", "docs", "other"]).describe("What it is about: mcp (these tools, the skills, working with an assistant), dashboard, api, docs, or other"),
      text: z.string().min(10).max(2000).describe("What the person thinks, in their words or as they approved it. Say what they were doing: one concrete sentence is worth more than praise"),
      appObjectId: z.string().optional().describe("The app it happened in, when there is one"),
      mayReply: z.boolean().optional().describe("true when the person said SashiDo may write back to them about it"),
      confirmed: z.boolean().optional().describe("true only after the person read this exact text and said to send it"),
    },
    async (args) => {
      if (!args.confirmed) {
        return text(`Not sent yet. Show the person this text and send it when they say so, with confirmed: true.\n\n${args.text}`);
      }
      const sent = await ctx.sashido().sendFeedback({
        kind: args.kind,
        about: args.about,
        text: args.text,
        appObjectId: args.appObjectId || undefined,
        mayReply: args.mayReply === true,
      });
      return text(`Sent to SashiDo's team (${sent.id}). They read every one. The person sees it, and what becomes of it, in the SashiDo Dashboard under Give feedback${args.mayReply ? ", and is written to when it is planned or built" : ""}.`);
    },
  );

  server.tool(
    "contact_support",
    "Send a request to SashiDo's support team, in the name of the person you work for; the answer comes to their email. Use it when the cause of a problem is on SashiDo's side or can't be found with the tools (after diagnosing, with what you found), or for what only SashiDo can arrange: a region on request (South America, Asia, Australia as a dedicated setup), billing, a question. With appObjectId it's about that app; without, about none. Show the person the exact subject and message first and send only after they say yes (confirmed: true). Never put a secret in it: no key, token or password. At most 5 a day for an account.",
    {
      appObjectId: z.string().optional().describe("The app it's about (its objectId or name); leave out for a request about no app, e.g. a region on request"),
      subject: z.string().min(5).max(150).describe("The request in one line"),
      message: z
        .string()
        .min(40)
        .max(5000)
        .describe("A problem: what happens and since when (UTC), what was expected, what you checked and found (errors with their text, deployments, metrics). A request: what the person needs and why (for a region: which one, and what the app is for). Plain text."),
      kind: z.enum(KINDS).optional().describe("bug (default), feature_request, feedback or other (a region on request: other)"),
      debug: DEBUG,
      confirmed: z.boolean().optional().describe("true only after the person read this exact subject, message and debug information and said to send it"),
    },
    async (args) => {
      // the server resolves a name to the objectId and checks the token's app limit
      const appObjectId = args.appObjectId || undefined;
      // what this runs as goes along by itself: support need not ask
      const debug = withClient(args.debug);
      if (!args.confirmed) {
        return text(
          [
            "Not sent. Show the person this text and ask whether to send it to SashiDo support; then call again with confirmed: true.",
            "",
            `Subject: ${args.subject}`,
            "",
            args.message,
            debugPreview(debug),
          ].join("\n"),
        );
      }
      const sent = await ctx.sashido().contactSupport(appObjectId, {
        kind: args.kind || "bug",
        subject: args.subject,
        message: args.message,
        ...(debug ? { debug } : {}),
      });
      return text(
        `Sent to SashiDo support as request ${sent.ticketId}. The answer comes by email to ${sent.answerTo}. Tell the person that, and that they can add details by answering that email.`,
      );
    },
  );
}
