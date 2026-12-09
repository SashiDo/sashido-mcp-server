import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { Dashboard, DashboardList, DashboardValues, DashboardWidgetValues } from "../../client/sashido.js";

// Dashboards of an app: what its people asked to watch. The person says what
// they want to see, the assistant writes a description (widgets, each with a
// source of numbers), SashiDo draws it in the dashboard and on a TV.
//
// A description is data, never code. The skill "dashboards" says how to
// choose what to show and where the numbers come from.

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });
const appObjectId = z.string().describe("The application object ID");

/** Where the format is written down once, for the tools that take it */
export const WIDGET_FORMAT = [
  "Each widget: type, title, a source. The type is one of three kinds: one number (number, gauge), points over time (bars, line, area) or values by their label (rows, pie, donut); a gauge takes max, where its scale ends (not needed for a percentage, or for the memory and CPU of an engine). Each widget: type, title, a source, and optionally id, size (small, medium, large), format (number, money with currency e.g. EUR, percent, duration, bytes), compare (number only: true also gives the same period before) and target ({ value, direction: \"below\" to stay under it or \"above\" to reach it }) and about (a sentence or two for whoever looks at the widget: what it shows and how it is counted; shown behind its info icon).",
  "Sources:",
  "- platform: what SashiDo measures. metric: requests, requests.api, requests.cloud, traffic, traffic.api, traffic.files, database.storage, database.objects, files.storage, files.count (period 7d, 30d, 12m) or engine.cpu, engine.memory, engine.eventLoop, engine.restarts (period 1h, 6h, 24h, 7d, 30d). Never rows, a pie or a donut.",
  "- data: counted on a class of the app when the dashboard is looked at. className, measure (count, sum, avg; sum and avg need field), dateField (default createdAt), period (today, 7d, 30d), where (field: value, \"equal to\" only, at most 3), and for rows, a pie and a donut groupBy. Only for a class of at most 50,000 objects.",
  "- prepared: a number the app keeps ready in its DashboardStat class. key (e.g. orders.paid); for bars, a line and an area also period (24h, 7d, 30d). The way for large classes and for numbers that should be fresh.",
  "- function: a cloud function of the app that answers { value }, { points: [{ t, v }] } or { rows: [{ label, value }] }. function: its name. For what must be worked out at the moment of asking.",
  "- ratio: one number widget divided by another. top, bottom: their ids. Shown as a percentage.",
  "A widget of the type combo shows 2 to 4 things over time in one chart, to see how they move together. It has no source of its own but series: a list, each with title, as (bars, line, area), a source with its fields (platform, data, prepared or function), and optionally axis (\"right\" for a second scale, when the two are of different sizes), format, and for bars stack (true: on top of the other stacked bars instead of beside them).",
  "Never shown: the classes _Session and _Installation, and the fields email, username, password, authData, sessionToken.",
].join("\n");

const day = (iso: string) => String(iso).slice(0, 10);
const by = (author: { name?: string; tokenName?: string; client?: string } | undefined) =>
  !author ? "" : author.client && author.client !== "api" ? author.client : author.tokenName || author.name || "";

/** The dashboards of an app, as an assistant should read them */
export function describeDashboards(appName: string, list: DashboardList): string {
  if (!list.dashboards.length) {
    return [
      `"${appName}" has no dashboards yet.`,
      "To make one: find out what the person wants to watch (the skill \"dashboards\" says how to propose some from the app's classes and cloud code), then save_dashboard.",
    ].join("\n");
  }
  const out = [`The dashboards of "${appName}" (${list.dashboards.length} of at most ${list.limits.maxDashboards}):`];
  list.dashboards.forEach((one) => {
    out.push(`- [${one.id}] ${one.title}: ${one.widgets} widgets (${[by(one.changedBy), day(one.updatedAt)].filter(Boolean).join(", ")})`);
  });
  out.push("", "get_dashboard shows one with its description and what each widget shows now.");
  return out.join("\n");
}

function numbers(values: DashboardWidgetValues | undefined): string {
  if (!values) {
    return "no numbers";
  }
  if (values.error) {
    return `NOTHING TO SHOW: ${values.error}`;
  }
  const unit = values.unit && values.unit !== "count" ? ` ${values.unit}` : "";
  if (typeof values.value === "number") {
    const before = typeof values.previous === "number" ? ` (the period before: ${values.previous})` : "";
    return `${values.value}${unit}${before}`;
  }
  if (values.rows) {
    const shown = values.rows.slice(0, 5).map((row) => `${row.label} ${row.value}`);
    return values.rows.length ? `${values.rows.length} rows: ${shown.join(", ")}${values.rows.length > 5 ? ", ..." : ""}` : "no rows in this period";
  }
  if (values.points) {
    const points = values.points;
    if (!points.length) {
      return "no points in this period";
    }
    const all = points.map((point) => point.v);
    return `${points.length} points${unit}, last ${all[all.length - 1]}, highest ${Math.max(...all)}`;
  }
  return "no numbers";
}

/** What each widget shows right now: the check that a dashboard says what was meant */
export function describeValues(dashboard: Dashboard, values: DashboardValues): string {
  const lines = dashboard.definition.widgets.map((widget) => {
    const found = values.widgets.find((one) => one && one.id === widget.id);
    return `- [${widget.id}] ${widget.title}: ${numbers(found)}`;
  });
  const broken = values.widgets.filter((one) => one && one.error).length;
  const tail = broken
    ? `${broken} of ${lines.length} widgets have nothing to show. Each says why: fix the source it names, or tell the person what the app has to prepare first.`
    : "Every widget has numbers. Check that they are the numbers the person meant.";
  return ["What it shows now:", ...lines, "", tail].join("\n");
}

/** One dashboard: its description as it is kept, ready to be changed and saved again */
export function describeDashboard(appName: string, dashboard: Dashboard, values?: DashboardValues): string {
  const out = [
    `Dashboard "${dashboard.title}" [${dashboard.id}] of "${appName}", made by ${by(dashboard.by) || "someone"} on ${day(dashboard.createdAt)}, last changed ${day(dashboard.updatedAt)}.`,
    "",
    "Its description (send it back whole to save_dashboard with dashboardId to change it):",
    JSON.stringify(dashboard.definition, null, 2),
  ];
  if (values) {
    out.push("", describeValues(dashboard, values));
  }
  return out.join("\n");
}

export function registerDashboardTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "list_dashboards",
    "The dashboards of an app: what its people asked to watch (sign-ups, orders, how the server is doing), drawn in the SashiDo dashboard and on TVs. Read this before making one, so that you change the one that exists instead of making a second.",
    { appObjectId },
    async (args) => {
      const [list, name] = await Promise.all([ctx.sashido().listDashboards(args.appObjectId), ctx.appName(args.appObjectId)]);
      return text(describeDashboards(name, list));
    },
  );

  server.tool(
    "get_dashboard",
    "One dashboard: its description (the widgets and where each gets its numbers) and what each widget shows right now. Use it before changing a dashboard, and after saving one to see that every widget has numbers.",
    { appObjectId, dashboardId: z.string().describe("The dashboard, by the id in square brackets in list_dashboards") },
    async (args) => {
      const [dashboard, values, name] = await Promise.all([
        ctx.sashido().getDashboard(args.appObjectId, args.dashboardId),
        ctx.sashido().getDashboardValues(args.appObjectId, args.dashboardId),
        ctx.appName(args.appObjectId),
      ]);
      return text(describeDashboard(name, dashboard, values));
    },
  );

  server.tool(
    "save_dashboard",
    [
      "Make a dashboard, or replace the description of one (give dashboardId and the WHOLE description: what you leave out is gone). The person sees it at once under Metrics > Dashboards, and on any TV linked to it. You answer with what each widget shows now: a widget that has nothing to show says why.",
      "A dashboard is a description, not code. " + WIDGET_FORMAT,
      "Linking a TV is done by the person in the dashboard (\"Show on a TV\"); you cannot do it for them.",
    ].join("\n\n"),
    {
      appObjectId,
      dashboardId: z.string().optional().describe("Leave out to make a new dashboard; give it to replace that dashboard's description"),
      title: z.string().describe("What the dashboard is called, e.g. \"Office TV\""),
      refresh: z.number().int().optional().describe("Seconds between two refreshes on a screen, 30 to 3600 (default 60)"),
      timezone: z.string().optional().describe("Where \"today\" begins for the people who watch it, e.g. Europe/Sofia (default UTC)"),
      widgets: z.array(z.record(z.string(), z.unknown())).describe("1 to 24 widgets, in the order they are shown"),
    },
    async (args) => {
      const body = { title: args.title, refresh: args.refresh, timezone: args.timezone, widgets: args.widgets };
      const saved = args.dashboardId
        ? await ctx.sashido().changeDashboard(args.appObjectId, args.dashboardId, body)
        : await ctx.sashido().createDashboard(args.appObjectId, body);
      const values = await ctx.sashido().getDashboardValues(args.appObjectId, saved.id);
      return text(
        [
          `${args.dashboardId ? "Changed" : "Made"}: "${saved.title}" [${saved.id}], ${saved.definition.widgets.length} widgets. The person finds it under Metrics > Dashboards.`,
          "",
          describeValues(saved, values),
        ].join("\n"),
      );
    },
  );

  server.tool(
    "delete_dashboard",
    "Delete a dashboard. The TVs linked to it stop showing it. Only when the person asked for it: it cannot be brought back.",
    { appObjectId, dashboardId: z.string().describe("The dashboard, by the id in square brackets in list_dashboards") },
    async (args) => {
      await ctx.sashido().deleteDashboard(args.appObjectId, args.dashboardId);
      return text("Deleted. The screens that showed it show nothing now.");
    },
  );
}
