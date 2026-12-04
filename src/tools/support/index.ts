import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";

// A request to SashiDo support, in the person's name. It reaches real
// people and is answered to the person's email, so the person reads the
// text first: the tool does not send without their yes.

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const KINDS = ["bug", "feature_request", "feedback", "other"] as const;

export function registerSupportTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "contact_support",
    "Send a request to SashiDo's support team about an app, in the name of the person you work for; the answer comes to their email. Use it when the cause is on SashiDo's side or cannot be found with the tools: after diagnosing, with what you found. Show the person the exact subject and message first and send only after they say yes (confirmed: true). Never put a secret in it: no key, token or password. At most 5 a day for an account.",
    {
      appObjectId: z.string().describe("The application object ID or its name"),
      subject: z.string().min(5).max(150).describe("The problem in one line"),
      message: z
        .string()
        .min(40)
        .max(5000)
        .describe("What happens and since when (UTC), what was expected, what you checked and found (errors with their text, deployments, metrics), and what the person needs. Plain text."),
      kind: z.enum(KINDS).optional().describe("bug (default), feature_request, feedback or other"),
      confirmed: z.boolean().optional().describe("true only after the person read this exact subject and message and said to send it"),
    },
    async (args) => {
      const appObjectId = await ctx.resolveApp(args.appObjectId);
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
