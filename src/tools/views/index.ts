import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { SavedView, ViewInput } from "../../client/views.js";

// Saved views of the Data browser: the tabs over a class's table in the
// dashboard. A view says which rows are shown (conditions), the sorting, the
// hidden columns and rules that colour rows. A view only reads: nothing in
// it changes the app's data. Personal (only the person) or team (everyone
// with access to the app).

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const CONSTRAINTS = [
  "exists", "dne", "eq", "neq", "lt", "lte", "gt", "gte", "starts", "ends", "before", "after",
  "containsString", "doesNotContainString", "containsNumber", "doesNotContainNumber",
  "containsAny", "doesNotContainAny", "containsAll", "containedIn",
  "keyExists", "keyDne", "keyEq", "keyNeq", "keyGt", "keyGte", "keyLt", "keyLte",
  "containsText", "withinLast", "olderThan",
] as const;
const COLOR_CONSTRAINTS = [
  "eq", "neq", "lt", "lte", "gt", "gte", "exists", "dne", "starts", "ends", "contains", "in", "between",
  "withinLast", "olderThan", "keyExists", "keyDne", "keyEq", "keyNeq", "keyGt", "keyLt",
] as const;
const RELATIVE_HELP = "withinLast / olderThan: a time back from now, {\"amount\":7,\"unit\":\"days\"} (units: minutes, hours, days, weeks), so the view stays current";
const COLORS = ["yellow", "red", "green", "blue", "purple", "gray"] as const;

const FILTERS = z
  .array(
    z.object({
      field: z.string().describe("A column of the class"),
      constraint: z.enum(CONSTRAINTS).describe(`eq/neq: equal or not; lt/lte/gt/gte: numbers; before/after: dates; starts/ends: text; exists/dne: set or not (no compareTo); containedIn/containsAll: compareTo is a JSON array as text, e.g. '[\"a\",\"b\"]'; containsText: text containing compareTo, capitals ignored; ${RELATIVE_HELP}`),
      compareTo: z
        .unknown()
        .optional()
        .describe("The value: a string, a number, true/false; a date as {\"__type\":\"Date\",\"iso\":\"2026-12-01T00:00:00.000Z\"}; a pointer as {\"__type\":\"Pointer\",\"className\":\"_User\",\"objectId\":\"...\"}"),
    }),
  )
  .max(10)
  .optional()
  .describe("Conditions, all must hold (up to 10)");

const COLOR_RULES = z
  .array(
    z.object({
      field: z.string(),
      key: z.string().optional().describe("For key constraints: the key inside an Object field, e.g. \"method\" of shipping"),
      constraint: z.enum(COLOR_CONSTRAINTS).describe(`eq/neq/lt/lte/gt/gte; starts/ends/contains: text; in: value is a list, e.g. [\"failed\",\"refunded\"]; between: value [low, high], numbers or dates, both included; ${RELATIVE_HELP}; key*: a key inside an Object field (set key); exists/dne/keyExists/keyDne take no value`),
      value: z.unknown().optional().describe("What the field is compared with (none for exists/dne/keyExists/keyDne)"),
      color: z.enum(COLORS),
    }),
  )
  .max(10)
  .optional()
  .describe("Rows coloured by the first rule that holds, e.g. total gt 1000 → yellow (up to 10)");

const LAYOUT = z
  .object({
    type: z.enum(["table", "kanban", "calendar"]),
    groupBy: z.string().optional().describe("kanban: a text or Yes/No field; a column for each of its values (up to 20), e.g. status"),
    dateField: z.string().optional().describe("calendar: a Date field, e.g. dueDate; rows on their day, a month at a time"),
    cardFields: z.array(z.string()).max(4).optional().describe("What each card shows under its name, up to 4 fields"),
    showEmpty: z.boolean().optional().describe("kanban: show the columns with no cards (default true)"),
  })
  .optional()
  .describe("How the view shows its rows: a table (default), a kanban (cards in a column for each value of groupBy; dragging a card changes the value, saved by the person) or a calendar (by dateField). E.g. a kanban of tasks by status, a calendar of bookings by startsAt");

const VIEW_SHAPE = {
  name: z.string().min(1).max(60).describe("The tab's name, e.g. \"Unpaid orders\""),
  visibility: z.enum(["personal", "team"]).optional().describe("personal: only the person (default); team: everyone with access to the app"),
  filters: FILTERS,
  sort: z.string().optional().describe("A column, with \"-\" first for newest/largest first, e.g. \"-createdAt\""),
  hidden: z.array(z.string()).max(200).optional().describe("Columns to leave out (objectId is always shown)"),
  colors: COLOR_RULES,
  layout: LAYOUT,
  isDefault: z.boolean().optional().describe("Opens first in its class for everyone (team views only)"),
};

function describeView(v: SavedView): string {
  const parts = [
    `${v.name}  (id ${v.id}, ${v.visibility === "team" ? "team" : "personal"}${v.isDefault ? ", opens first" : ""}${v.mine ? "" : `, by ${v.by.name || "someone else"}`}${v.canChange ? "" : ", read-only for you"})`,
  ];
  if (v.filters.length) {
    parts.push(`  where ${v.filters.map((f) => `${f.field} ${f.constraint}${f.compareTo === undefined ? "" : ` ${JSON.stringify(f.compareTo)}`}`).join(" and ")}`);
  }
  if (v.sort) {
    parts.push(`  sorted by ${v.sort}`);
  }
  if (v.hidden.length) {
    parts.push(`  hides ${v.hidden.join(", ")}`);
  }
  if (v.layout && v.layout.type !== "table") {
    parts.push(`  shown as ${v.layout.type === "kanban" ? `a kanban by ${v.layout.groupBy}` : `a calendar by ${v.layout.dateField}`}${v.layout.cardFields && v.layout.cardFields.length ? `, cards show ${v.layout.cardFields.join(", ")}` : ""}`);
  }
  if (v.colors.length) {
    parts.push(`  colours ${v.colors.map((c) => `${c.field}${c.key ? `.${c.key}` : ""} ${c.constraint}${c.value === undefined ? "" : ` ${JSON.stringify(c.value)}`} → ${c.color}`).join("; ")}`);
  }
  return parts.join("\n");
}

const defined = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as ViewInput;

export function registerViewTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "list_views",
    "The saved views of an app's Data browser (the tabs over a class's table in the dashboard): the team's and the person's own, with their conditions, sorting, hidden columns, colour rules and layout (table, kanban or calendar).",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().optional().describe("Only the views of this class"),
    },
    async (args) => {
      const { views } = await ctx.sashido().listViews(args.appObjectId, args.className);
      if (!views.length) {
        return text(`No saved views${args.className ? ` of ${args.className}` : ""}. save_view makes one.`);
      }
      return text(views.map(describeView).join("\n\n"));
    },
  );

  server.tool(
    "save_view",
    "Save a view of a class in the app's Data browser: it appears as a tab over the table in the dashboard. Use it when the person wants to keep looking at some rows (e.g. unpaid orders over $500, newest first, big ones in yellow; or tasks as a kanban by status, bookings as a calendar by date). It only reads: no data changes. Personal unless visibility is \"team\". Check the class's columns first (get_class) so the field names are right.",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().describe("The class the view shows, e.g. Order or _User"),
      ...VIEW_SHAPE,
    },
    async (args) => {
      const { appObjectId, ...view } = args;
      const saved = await ctx.sashido().createView(appObjectId, defined(view));
      return text(`Saved. The person sees it as a tab over ${saved.className} in the Data browser.\n\n${describeView(saved)}`);
    },
  );

  server.tool(
    "update_view",
    "Change a saved view: give only what changes (name, visibility, filters, sort, hidden, colors, layout, isDefault); the rest stays. layout { type: \"table\" } makes it a table again. A team view is changed by who made it or by the app's owner. A view stays in its class.",
    {
      appObjectId: z.string().describe("The application object ID"),
      viewId: z.string().describe("The view's id (list_views)"),
      ...VIEW_SHAPE,
      name: VIEW_SHAPE.name.optional(),
      sort: z.string().nullable().optional().describe("A column, \"-\" first for descending; null to drop the sorting"),
    },
    async (args) => {
      const { appObjectId, viewId, ...changes } = args;
      if (!Object.values(changes).some((v) => v !== undefined)) {
        return text("Error: nothing to change. Give at least one of name, visibility, filters, sort, hidden, colors, layout, isDefault.");
      }
      const saved = await ctx.sashido().changeView(appObjectId, viewId, defined(changes));
      return text(`Changed.\n\n${describeView(saved)}`);
    },
  );

  server.tool(
    "delete_view",
    "Delete a saved view (a tab of the Data browser). The rows stay as they are. A team view disappears for the whole team: say so and ask before deleting one.",
    {
      appObjectId: z.string().describe("The application object ID"),
      viewId: z.string().describe("The view's id (list_views)"),
    },
    async (args) => {
      await ctx.sashido().deleteView(args.appObjectId, args.viewId);
      return text("Deleted. The rows are as they were.");
    },
  );
}
