import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { ClassIndexes, IndexCheck, IndexFieldInfo } from "../../client/indexes.js";

// The indexes of a class of the app's database. A query on a large class is
// fast only when an index covers what it filters and sorts by; without one
// the database reads every row. An index costs storage and a little on
// every write, and building one reads the whole class on a database cluster
// the app shares with others. So the way here is careful on purpose:
// look (list_indexes), see what making one would do (check_index), then ask
// for it (create_index). The platform builds one at a time, and in most
// apps the person agrees first.

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const FIELDS = z
  .array(
    z.object({
      field: z.string().describe("A field of the class by its Parse name, e.g. status, createdAt, owner (a pointer). Not objectId, which always has an index"),
      order: z.enum(["asc", "desc"]).optional().describe("asc (default), or desc for newest or highest first"),
    }),
  )
  .min(1)
  .max(3)
  .describe("One to three fields, and their order matters: first the fields the query filters by with equals, last the field it sorts by. E.g. a list of a user's orders, newest first: [{\"field\":\"owner\"},{\"field\":\"createdAt\",\"order\":\"desc\"}]");

const on = (fields: IndexFieldInfo[]) =>
  fields.map((f) => `${f.field}${f.order === "desc" ? " (desc)" : f.order === "asc" ? "" : ` (${f.order})`}`).join(", then ");

const mb = (bytes?: number) => {
  if (bytes === undefined) {
    return "";
  }
  const n = bytes / (1024 * 1024);
  return n < 1 ? "under 1 MB" : `${Math.round(n)} MB`;
};

function describeIndexes(info: ClassIndexes): string {
  const lines = [`${info.className}: ${info.rows.toLocaleString("en-US")} rows, ${info.indexes.length} index${info.indexes.length === 1 ? "" : "es"}`];
  for (const i of info.indexes) {
    lines.push(`  ${on(i.fields)}  (${i.name}${i.size !== undefined ? `, ${mb(i.size)}` : ""}${i.unique ? ", unique" : ""}${i.madeHere ? ", made through SashiDo: delete_index removes it" : ""})`);
  }
  for (const b of info.building) {
    const how = b.failed
      ? `not built: ${b.failed}`
      : b.state === "scheduled"
        ? `scheduled${b.ahead ? `, ${b.ahead} build${b.ahead === 1 ? "" : "s"} ahead of it` : ""}`
        : b.state === "held"
          ? "scheduled, waits for SashiDo's team (a very large class)"
          : "being built";
    lines.push(`  ${on(b.fields)}  (${how})`);
  }
  if (info.busy) {
    lines.push("The database cluster is building an index now: a new one would wait its turn.");
  }
  if (info.left === 0) {
    lines.push("No more indexes can be made here for this class: remove one that is not used first.");
  }
  return lines.join("\n");
}

function describeCheck(check: IndexCheck): string {
  const lines = [...check.notes];
  if (check.sampled) {
    lines.push(
      `In ${check.sampled} rows looked at: ${check.sample.map((s) => `${s.field} has ${s.values} different value${s.values === 1 ? "" : "s"}${s.empty ? `, empty in ${s.empty}` : ""}`).join("; ")}.`,
    );
  }
  lines.push(check.would === "make" ? "Nothing was built. create_index asks for it." : "Nothing was built, and nothing needs to be.");
  return lines.join("\n");
}

export function registerIndexTools(server: ToolServer, ctx: ToolContext) {
  server.tool(
    "list_indexes",
    "The indexes of a class of the app's database: the fields each is on, its size, the row count of the class, and any index being built or waiting. Use it before proposing an index (one that begins with the same fields may be there already), and when a query or a screen on a large class is slow. A query is fast when an index begins with the fields it filters by with equals and ends with the field it sorts by.",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().describe("The class, e.g. Order or _User"),
    },
    async (args) => text(describeIndexes(await ctx.sashido().listIndexes(args.appObjectId, args.className))),
  );

  server.tool(
    "check_index",
    "What making an index would do, without making it: whether one like it is there or covers it, about how long the build takes and how much storage it needs, whether the database is busy, and what a sample of the rows says of the fields (a field with two values narrows little on its own). It builds and changes nothing. Always call it before create_index, and tell the person what it says. To choose the fields, read the app's queries first (read_cloud_code, the client code in the project): an index is for a query that runs often on a class with many rows, not for every field.",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().describe("The class, e.g. Order"),
      fields: FIELDS,
    },
    async (args) => text(describeCheck(await ctx.sashido().checkIndex(args.appObjectId, args.className, args.fields))),
  );

  server.tool(
    "create_index",
    "Ask for an index on a class of the app's database. Call check_index first and tell the person what it would do. In most apps nothing is built until the person agrees in the SashiDo Dashboard (the answer then says so, with a request to follow with get_request); where they turned that off, the build goes into a queue: one index is built at a time for an app and for its database cluster, always in the background, and a very large class waits for SashiDo's team. Ask for one index at a time and only for a query you have seen in the code. Never make an index 'just in case': each one makes every write to the class slower.",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().describe("The class, e.g. Order"),
      fields: FIELDS,
      why: z.string().max(300).describe("The query this index is for, in a sentence the person will read, e.g. \"The orders screen lists a user's orders newest first (cloud/orders.js, line 40)\""),
    },
    async (args) => {
      const made = await ctx.sashido().createIndex(args.appObjectId, args.className, args.fields, args.why);
      const what = `the index on ${on(made.fields)} of ${made.className}`;
      switch (made.state) {
        case "asked":
          return text(`Nothing was built: ${what} waits for the person. ${made.next || ""}\nRequest: ${made.requestId} (get_request).`);
        case "already":
          return text(`An index on those fields is there already (${made.name}). Nothing was built.`);
        case "ready":
          return text(`Built: ${what} (${made.name}). Queries that filter and sort that way use it from now on.`);
        case "building":
          return text(`The database is building ${what}. It takes minutes on a large class; list_indexes shows when it is there. The person gets an email.`);
        case "held":
          return text(`Scheduled, and it waits for SashiDo's team: the class is very large, so they pick a quiet time to build ${what}. Tell the person; they get an email when it is ready. Do not ask again.`);
        default:
          return text(`Scheduled: ${what} waits its turn (one index is built at a time for an app and for its database cluster). list_indexes shows how it stands; the person gets an email when it is ready. Do not ask again.`);
      }
    },
  );

  server.tool(
    "delete_index",
    "Remove an index that was made through SashiDo (list_indexes marks them). Queries that used it get slow again, so remove one only when the person asked, or when it is clearly not used and they agreed. Indexes of Parse Server and of the app's own code are not removed here. In apps where the person agrees to index changes, they remove it themselves in the Dashboard: the answer says so.",
    {
      appObjectId: z.string().describe("The application object ID"),
      className: z.string().describe("The class, e.g. Order"),
      name: z.string().describe("The index's name, as list_indexes shows it (begins with dashboard_)"),
    },
    async (args) => {
      const out = await ctx.sashido().deleteIndex(args.appObjectId, args.className, args.name);
      return text(out.removed ? `Removed ${args.name} from ${args.className}.` : `${args.className} has no index ${args.name}; nothing was removed.`);
    },
  );
}
