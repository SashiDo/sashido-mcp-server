import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { AppMetric, AppMetricsSummary } from "../../client/sashido.js";

// An app's daily numbers: requests, traffic, database and file storage.
// Where get_process_metrics says how the engines are doing, this says how
// much the app is used and how fast its data grows.

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

const UNITS = ["bytes", "KB", "MB", "GB", "TB"];

function amount(value: number, unit: string): string {
  if (unit !== "bytes") {
    return Math.round(value).toLocaleString("en-US");
  }
  let n = value;
  let i = 0;
  while (n >= 1024 && i < UNITS.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${i === 0 ? Math.round(n) : n.toFixed(n >= 100 ? 0 : 1)} ${UNITS[i]}`;
}

// "+38%" from the first day to the last; nothing when there is no start
function change(metric: AppMetric): string {
  if (!metric.first || metric.first === metric.latest) {
    return "";
  }
  const percent = Math.round(((metric.latest - metric.first) / metric.first) * 100);
  return percent === 0 ? "" : ` (${percent > 0 ? "+" : ""}${percent}% over the period)`;
}

function line(metric: AppMetric): string {
  const a = (value: number) => amount(value, metric.unit);
  if (metric.kind === "level") {
    return `- ${metric.what}: ${a(metric.latest)}${change(metric)}`;
  }
  const peak = metric.peakOn ? `, highest ${a(metric.peak)} on ${metric.peakOn}` : "";
  return `- ${metric.what}: ${a(metric.total)} in all, ${a(metric.latest)} on the last day${peak}`;
}

export function formatAppMetrics(appName: string, summary: AppMetricsSummary): string {
  if (!summary.days) {
    return `"${appName}" has no daily metrics yet. A new app has none at first.`;
  }
  const used = summary.metrics.filter((metric) => metric.peak > 0);
  const out = [`"${appName}", ${summary.from} to ${summary.to} (${summary.days} days with data):`, ""];
  out.push(...used.map(line));
  if (!used.length) {
    out.push("Every metric is zero in this period: the app was not used.");
  }
  out.push(
    "",
    "These are days in UTC. The last one can be today, still being counted, so a low last day is not a drop. For what the engines do right now use get_process_metrics.",
  );
  return out.join("\n");
}

export function registerUsageTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "get_app_metrics",
    "How much an app is used and how its data grows, day by day: API and cloud code requests, traffic, database size (data, indexes, objects, classes) and file storage. For each: the total or the current amount, the change over the period and the highest day. Use it for \"did traffic grow?\", \"when did the load start?\", \"how fast does the database grow?\", and beside get_process_metrics to tell more load from a fault in the code.",
    {
      appObjectId: z.string().describe("The application object ID or its name"),
      days: z.number().int().min(1).max(90).optional().describe("How many days back: 30 by default, 90 at most"),
    },
    async (args) => {
      const appObjectId = await ctx.resolveApp(args.appObjectId);
      const summary = await ctx.sashido().getAppMetricsSummary(appObjectId, args.days || 30);
      if (!summary) {
        return text("Daily metrics aren't available from the SashiDo API yet. get_process_metrics says how the engines are doing.");
      }
      return text(formatAppMetrics(await ctx.appName(appObjectId), summary));
    },
  );
}
