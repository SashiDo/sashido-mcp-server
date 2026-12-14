import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { FakeApi, startFakeApi, token } from "./fakeApi.js";

// The routes, bodies and answers are the ones of the API's indexes
// (sashido-api src/controllers/indexesController.ts) and of its field
// settings where the app's server checks a field
// (src/controllers/fieldsController.ts).

let api: FakeApi;
let server: Server;
let base: string;

const WRITER = token(41);
const READER = token(42);
const INDEXES = "/apps/app1/indexes/Order";
const NEXT = "Waits for the person: no index was made. They see what would be built and agree in the SashiDo Dashboard.";

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(WRITER, { scopes: ["account:read", "apps:read", "data:read", "data:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app1", name: "Shop" }] } } });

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
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${auth}` },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  return res.json();
};
const toolNames = async (auth: string) => ((await rpc("tools/list", {}, auth)).result.tools as Array<{ name: string }>).map((t) => t.name);
const call = async (name: string, args: Record<string, unknown>, auth = WRITER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as { isError?: boolean; content: Array<{ text: string }> };
const lastRequest = (method: string, path: string) => [...api.requests].reverse().find((r) => r.method === method && r.path === path);

const FIELDS = [{ field: "customer" }, { field: "createdAt", order: "desc" }];

describe("index tools", () => {
  it("shows looking and checking with apps:read, making and removing with data:write", async () => {
    expect(await toolNames(WRITER)).toEqual(expect.arrayContaining(["list_indexes", "check_index", "create_index", "delete_index"]));
    const reader = (await toolNames(READER)).filter((n) => /index/.test(n));
    expect(reader.sort()).toEqual(["check_index", "list_indexes"]);
  });

  it("lists a class's indexes with what is built or waits, and which can be removed", async () => {
    api.answers.set(`GET ${INDEXES}`, {
      data: {
        className: "Order", rows: 2000000, dataSize: 540000000, busy: true, left: 9,
        indexes: [
          { name: "_id_", fields: [{ field: "objectId", order: "asc" }], madeHere: false, size: 72000000 },
          { name: "dashboard__created_at_-1", fields: [{ field: "createdAt", order: "desc" }], madeHere: true, size: 7200000 },
        ],
        building: [{ id: "j1", name: "dashboard_status_1", fields: [{ field: "status", order: "asc" }], since: "2026-12-14T10:00:00.000Z", state: "scheduled", ahead: 2 }],
      },
    });
    const text = (await call("list_indexes", { appObjectId: "app1", className: "Order" }, READER)).content[0].text;
    expect(text).toContain("Order: 2,000,000 rows, 2 indexes");
    expect(text).toContain("createdAt (desc)");
    expect(text).toContain("delete_index removes it");
    expect(text).toContain("scheduled, 2 builds ahead of it");
    expect(text).toContain("would wait its turn");
  });

  it("check_index says what the API said and that nothing was built", async () => {
    api.answers.set(`POST ${INDEXES}/check`, {
      data: {
        className: "Order", name: "dashboard__p_customer_1__created_at_-1", fields: [{ field: "customer", order: "asc" }, { field: "createdAt", order: "desc" }],
        would: "make", rows: 2000000, indexes: 2, buildSeconds: 13, sizeFrom: 8000000, sizeTo: 44000000, busy: false, sampled: 500,
        sample: [{ field: "customer", values: 480, empty: 0 }, { field: "createdAt", values: 500, empty: 0 }],
        notes: ["It would build an index on customer, then createdAt, reading all 2,000,000 rows: about 15 seconds, in the background."],
      },
    });
    const text = (await call("check_index", { appObjectId: "app1", className: "Order", fields: FIELDS }, READER)).content[0].text;
    expect(text).toContain("It would build an index on customer, then createdAt");
    expect(text).toContain("customer has 480 different values");
    expect(text).toContain("Nothing was built. create_index asks for it.");
    expect(lastRequest("POST", `${INDEXES}/check`)!.body).toEqual({ fields: FIELDS });
  });

  it("create_index sends the reason, and says so when the index waits for the person", async () => {
    api.answers.set(`POST ${INDEXES}`, {
      data: { className: "Order", name: "dashboard__p_customer_1__created_at_-1", fields: [{ field: "customer", order: "asc" }, { field: "createdAt", order: "desc" }], state: "asked", requestId: "r9", next: NEXT },
    });
    const why = "The orders screen lists a customer's orders newest first (cloud/orders.js)";
    const text = (await call("create_index", { appObjectId: "app1", className: "Order", fields: FIELDS, why })).content[0].text;
    expect(text).toContain("Nothing was built");
    expect(text).toContain("waits for the person");
    expect(text).toContain("Request: r9 (get_request)");
    expect(lastRequest("POST", INDEXES)!.body).toEqual({ fields: FIELDS, why });
  });

  it("create_index tells each other outcome apart", async () => {
    const made = (state: string) => api.answers.set(`POST ${INDEXES}`, { data: { className: "Order", name: "dashboard_x", fields: [{ field: "status", order: "asc" }], state } });
    const say = async () => (await call("create_index", { appObjectId: "app1", className: "Order", fields: [{ field: "status" }], why: "a filter" })).content[0].text;
    made("ready");
    expect(await say()).toContain("Built: the index on status of Order");
    made("already");
    expect(await say()).toContain("is there already");
    made("scheduled");
    expect(await say()).toContain("waits its turn");
    made("held");
    expect(await say()).toContain("waits for SashiDo's team");
    made("building");
    expect(await say()).toContain("is building");
  });

  it("delete_index removes by name and says when there was nothing to remove", async () => {
    api.answers.set(`DELETE ${INDEXES}/dashboard_x`, { data: { className: "Order", name: "dashboard_x", removed: true } });
    expect((await call("delete_index", { appObjectId: "app1", className: "Order", name: "dashboard_x" })).content[0].text).toContain("Removed dashboard_x from Order");
    api.answers.set(`DELETE ${INDEXES}/dashboard_y`, { data: { className: "Order", name: "dashboard_y", removed: false } });
    expect((await call("delete_index", { appObjectId: "app1", className: "Order", name: "dashboard_y" })).content[0].text).toContain("nothing was removed");
  });
});

describe("a field the app's server checks", () => {
  const FIELD = "/apps/app1/fields/Order/status";
  const SETTING = { showAs: "select", options: [{ value: "new" }, { value: "paid" }] };

  it("set_field_type with enforce sends it with the reason, and says when it waits for the person", async () => {
    api.answers.set(`PUT ${FIELD}`, {
      data: { className: "Order", field: "status", setting: { className: "Order", field: "status", ...SETTING }, asked: { requestId: "r3", next: "Waits for the person: nothing changed." } },
    });
    const why = "The checkout writes only new and paid";
    const text = (await call("set_field_type", { appObjectId: "app1", className: "Order", field: "status", ...SETTING, enforce: true, why })).content[0].text;
    expect(text).toContain("Nothing changed");
    expect(text).toContain("Request: r3 (get_request)");
    expect(lastRequest("PUT", FIELD)!.body).toEqual({ ...SETTING, enforce: true, why });
  });

  it("says when the server checks the field, and when the rule is not in the app's database yet", async () => {
    const setting = { className: "Order", field: "status", ...SETTING, enforce: true };
    api.answers.set(`PUT ${FIELD}`, { data: { className: "Order", field: "status", setting, server: { rules: 1, version: 5, applied: true } } });
    const on = (await call("set_field_type", { appObjectId: "app1", className: "Order", field: "status", ...SETTING, enforce: true })).content[0].text;
    expect(on).toContain("the server refuses other values");
    expect(on).toContain("must use only what it takes");
    api.answers.set(`PUT ${FIELD}`, { data: { className: "Order", field: "status", setting, server: { rules: 1, version: 5, applied: false, error: "no answer" } } });
    const waits = (await call("set_field_type", { appObjectId: "app1", className: "Order", field: "status", ...SETTING, enforce: true })).content[0].text;
    expect(waits).toContain("does not check Order.status yet");
  });

  it("list_field_types marks the fields the server checks", async () => {
    api.answers.set("GET /apps/app1/fields", { data: { fields: [{ className: "Order", field: "status", ...SETTING, enforce: true }, { className: "Order", field: "email", showAs: "email" }] } });
    const text = (await call("list_field_types", { appObjectId: "app1" }, READER)).content[0].text;
    expect(text).toMatch(/Order\.status as Select.*the server refuses other values/);
    expect(text).not.toMatch(/Order\.email.*refuses/);
  });
});

describe("feedback passed on for the person", () => {
  const body = { kind: "wish", about: "mcp", text: "A tool that lists my scheduled jobs with their last run." };

  it("is not sent before the person read it and said yes", async () => {
    const before = api.requests.length;
    const text = (await call("send_feedback", body)).content[0].text;
    expect(text).toContain("Not sent yet");
    expect(text).toContain(body.text);
    expect(api.requests.slice(before).some((r) => r.path === "/feedback")).toBe(false);
  });

  it("sends their words, what it is about and whether we may write back", async () => {
    api.answers.set("POST /feedback", { data: { id: "f1" } });
    const text = (await call("send_feedback", { ...body, mayReply: true, confirmed: true })).content[0].text;
    expect(text).toContain("Sent to SashiDo's team (f1)");
    expect(text).toContain("is written to when it is planned or built");
    expect(lastRequest("POST", "/feedback")!.body).toEqual({ ...body, mayReply: true });
  });
});
