import { ToolContext, ToolServer } from "../../context.js";
import { z } from "zod";
import { SashidoClient } from "../../client/sashido.js";

export function registerAppTools(server: ToolServer, ctx: ToolContext): void {
  const getAuthFromRequest = (_args?: unknown, _extra?: unknown): string => ctx.token;
  // List Apps
  server.tool(
    "list_apps",
    "The SashiDo account this connection works in and the apps it can reach, each with its objectId, name and dashboardUrl (the app in the SashiDo Dashboard: give the person a link to it, or to one of its pages under it, e.g. dashboardUrl + \"/browser/Order\"). Start here: the other tools take an app's objectId.",
    {
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);
      const { account, apps } = await client.accountAndApps();
      // A connection limited to some apps, or to none until the person
      // allows one, sees a short or an empty list. Said here, so an empty
      // list is not read as "this account has no apps".
      const limited = Array.isArray(ctx.access.appIds);
      const note = !limited
        ? null
        : apps.length
          ? "This connection is limited to the apps above; the account may have more. When the person names another, ask them for it with request_app_access."
          : "This connection works in no app yet: the person chose to be asked for each one. The account may have apps. Ask the person which app they mean, then call request_app_access with its name; they allow it in the SashiDo Dashboard.";

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(apps, null, 2),
          },
          // a person with two accounts has to know which one this is
          ...(account ? [{ type: "text" as const, text: `This connection works in the SashiDo account ${account}. Say so when the person has more than one account, or looks for an app that is not here. Another account is a connection of its own, with another name, or its app is shared with this account as a collaborator.` }] : []),
          ...(note ? [{ type: "text" as const, text: note }] : []),
        ],
      };
    },
  );

  // Get App (by objectId from list_apps)
  server.tool(
    "get_app",
    "One app's details, with what a client app needs to connect to it through the Parse SDK: the app ID, the client, JavaScript and .NET keys and the API URL (serverUrl; publicServerUrl when the app has its own domain). These are public: every client app is shipped with them. The master key and every other secret are never given to an access token, for the person's security. Use it to wire a web or mobile app to its backend.",
    {
      appObjectId: z.string().describe("The application object ID"),
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);

      // Get all apps and find the one with matching objectId
      const apps = await client.listApps();
      const app = apps.find((a) => a.objectId === args.appObjectId);

      if (!app) {
        return {
          content: [
            {
              type: "text" as const,
              text: `App with objectId ${args.appObjectId} not found`,
            },
          ],
        };
      }

      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(app, null, 2),
          },
        ],
      };
    },
  );

  // Create App
  server.tool(
    "create_app",
    "Create a new SashiDo app: a managed Parse Server backend with its own MongoDB database, user accounts and login, file storage, push notifications, Live Queries, cloud code and background jobs. Use it when the app being built needs a backend (accounts, shared data, realtime, push, server-side logic) and has none yet. Next: create_class to design the data, update_class_permissions to lock it down, generate_types for the client, get_app for the app ID, the client key and the API URL. A new app counts toward the account's plan.",
    {
      name: z.string().describe("Application name"),
      region: z
        .string()
        .describe(
          'Region: "eu" (Europe, 1-eu) or "us" (North America, 2-us). Other regions (South America, Asia, Australia) are a dedicated setup on request: see contact_support',
        ),
      parseServerVersion: z
        .string()
        .optional()
        .describe(
          "The version's imageTag from list_parse_server_versions; default: the one marked as default for new apps",
        ),
    },
    async (args, extra) => {
      const auth = getAuthFromRequest(args, extra);
      const client = new SashidoClient(auth);

      // Region mapping: short code -> full format expected by API
      // the regions a new app can be created in, as in the dashboard; the
      // others are a dedicated setup on request (the owner, 2026-12-13)
      const regionMap: Record<string, string> = {
        eu: "1-eu",
        us: "2-us",
      };

      // Normalize region: "eu" -> "1-eu", "1-eu" -> "1-eu"
      let region = args.region;
      const shortCode = region.toLowerCase();
      if (regionMap[shortCode]) {
        region = regionMap[shortCode];
      }

      // Validate region format
      const validRegions = Object.values(regionMap);
      if (!validRegions.includes(region)) {
        return {
          content: [
            {
              type: "text" as const,
              text: [
                `Not created: "${args.region}" isn't a region a new app can be created in. New apps run in Europe ("eu") or North America ("us").`,
                "",
                "Other regions (South America, Asia, Australia) are available on request as a dedicated setup. Explain that to the person. If they want one, offer to send the request to SashiDo with contact_support (no appObjectId, kind \"other\"): which region, and what the app is for. Show them the text and send only after their yes. Otherwise, suggest the closer of Europe and North America.",
              ].join("\n"),
            },
          ],
        };
      }

      try {
        const app = await client.createApp({
          name: args.name,
          region,
          parseServerVersion: args.parseServerVersion,
        });
        // a token limited to some apps now works in the one it made
        if (app && app.objectId) {
          ctx.allowApp(app.objectId);
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `✅ App created successfully!\n\n${JSON.stringify(app, null, 2)}`,
            },
          ],
        };
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "Unknown error";
        return {
          content: [
            {
              type: "text" as const,
              text: `❌ Failed to create app: ${message}\n\nRequest details:\n- Name: ${args.name}\n- Region: ${region}\n- Parse Server Version: ${args.parseServerVersion || "default"}`,
            },
          ],
        };
      }
    },
  );
}
