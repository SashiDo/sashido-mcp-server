import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { AskableApp, AssistantRequest } from "../../client/sashido.js";

// Asking the person. Two things are theirs alone: which app an assistant
// works in, and the value of a secret. These tools ask; the person answers
// in the SashiDo Dashboard, under Coding with AI of the app. Nothing here
// can answer for them.

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

const WHERE = "SashiDo Dashboard › the app › Coding with AI";

/** One request, as the assistant should read it */
export function describeRequest(request: AssistantRequest): string {
  const change = request.change || {};
  const app = `"${request.app.name}"`;
  const whats: Record<AssistantRequest["kind"], string> = {
    app_access: `Access to ${app} (${request.app.objectId})`,
    secret: `Secret ${request.name} for ${app}`,
    publish: `Commit & Deploy of draft version ${change.version} of ${app} (${(change.files || []).length} written, ${(change.deletes || []).length} removed)`,
    rule: `A rule for the memory of ${app}`,
    push: `A push to the users of ${app}`,
    index: `An index on ${change.className} of ${app}`,
    field_rule: `What the server of ${app} takes for ${change.className}.${change.field}`,
    settings: `A change of ${(change.changes || []).map((c) => c.setting).join(", ") || "the settings"} in ${app}`,
  };
  const what = whats[request.kind] || `A request in ${app}`;
  const lines = [`${what}: ${request.state}.`, request.next, `Request: ${request.id}`];
  if (request.kind === "publish" && request.state === "approved" && change.operationId) {
    lines.splice(2, 0, `The operation that follows the commit: ${change.operationId}. wait_for_code with it says what the commit changed; wait_for_deployment says when the app serves it.`);
  }
  if (request.state === "waiting") {
    lines.splice(2, 0, `Where the person answers: ${WHERE}. It waits until ${request.expiresAt}.`);
  }
  return lines.join("\n");
}

/** The app the person named, among the ones this token may ask for */
export function pickApp(apps: AskableApp[], named: string): AskableApp {
  const wanted = named.trim().toLowerCase();
  const byId = apps.find((app) => app.objectId === named.trim());
  const byName = apps.filter((app) => app.name.toLowerCase() === wanted);
  if (byId) {
    return byId;
  }
  if (byName.length === 1) {
    return byName[0]!;
  }
  const list = apps.map((app) => `${app.name} (${app.objectId})`).join(", ") || "none";
  throw new Error(
    byName.length > 1
      ? `Several apps are named "${named}": ${byName.map((app) => app.objectId).join(", ")}. Ask the person which, and use its objectId.`
      : `No app "${named}". The person's apps: ${list}. Ask the person which one they mean; never pick one yourself.`,
  );
}

export function registerRequestTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "request_app_access",
    "Ask the person to let you work in one of their apps, when your token does not reach it yet (a token can be made to ask for each app). Name the app the person named, by its name or objectId: never choose one yourself. It answers at once and the request waits for the person in the SashiDo Dashboard; tell them, then call get_request to see their answer. With no app named it lists the person's apps and which of them you already work in.",
    {
      app: z.string().optional().describe("The app the person named: its name or its objectId. Leave it out to see the apps."),
      why: z.string().optional().describe("One sentence the person reads before they decide: what you will do in the app"),
    },
    async (args) => {
      const apps = await ctx.sashido().askableApps();
      if (!args.app) {
        const lines = apps.map((app) => `- ${app.name} (${app.objectId}): ${app.allowed ? "you work in it" : "not allowed yet"}`);
        return text(lines.length ? `The person's apps:\n${lines.join("\n")}` : "The person has no apps yet.");
      }
      const app = pickApp(apps, args.app);
      if (app.allowed) {
        ctx.allowApp(app.objectId);
        return text(`You already work in "${app.name}" (${app.objectId}): there is nothing to ask for.`);
      }
      const request = await ctx.sashido().createRequest({ kind: "app_access", appObjectId: app.objectId, why: args.why });
      return text(describeRequest(request));
    },
  );

  server.tool(
    "request_secret",
    "Ask the person to set an environment variable whose value you must not see: a key, a password, a token. Give its name and what it is for; the person types the value in the SashiDo Dashboard and it goes straight to the app (which is redeployed). You are told only that it was set. Never ask the person to tell you the value, and never set a secret with set_env_var. Go on with what does not need the variable, and call get_request later.",
    {
      appObjectId: z.string().describe("The application object ID"),
      name: z.string().describe("The variable's name, as your code reads it: e.g. STRIPE_SECRET_KEY"),
      why: z.string().describe("One sentence the person reads before they type a secret: what it is for and where they get it"),
    },
    async (args) => {
      const request = await ctx.sashido().createRequest({
        kind: "secret",
        appObjectId: args.appObjectId,
        name: args.name,
        why: args.why,
      });
      return text(describeRequest(request));
    },
  );

  server.tool(
    "get_request",
    "How a request to the person stands (request_app_access, request_secret, and whatever a tool said waits for them: a commit, an index, a change of settings): waiting, approved, denied or expired, and what to do now. Do not call it in a loop: ask once after the person says they answered, or when you next need the app or the variable.",
    {
      requestId: z.string().describe("The request: the id the tool that asked gave you"),
    },
    async (args) => {
      const request = await ctx.sashido().getRequest(args.requestId);
      if (request.kind === "app_access" && request.state === "approved") {
        // this connection learned of the token's apps when it started
        ctx.allowApp(request.app.objectId);
      }
      return text(describeRequest(request));
    },
  );
}
