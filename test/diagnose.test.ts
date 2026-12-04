import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { FakeApi, startFakeApi, token } from "./fakeApi.js";
import { formatAppMetrics } from "../src/tools/metrics/usage.js";

let api: FakeApi;
let server: Server;
let base: string;

const HELPER = token(61);
const READER = token(62);

const metric = (fields: Record<string, unknown>) => ({
  name: "requests-api",
  what: "API requests a day",
  unit: "count",
  kind: "total",
  latest: 300,
  first: 100,
  total: 1300,
  peak: 900,
  peakOn: "2026-12-01",
  ...fields,
});
const SUMMARY = {
  days: 3,
  from: "2026-11-30",
  to: "2026-12-02",
  metrics: [
    metric({}),
    metric({ name: "database-storage", what: "Database storage", unit: "bytes", kind: "level", latest: 3 * 1024 * 1024, first: 1024 * 1024, total: 3 * 1024 * 1024, peak: 3 * 1024 * 1024 }),
    metric({ name: "files-count", what: "Files", kind: "level", latest: 0, first: 0, total: 0, peak: 0, peakOn: null }),
  ],
};
const REPORT = {
  appObjectId: "app1",
  subject: "Saving an order fails since yesterday",
  message: "Every save of an Order answers 141 since yesterday 14:00 UTC. The logs show a timeout in beforeSave.",
};

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(HELPER, { scopes: ["account:read", "apps:read", "support:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app1", name: "Menu" }] } } });
  api.answers.set("GET /apps/app1/metrics/summary", { data: SUMMARY });
  api.answers.set("POST /apps/app1/support", { data: { ticketId: "4711", answerTo: "ani@example.com" } });
  const { createHttpApp } = await import("../src/transports/http.js");
  server = await new Promise((resolve) => {
    const s = createHttpApp().listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
  await api.close();
});

const rpc = async (method: string, params: unknown, auth: string) => {
  const res = await fetch(`${base}/mcp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${auth}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res.json();
};
const toolNames = async (auth: string) =>
  ((await rpc("tools/list", {}, auth)).result.tools as Array<{ name: string }>).map((t) => t.name);
const call = async (name: string, args: Record<string, unknown>, auth = HELPER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
const sent = () => api.requests.filter((r) => r.method === "POST" && r.path === "/apps/app1/support");

describe("an app's daily metrics", () => {
  it("says totals for what happens in a day and the level for what stands, and leaves out what is zero", async () => {
    const said = (await call("get_app_metrics", { appObjectId: "app1" }, READER)).content[0]!.text;
    expect(said).toContain('"Menu", 2026-11-30 to 2026-12-02 (3 days with data):');
    expect(said).toContain("- API requests a day: 1,300 in all, 300 on the last day, highest 900 on 2026-12-01");
    expect(said).toContain("- Database storage: 3.0 MB (+200% over the period)");
    expect(said).not.toContain("Files");
    expect(said).toContain("a low last day is not a drop");
  });

  it("says so when there is nothing yet", () => {
    expect(formatAppMetrics("Menu", { days: 0, from: null, to: null, metrics: [] })).toContain("has no daily metrics yet");
  });
});

describe("a request to support", () => {
  it("is offered only to a token with support:write", async () => {
    expect(await toolNames(HELPER)).toContain("contact_support");
    expect(await toolNames(READER)).not.toContain("contact_support");
  });

  it("is not sent before the person said yes: the text comes back to be shown", async () => {
    const before = sent().length;
    const said = (await call("contact_support", REPORT)).content[0]!.text;
    expect(said).toContain("Not sent. Show the person this text");
    expect(said).toContain(`Subject: ${REPORT.subject}`);
    expect(sent().length).toBe(before);
  });

  it("is sent after the yes, and says where the answer comes", async () => {
    const said = (await call("contact_support", { ...REPORT, confirmed: true })).content[0]!.text;
    expect(sent().pop()!.body).toEqual({ kind: "bug", subject: REPORT.subject, message: REPORT.message });
    expect(said).toContain("request 4711");
    expect(said).toContain("ani@example.com");
  });
});
