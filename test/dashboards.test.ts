import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { ErrorAnswer, FakeApi, startFakeApi, token } from "./fakeApi.js";
import { describeDashboards, describeValues } from "../src/tools/dashboards/index.js";

let api: FakeApi;
let server: Server;
let base: string;

const CODER = token(61);
const NO_APPS_SCOPE = token(62);

const WIDGETS = [
  { id: "w1", type: "number", title: "New users today", size: "medium", source: "data", className: "_User", measure: "count", dateField: "createdAt", period: "today", where: {} },
  { id: "w2", type: "line", title: "Engine memory", size: "medium", source: "platform", metric: "engine.memory", period: "24h" },
  { id: "w3", type: "rows", title: "Orders by status", size: "large", source: "prepared", key: "orders.by-status" },
];
const BOARD = {
  id: "d1",
  title: "Office TV",
  by: { name: "Ani", tokenName: "laptop", client: "Claude Desktop" },
  changedBy: { name: "Ani" },
  version: 2,
  hasDraft: false,
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-08T10:00:00.000Z",
  definition: { title: "Office TV", refresh: 60, timezone: "UTC", widgets: WIDGETS },
};
const VALUES = {
  id: "d1",
  title: "Office TV",
  refresh: 60,
  at: "2026-12-09T10:00:00.000Z",
  widgets: [
    { id: "w1", unit: "count", value: 312, previous: 286 },
    { id: "w2", unit: "bytes", points: [{ t: 1, v: 300 }, { t: 2, v: 466 }], limit: 512 },
    { id: "w3", error: "Nothing is kept under the key orders.by-status yet. The app writes it: a save trigger or a job that keeps SashiDoDashboardStat up to date." },
  ],
};
const LIST = {
  dashboards: [{ id: "d1", title: "Office TV", widgets: 3, version: 2, hasDraft: false, by: BOARD.by, changedBy: BOARD.changedBy, createdAt: BOARD.createdAt, updatedAt: BOARD.updatedAt }],
  limits: { maxDashboards: 20, maxWidgets: 24 },
};

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(CODER, { scopes: ["account:read", "apps:read", "code:write"], appIds: null });
  api.tokens.set(NO_APPS_SCOPE, { scopes: ["account:read"], appIds: null });
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app1", name: "Pawtrack" }] } } });
  api.answers.set("GET /apps/app1/dashboards", { data: LIST });
  api.answers.set("GET /apps/app1/dashboards/d1", { data: BOARD });
  api.answers.set("GET /apps/app1/dashboards/d1/values", { data: VALUES });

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
const tools = async (auth: string) => (await rpc("tools/list", {}, auth)).result.tools as Array<{ name: string; description: string }>;
const call = async (name: string, args: Record<string, unknown>, auth = CODER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
const last = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

const NAMES = ["list_dashboards", "get_dashboard", "save_dashboard", "arrange_dashboards", "delete_dashboard"];

describe("the dashboards of an app", () => {
  it("are offered with apps:read, and the format is told where it is needed", async () => {
    const offered = await tools(CODER);
    expect(offered.map((t) => t.name)).toEqual(expect.arrayContaining(NAMES));
    const without = (await tools(NO_APPS_SCOPE)).map((t) => t.name);
    NAMES.forEach((name) => expect(without).not.toContain(name));

    const save = offered.find((t) => t.name === "save_dashboard")!.description;
    ["platform", "data", "prepared", "function", "ratio", "SashiDoDashboardStat", "50,000", "_Session", "email", "gauge", "area", "pie", "donut", "max", "combo", "series", "stack", "status", "tiles", "states", "unit", "labelField", "levels", "trend", "groups", "share", "map", "country", "live"].forEach((word) =>
      expect(save).toContain(word),
    );
    expect(save).toContain("you cannot do it for them");
  });

  it("are listed with their ids, and an empty list says how to begin", async () => {
    const said = (await call("list_dashboards", { appObjectId: "app1" })).content[0]!.text;
    expect(said).toContain('The dashboards of "Pawtrack" (1 of at most 20)');
    expect(said).toContain("- [d1] Office TV: 3 widgets, version 2 (Ani, 2026-12-08)");
    expect(describeDashboards("Pawtrack", { dashboards: [], limits: LIST.limits })).toContain("has no dashboards yet");
  });

  it("one is read with its description and what each widget shows now", async () => {
    const said = (await call("get_dashboard", { appObjectId: "app1", dashboardId: "d1" })).content[0]!.text;
    expect(said).toContain('Dashboard "Office TV" [d1] of "Pawtrack", made by Claude Desktop on 2026-12-02');
    expect(said).toContain('"key": "orders.by-status"');
    expect(said).toContain("- [w1] New users today: 312 (the period before: 286)");
    expect(said).toContain("- [w2] Engine memory: 2 points bytes, last 466, highest 466");
    expect(said).toContain("- [w3] Orders by status: NOTHING TO SHOW: Nothing is kept under the key orders.by-status yet.");
    expect(said).toContain("1 of 3 widgets have nothing to show");
  });

  it("is made from a description, and answers with what it shows", async () => {
    api.answers.set("POST /apps/app1/dashboards", { data: { ...BOARD, version: 0, definition: null, hasDraft: true, draft: { definition: BOARD.definition, by: BOARD.by, at: BOARD.updatedAt } } });
    const widgets = [{ type: "number", title: "New users today", source: "data", className: "_User", period: "today" }];
    const out = await call("save_dashboard", { appObjectId: "app1", title: "Office TV", timezone: "Europe/Sofia", widgets });
    expect(last("POST", "/apps/app1/dashboards")!.body).toEqual({ title: "Office TV", timezone: "Europe/Sofia", widgets });
    // what happened, and deploys, go with the description
    await call("save_dashboard", { appObjectId: "app1", title: "Office TV", widgets, deploys: true, marks: [{ at: "2026-12-03", label: "Launched v2" }] });
    expect(last("POST", "/apps/app1/dashboards")!.body).toEqual({ title: "Office TV", deploys: true, marks: [{ at: "2026-12-03", label: "Launched v2" }], widgets });
    const said = out.content[0]!.text;
    expect(said).toContain('Draft saved: "Office TV" [d1], 3 widgets');
    expect(said).toContain("Metrics > Dashboards");
    // a new one: nothing was kept, the person keeps it as version 1
    expect(said).toContain('"Keep as version 1"');
    expect(said).toContain("You cannot keep it for them");
    expect(last("GET", "/apps/app1/dashboards/d1/values")!.query).toEqual({ draft: "true" });
    expect(said).toContain("NOTHING TO SHOW");
  });

  it("is changed by sending its whole description again", async () => {
    const tried = { ...BOARD.definition, title: "Launch week" };
    api.answers.set("PUT /apps/app1/dashboards/d1", { data: { ...BOARD, hasDraft: true, draft: { definition: tried, by: BOARD.by, at: BOARD.updatedAt } } });
    const out = await call("save_dashboard", { appObjectId: "app1", dashboardId: "d1", title: "Office TV", refresh: 120, widgets: WIDGETS });
    expect(last("PUT", "/apps/app1/dashboards/d1")!.body).toEqual({ title: "Office TV", refresh: 120, widgets: WIDGETS });
    const said = out.content[0]!.text;
    expect(said).toContain('Draft saved: "Launch week" [d1]');
    // what is shown did not change, and only the person keeps the draft
    expect(said).toContain("It is a DRAFT of version 3. The dashboard and its TVs still show version 2.");
    expect(said).toContain("What the draft shows now:");
  });

  it("a combo and groups say what each of their series has", () => {
    const board = { ...BOARD, definition: { ...BOARD.definition, widgets: [{ id: "c1", type: "combo", title: "Together", source: "combo" }, { id: "g1", type: "groups", title: "By channel", source: "groups" }] } };
    const said = describeValues(board as never, {
      ...VALUES,
      widgets: [
        { id: "c1", series: [{ id: "c1.1", points: [{ t: 1, v: 2 }, { t: 2, v: 3 }] }, { id: "c1.2", error: "Nothing is kept under the key x yet." }] },
        { id: "g1", series: [{ id: "g1.1", rows: [{ label: "Ads", value: 3 }] }, { id: "g1.2", rows: [] }] },
      ],
    } as never);
    expect(said).toContain("- [c1] Together: series 1: 2 points; series 2 NOTHING TO SHOW: Nothing is kept under the key x yet.");
    expect(said).toContain("- [g1] By channel: series 1: 1 labels; series 2: 0 labels");
  });

  it("what the API refuses is said as it said it", async () => {
    api.answers.set(
      "POST /apps/app1/dashboards",
      new ErrorAnswer(400, { code: 330, message: "Widget 1: _Session is never shown on a dashboard." }),
    );
    const out = await call("save_dashboard", {
      appObjectId: "app1",
      title: "x",
      widgets: [{ type: "bars", title: "x", source: "data", className: "_Session" }],
    });
    expect(out.isError).toBe(true);
    expect(out.content[0]!.text).toContain("_Session is never shown on a dashboard");
  });

  it("are put in the order the person asked for", async () => {
    api.answers.set("POST /apps/app1/dashboards/order", {
      data: {
        dashboards: [
          { id: "d2", title: "Sales", widgets: 3, version: 1, hasDraft: false, by: {}, changedBy: {}, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z" },
          { id: "d1", title: "Office TV", widgets: 2, version: 2, hasDraft: false, by: {}, changedBy: {}, createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-02T00:00:00.000Z" },
        ],
        limits: { maxDashboards: 20, maxWidgets: 24 },
      },
    });
    const out = await call("arrange_dashboards", { appObjectId: "app1", dashboardIds: ["d2", "d1"] });
    expect(last("POST", "/apps/app1/dashboards/order")!.body).toEqual({ ids: ["d2", "d1"] });
    const said = out.content[0]!.text;
    expect(said).toContain("in this order now");
    expect(said.indexOf("[d2] Sales")).toBeLessThan(said.indexOf("[d1] Office TV"));
  });

  it("is deleted when asked", async () => {
    api.answers.set("DELETE /apps/app1/dashboards/d1", { data: { deleted: true } });
    const out = await call("delete_dashboard", { appObjectId: "app1", dashboardId: "d1" });
    expect(last("DELETE", "/apps/app1/dashboards/d1")).toBeTruthy();
    expect(out.content[0]!.text).toContain("Deleted");
  });

  it("says that all is well when every widget has numbers", () => {
    const said = describeValues(BOARD, { ...VALUES, widgets: [VALUES.widgets[0]!, VALUES.widgets[1]!, { id: "w3", rows: [{ label: "paid", value: 7 }] }] });
    expect(said).toContain("- [w3] Orders by status: 1 rows: paid 7");
    expect(said).toContain("Every widget has numbers");
  });
});
