import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { ErrorAnswer, FakeApi, startFakeApi, token } from "./fakeApi.js";

// Saved views of the Data browser through the MCP server: who sees the
// tools, what reaches the API, how a refusal reads.
let api: FakeApi;
let server: Server;
let base: string;

const WRITER = token(21);
const READER = token(22);

const SAVED = {
  id: "v1",
  className: "Order",
  name: "Unpaid over $500",
  visibility: "team",
  mine: true,
  canChange: true,
  isDefault: false,
  position: 1,
  filters: [
    { field: "status", constraint: "eq", compareTo: "unpaid" },
    { field: "total", constraint: "gt", compareTo: 500 },
  ],
  sort: "-total",
  hidden: ["note"],
  colors: [{ field: "total", constraint: "gt", value: 1000, color: "yellow" }],
  by: { name: "Ani", tokenName: "claude", client: "Claude Desktop" },
};

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(WRITER, { scopes: ["account:read", "apps:read", "data:read", "data:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.answers.set("GET /users/info", {
    data: { user: {}, products: { apps: [{ objectId: "app1", name: "Shop" }] } },
  });
  api.answers.set("GET /apps/app1/views", { data: { views: [SAVED], limits: { perClass: 30, perApp: 300 } } });
  api.answers.set("POST /apps/app1/views", { data: SAVED });
  api.answers.set("PATCH /apps/app1/views/v1", { data: { ...SAVED, name: "Unpaid" } });
  api.answers.set("DELETE /apps/app1/views/v1", { data: { id: "v1", deleted: true } });
  api.answers.set("GET /apps/app1/fields", {
    data: { fields: [
      { className: "Task", field: "status", showAs: "select", options: [{ value: "to do", color: "gray" }, { value: "done", color: "green" }] },
      { className: "Task", field: "budget", showAs: "currency", currency: "USD" },
    ] },
  });
  api.answers.set("PUT /apps/app1/fields/Task/status", {
    data: { className: "Task", field: "status", setting: { className: "Task", field: "status", showAs: "select", options: [{ value: "to do", color: "gray" }, { value: "done", color: "green" }] } },
  });
  api.answers.set("PUT /apps/app1/fields/Task/notes", { data: { className: "Task", field: "notes", setting: null } });
  api.answers.set(
    "PATCH /apps/app1/views/v2",
    new ErrorAnswer(403, { code: 330, message: "This team view was made by someone else: only they, or the app's owner, can change or delete it. Save your own copy instead." }),
  );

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

const call = async (name: string, args: Record<string, unknown>, auth = WRITER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };

const lastRequest = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

describe("views tools", () => {
  it("a token that only reads lists views and can't change them", async () => {
    const reader = await toolNames(READER);
    expect(reader).toContain("list_views");
    expect(reader).not.toContain("save_view");
    const writer = await toolNames(WRITER);
    expect(writer).toEqual(expect.arrayContaining(["list_views", "save_view", "update_view", "delete_view"]));
  });

  it("lists a class's views in words", async () => {
    const r = await call("list_views", { appObjectId: "app1", className: "Order" }, READER);
    expect(r.isError).toBeFalsy();
    const t = r.content[0].text;
    expect(t).toContain("Unpaid over $500  (id v1, team)");
    expect(t).toContain('where status eq "unpaid" and total gt 500');
    expect(t).toContain("sorted by -total");
    expect(t).toContain('colours total gt 1000 → yellow');
    expect(lastRequest("GET", "/apps/app1/views")).toBeTruthy();
  });

  it("saves a view with only what was given", async () => {
    const r = await call("save_view", {
      appObjectId: "app1",
      className: "Order",
      name: "Unpaid over $500",
      visibility: "team",
      filters: SAVED.filters,
      colors: SAVED.colors,
    });
    expect(r.isError).toBeFalsy();
    expect(r.content[0].text).toContain("tab over Order");
    const sent = lastRequest("POST", "/apps/app1/views");
    expect(sent?.body).toEqual({
      className: "Order",
      name: "Unpaid over $500",
      visibility: "team",
      filters: SAVED.filters,
      colors: SAVED.colors,
    });
  });

  it("refuses an unknown condition before it reaches the API", async () => {
    const before = api.requests.length;
    const r = await call("save_view", {
      appObjectId: "app1",
      className: "Order",
      name: "x",
      filters: [{ field: "status", constraint: "like", compareTo: "un%" }],
    });
    expect(r.isError).toBe(true);
    expect(api.requests.filter((q) => q.method === "POST").length).toBe(
      api.requests.slice(0, before).filter((q) => q.method === "POST").length,
    );
  });

  it("changes only what was given, and says why when it may not", async () => {
    const ok = await call("update_view", { appObjectId: "app1", viewId: "v1", name: "Unpaid" });
    expect(ok.content[0].text).toContain("Changed.");
    expect(lastRequest("PATCH", "/apps/app1/views/v1")?.body).toEqual({ name: "Unpaid" });
    const nothing = await call("update_view", { appObjectId: "app1", viewId: "v1" });
    expect(nothing.isError).toBe(true);
    const refused = await call("update_view", { appObjectId: "app1", viewId: "v2", name: "x" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0].text).toContain("made by someone else");
  });

  it("deletes a view", async () => {
    const r = await call("delete_view", { appObjectId: "app1", viewId: "v1" });
    expect(r.content[0].text).toContain("Deleted");
    expect(lastRequest("DELETE", "/apps/app1/views/v1")).toBeTruthy();
  });
});

describe("field type tools", () => {
  it("a reader lists field types and can't set them", async () => {
    const reader = await toolNames(READER);
    expect(reader).toContain("list_field_types");
    expect(reader).not.toContain("set_field_type");
    expect(await toolNames(WRITER)).toContain("set_field_type");
  });

  it("lists how fields are shown, in words", async () => {
    const r = await call("list_field_types", { appObjectId: "app1", className: "Task" }, READER);
    const t = r.content[0].text;
    expect(t).toContain("Task.status as Select: to do (gray), done (green)");
    expect(t).toContain("Task.budget as Currency in USD");
  });

  it("sets a Select with only what was given", async () => {
    const r = await call("set_field_type", {
      appObjectId: "app1", className: "Task", field: "status", showAs: "select",
      options: [{ value: "to do", color: "gray" }, { value: "done", color: "green" }],
    });
    expect(r.isError).toBeFalsy();
    expect(r.content[0].text).toContain("Done: Task.status as Select");
    expect(lastRequest("PUT", "/apps/app1/fields/Task/status")?.body).toEqual({
      showAs: "select", options: [{ value: "to do", color: "gray" }, { value: "done", color: "green" }],
    });
  });

  it("asks for a Select's options before calling the API, and goes back to the plain type", async () => {
    const before = api.requests.filter((q) => q.method === "PUT").length;
    const r = await call("set_field_type", { appObjectId: "app1", className: "Task", field: "status", showAs: "select" });
    expect(r.content[0].text).toContain("needs its options");
    expect(api.requests.filter((q) => q.method === "PUT").length).toBe(before);
    const back = await call("set_field_type", { appObjectId: "app1", className: "Task", field: "notes", showAs: "default" });
    expect(back.content[0].text).toContain("plain type again");
  });

  it("refuses a colour that isn't one", async () => {
    const r = await call("set_field_type", { appObjectId: "app1", className: "Task", field: "status", showAs: "select", options: [{ value: "a", color: "pink" }] });
    expect(r.isError).toBe(true);
  });
});
