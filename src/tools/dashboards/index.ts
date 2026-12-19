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
  "- prepared: a number the app keeps ready in its SashiDoDashboardStat class. key (e.g. orders.paid); for bars, a line and an area also period (24h, 7d, 30d), and optionally every (5m, 10m, 15m, 30m, 1h, 2h, 6h, 1d) and take (highest, lowest, average, sum): what one point of the chart stands for. Choose them by what the person wants to see, and say it back to them: amounts (orders, sign-ups) are summed, a level (people online, an answer time) is averaged, or its highest shown when the spikes matter. Left out, every reading is shown while they fit; with more than 400 a line shows the highest and bars the sum, and the chart says so. The way for large classes and for numbers that should be fresh.",
  "- function: a cloud function of the app that answers { value }, { points: [{ t, v }] } or { rows: [{ label, value }] }. function: its name. For what must be worked out at the moment of asking.",
  "- ratio: one number widget divided by another. top, bottom: their ids. Shown as a percentage.",
  "A widget of the type combo shows 2 to 4 things over time in one chart, to see how they move together. It has no source of its own but series: a list, each with title, as (bars, line, area), a source with its fields (platform, data, prepared or function), and optionally axis (\"right\" for a second scale, when the two are of different sizes), format, and for bars stack (true: on top of the other stacked bars instead of beside them).",
  "A widget of the type status is a list of things and the state each is in (services, regions, jobs): layout list (each with its state at the end) or tiles (coloured tiles, read from across a room). The state is any text the app chooses (ok, degraded, Major Outage). Its colour comes from its tone: the usual words are known (ok, up, operational: good; degraded, slow, maintenance: warning; down, failed, outage: bad), and states says what the app's own words mean, e.g. states: { \"Rebuilding\": \"warning\" } (good, warning, bad, neutral). It reads from prepared (key: rows of SashiDoDashboardStat with label and status, and optionally value as the place in the list; the newest row of a label counts), from function (answers { items: [{ label, status }] }) or from data (className, labelField, statusField, optionally where: one object per thing, at most 50 shown).",
  "A plain number can carry a word: unit, e.g. apps or req/s (12 characters at most). Money (any currency by its three letters: EUR, USD, GBP, BGN), percent, duration and bytes (shown as KB, MB, GB by size) have their own.",
  "A number or a gauge can warn by itself: levels: { warning: a number, bad: a number, direction: \"above\" (too much is the trouble: errors, memory; the default) or \"below\" (too little is: stock, sign-ups) }. A number of the sources platform and prepared can show how it moved lately as a small line in its tile: trend: true (prepared: the key needs rows with a time).",
  "A widget of the type groups shows 2 to 4 values for every label as bars: series is a list, each with title and a source that answers values by label (data with groupBy, prepared, or function); layout is side (beside each other: spend against revenue by channel), stacked (on top of each other) or share (each label as 100%: visits by device for each quarter).",
  "A widget of the type map shows values by country on a world map: it takes the same sources as rows (data with groupBy, prepared, function), and each label is a country, by its two letters (BG, US) or its English name. A label that is not a country is counted beside the map and not drawn.",
  "A widget of the source prepared can be live: live: true. Then the dashboard looks at it every 2 seconds while someone watches, so a number a save trigger changes moves on the screen at once. It costs the app nothing: prepared numbers are read from the app's database, not through its Parse Server. At most 8 live widgets on a dashboard; other sources cannot be live.",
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
      "To make one: find out what the person wants to watch (the skill \"dashboards\" says how to propose some from the app's classes and cloud code), then save_board.",
    ].join("\n");
  }
  const out = [`The dashboards of "${appName}" (${list.dashboards.length} of at most ${list.limits.maxDashboards}):`];
  list.dashboards.forEach((one) => {
    const state = !one.version ? ", a draft that was not kept yet" : `, version ${one.version}${one.hasDraft ? ", with a draft that waits for the person" : ""}`;
    out.push(`- [${one.id}] ${one.title}: ${one.widgets} widgets${state} (${[by(one.changedBy), day(one.updatedAt)].filter(Boolean).join(", ")})`);
  });
  out.push("", "They are listed in the order of their tabs; arrange_boards changes it when the person asks.", "get_board shows one with its description and what each widget shows now.");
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
  if (values.items) {
    const shown = values.items.slice(0, 8).map((item) => `${item.label} ${item.status} (${item.tone})`);
    return `${values.items.length} things: ${shown.join(", ")}${values.items.length > 8 ? ", ..." : ""}`;
  }
  if (values.series) {
    // a combo or groups: each of its series, or why it has nothing
    return values.series
      .map((one, index) => {
        if (one.error) {
          return `series ${index + 1} NOTHING TO SHOW: ${one.error}`;
        }
        return one.rows ? `series ${index + 1}: ${one.rows.length} labels` : `series ${index + 1}: ${(one.points || []).length} points`;
      })
      .join("; ");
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
    const one = values.together;
    const each = one
      ? `, each the ${one.take} of ${one.seconds / 60} minutes${one.chosen ? "" : " (more readings than fit and the widget does not say how: ask the person, then set every and take)"}`
      : "";
    return `${points.length} points${unit}, last ${all[all.length - 1]}, highest ${Math.max(...all)}${each}`;
  }
  return "no numbers";
}

/** What each widget shows right now: the check that a dashboard says what was meant */
/** The description to read and to change: the draft when there is one, else what was kept */
export const workingOf = (dashboard: Dashboard) => (dashboard.draft ? dashboard.draft.definition : dashboard.definition) || { title: dashboard.title, refresh: 60, timezone: "UTC", widgets: [] };

/** What a person does with a draft, and that only they can */
export function draftNote(dashboard: Dashboard): string {
  const next = (dashboard.version || 0) + 1;
  return dashboard.version
    ? `It is a DRAFT of version ${next}. The dashboard and its TVs still show version ${dashboard.version}. The person looks at the draft under Metrics > Dashboards and presses "Keep as version ${next}", or Discard, which leaves the dashboard as it was. You cannot keep it or discard it for them: tell them it is there.`
    : `It is a DRAFT: nothing was kept yet. The person looks at it under Metrics > Dashboards and presses "Keep as version 1", or Discard, which deletes it. A TV can show it only after it is kept. You cannot keep it for them: tell them it is there.`;
}

export function describeValues(dashboard: Dashboard, values: DashboardValues): string {
  const lines = workingOf(dashboard).widgets.map((widget) => {
    const found = values.widgets.find((one) => one && one.id === widget.id);
    return `- [${widget.id}] ${widget.title}: ${numbers(found)}`;
  });
  const broken = values.widgets.filter((one) => one && (one.error || (one.series || []).some((series) => series.error))).length;
  const tail = broken
    ? `${broken} of ${lines.length} widgets have nothing to show. Each says why: fix the source it names, or tell the person what the app has to prepare first.`
    : "Every widget has numbers. Check that they are the numbers the person meant.";
  return [dashboard.draft ? "What the draft shows now:" : "What it shows now:", ...lines, "", tail].join("\n");
}

/** One dashboard: its description as it is kept, ready to be changed and saved again */
export function describeDashboard(appName: string, dashboard: Dashboard, values?: DashboardValues): string {
  const out = [
    `Dashboard "${dashboard.title}" [${dashboard.id}] of "${appName}", made by ${by(dashboard.by) || "someone"} on ${day(dashboard.createdAt)}, last changed ${day(dashboard.updatedAt)}.`,
    dashboard.draft ? draftNote(dashboard) : `It shows version ${dashboard.version}; it has no draft.`,
    "",
    dashboard.draft
      ? "The description of the draft (send it back whole to save_board with dashboardId to change the draft):"
      : "Its description (send it back whole to save_board with dashboardId to change it: that writes a draft):",
    JSON.stringify(workingOf(dashboard), null, 2),
  ];
  if (values) {
    out.push("", describeValues(dashboard, values));
  }
  return out.join("\n");
}

export function registerDashboardTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "list_boards",
    "The dashboards of an app: what its people asked to watch (sign-ups, orders, how the server is doing), drawn in the SashiDo dashboard and on TVs. Read this before making one, so that you change the one that exists instead of making a second.",
    { appObjectId },
    async (args) => {
      const [list, name] = await Promise.all([ctx.sashido().listDashboards(args.appObjectId), ctx.appName(args.appObjectId)]);
      return text(describeDashboards(name, list));
    },
  );

  server.tool(
    "get_board",
    "One dashboard: its description (the widgets and where each gets its numbers), what each widget shows right now, and whether it has a draft that waits for the person. Use it before changing a dashboard, and after saving one to see that every widget has numbers.",
    { appObjectId, dashboardId: z.string().describe("The dashboard, by the id in square brackets in list_boards") },
    async (args) => {
      const [dashboard, name] = await Promise.all([ctx.sashido().getDashboard(args.appObjectId, args.dashboardId), ctx.appName(args.appObjectId)]);
      // the numbers of what is described: the draft when there is one
      const values = await ctx.sashido().getDashboardValues(args.appObjectId, args.dashboardId, !!dashboard.draft);
      return text(describeDashboard(name, dashboard, values));
    },
  );

  server.tool(
    "save_board",
    [
      "Write a DRAFT of a new dashboard, or of a change to one (give dashboardId and the WHOLE description: what you leave out is gone). A draft changes nothing that is shown: the person looks at it under Metrics > Dashboards and keeps it, which makes it the next version and what the TVs show, or discards it. Only the person keeps or discards; saving again replaces the draft. You answer with what each widget of the draft shows now: a widget that has nothing to show says why.",
      "A dashboard is a description, not code. " + WIDGET_FORMAT,
      "Linking a TV is done by the person in the dashboard (\"Show on a TV\"); you cannot do it for them.",
    ].join("\n\n"),
    {
      appObjectId,
      dashboardId: z.string().optional().describe("Leave out to make a new dashboard; give it to replace that dashboard's description"),
      title: z.string().describe("What the dashboard is called, e.g. \"Office TV\""),
      refresh: z.number().int().optional().describe("Seconds between two refreshes on a screen, 30 to 3600 (default 60)"),
      timezone: z.string().optional().describe("Where \"today\" begins for the people who watch it, e.g. Europe/Sofia (default UTC)"),
      marks: z
        .array(z.object({ at: z.string().describe("A date or a time, e.g. 2026-12-03 or 2026-12-03T14:00:00Z"), label: z.string().describe("What happened, at most 40 characters") }))
        .optional()
        .describe("Moments marked on every chart over time, at most 30: a launch, a campaign, a price change. Only what the person told you happened, with the date they gave."),
      deploys: z.boolean().optional().describe("true: also mark when the app's code was deployed, so a change in a number can be read against a deploy"),
      widgets: z.array(z.record(z.string(), z.unknown())).describe("1 to 24 widgets, in the order they are shown"),
    },
    async (args) => {
      const body = { title: args.title, refresh: args.refresh, timezone: args.timezone, marks: args.marks, deploys: args.deploys, widgets: args.widgets };
      const saved = args.dashboardId
        ? await ctx.sashido().changeDashboard(args.appObjectId, args.dashboardId, body)
        : await ctx.sashido().createDashboard(args.appObjectId, body);
      const values = await ctx.sashido().getDashboardValues(args.appObjectId, saved.id, true);
      const draft = workingOf(saved);
      return text(
        [
          `Draft saved: "${draft.title}" [${saved.id}], ${draft.widgets.length} widgets.`,
          draftNote(saved),
          "",
          describeValues(saved, values),
        ].join("\n"),
      );
    },
  );

  server.tool(
    "arrange_boards",
    "Put the dashboards of an app in the order the person wants: the order of their tabs in the SashiDo dashboard. Give the id of every dashboard of the app, each once, the first one first (list_boards shows them in the order they are in now). Only when the person asked for another order; they can also drag a tab themselves. It changes no dashboard, and it needs nobody to keep it.",
    {
      appObjectId,
      dashboardIds: z.array(z.string()).min(1).max(40).describe("Every dashboard of the app by its id (in square brackets in list_boards), in the order wanted"),
    },
    async (args) => {
      const [list, name] = await Promise.all([ctx.sashido().arrangeDashboards(args.appObjectId, args.dashboardIds), ctx.appName(args.appObjectId)]);
      return text(["Done: the dashboards are in this order now.", "", describeDashboards(name, list)].join("\n"));
    },
  );

  server.tool(
    "delete_board",
    "Delete a dashboard with all its versions. The TVs linked to it stop showing it. Only when the person asked for it: it cannot be brought back. To undo a change, do not delete: the person discards the draft, or brings an earlier version back, in the dashboard.",
    { appObjectId, dashboardId: z.string().describe("The dashboard, by the id in square brackets in list_boards") },
    async (args) => {
      await ctx.sashido().deleteDashboard(args.appObjectId, args.dashboardId);
      return text("Deleted. The screens that showed it show nothing now.");
    },
  );
}
