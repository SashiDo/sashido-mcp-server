import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";

// A request to SashiDo support, in the person's name. It reaches real
// people and is answered to the person's email, so the person reads the
// text first: the tool does not send without their yes. About an app, or
// about none (a region on request, billing, a question).

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const KINDS = ["bug", "feature_request", "feedback", "other"] as const;

export function registerSupportTools(server: ToolServer, ctx: ToolContext): void {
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
      confirmed: z.boolean().optional().describe("true only after the person read this exact subject and message and said to send it"),
    },
    async (args) => {
      // the server resolves a name to the objectId and checks the token's app limit
      const appObjectId = args.appObjectId || undefined;
      if (!args.confirmed) {
        return text(
          [
            "Not sent. Show the person this text and ask whether to send it to SashiDo support; then call again with confirmed: true.",
            "",
            `Subject: ${args.subject}`,
            "",
            args.message,
          ].join("\n"),
        );
      }
      const sent = await ctx.sashido().contactSupport(appObjectId, {
        kind: args.kind || "bug",
        subject: args.subject,
        message: args.message,
      });
      return text(
        `Sent to SashiDo support as request ${sent.ticketId}. The answer comes by email to ${sent.answerTo}. Tell the person that, and that they can add details by answering that email.`,
      );
    },
  );
}
