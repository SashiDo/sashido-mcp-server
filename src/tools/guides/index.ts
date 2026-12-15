import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { findGuides, listGuides } from "../../guides/index.js";

// Where and how something is done in the SashiDo Dashboard. The guides for
// AI agents come with the server; this tool hands over the one that fits,
// so the agent sends the person to the right page instead of guessing.

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const LINKS =
  'Addresses in a guide are written as dashboardUrl + "/page": dashboardUrl is the app\'s own, from list_apps. Give the person the whole link.';

export function registerGuideTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "dashboard_guide",
    "How something is done in the SashiDo Dashboard and where: which page, which steps, which tool does the same, and what to be careful with. Use it when the person asks where or how to do something in the Dashboard (\"where do I change the engine?\", \"how do I download a backup?\", \"where are my invoices?\"), and before you send them to a page: do not guess a page's address. With no topic it lists the guides.",
    {
      topic: z
        .string()
        .max(200)
        .optional()
        .describe('What the person wants to do, in a few words ("download a backup", "custom domain"), or a guide\'s name from the list ("backups"). Leave out to list the guides.'),
      appObjectId: z.string().optional().describe("The app the question is about, when there is one: its dashboardUrl is given with the guide"),
    },
    async (args) => {
      const all = listGuides();
      const listing = all.map((guide) => `- ${guide.id}: ${guide.title}. ${guide.about}`).join("\n");
      if (!args.topic || !args.topic.trim()) {
        return text(`The Dashboard guides. Call dashboard_guide again with a topic or one of these names.\n\n${listing}`);
      }
      const found = findGuides(args.topic);
      if (!found.length) {
        return text(`No guide speaks of "${args.topic}". The guides:\n\n${listing}\n\nIf none fits, say so to the person instead of guessing a page.`);
      }
      const [best, ...others] = found;
      let link = LINKS;
      if (args.appObjectId) {
        try {
          const appId = await ctx.resolveApp(args.appObjectId);
          const apps = await ctx.sashido().listApps();
          const app = apps.find((a) => a.objectId === appId);
          if (app && app.dashboardUrl) {
            link = `For this app, dashboardUrl is ${app.dashboardUrl}. Addresses in the guide are written as dashboardUrl + "/page": give the person the whole link.`;
          }
        } catch (e) {
          // without the app the guide is still the guide
        }
      }
      // more than one guide may speak of it (the engine is under Runtime
      // and under Metrics): the others are named, to ask for by name
      const also = others.length
        ? `\n\nIf this is not the one, other guides speak of it too: ${others
            .slice(0, 3)
            .map((guide) => `${guide.id} (${guide.title})`)
            .join(", ")}. Call dashboard_guide with that name.`
        : "";
      return text(`${link}\n\n${best!.text}${also}`);
    },
  );
}
