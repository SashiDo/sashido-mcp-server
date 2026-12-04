import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { FakeApi, startFakeApi, token } from "./fakeApi.js";
import { describeRequest, pickApp } from "../src/tools/requests/index.js";

let api: FakeApi;
let server: Server;
let base: string;

// a token made with no app: it asks the person for each one
const ASKING = token(41);
const NO_SCOPE = token(42);
// let into one app already
const IN_MENU = token(43);

const APPS = [
  { objectId: "app1", name: "Shop", allowed: false },
  { objectId: "app2", name: "Menu", allowed: true },
  { objectId: "app3", name: "Twin", allowed: false },
  { objectId: "app4", name: "Twin", allowed: false },
];
const request = (fields: Record<string, unknown>) => ({
  id: "req1",
  kind: "app_access",
  state: "waiting",
  app: { objectId: "app1", name: "Shop" },
  expiresAt: "2026-12-04T20:00:00.000Z",
  next: "Waits for the person: they allow it in the SashiDo Dashboard.",
  ...fields,
});

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(ASKING, { scopes: ["account:read", "apps:read", "data:read"], appIds: [] });
  api.tokens.set(NO_SCOPE, { scopes: ["account:read"], appIds: [] });
  api.tokens.set(IN_MENU, { scopes: ["account:read", "apps:read"], appIds: ["app2"] });
  api.answers.set("GET /requests/apps", { data: APPS });
  // what the token itself reaches
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app2", name: "Menu" }] } } });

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
const call = async (name: string, args: Record<string, unknown>, auth = ASKING) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
const last = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

describe("asking the person", () => {
  it("is offered with apps:read, also to a token that reaches no app yet", async () => {
    const names = await toolNames(ASKING);
    expect(names).toEqual(expect.arrayContaining(["request_app_access", "request_secret", "get_request"]));
    const without = await toolNames(NO_SCOPE);
    ["request_app_access", "request_secret", "get_request"].forEach((name) => expect(without).not.toContain(name));
  });

  it("lists the person's apps when none is named", async () => {
    const out = await call("request_app_access", {});
    expect(out.content[0]!.text).toContain("- Shop (app1): not allowed yet");
    expect(out.content[0]!.text).toContain("- Menu (app2): you work in it");
  });

  it("asks for the app the person named, by name, and says where they answer", async () => {
    api.answers.set("POST /requests", { data: request({}) });
    const out = await call("request_app_access", { app: "shop", why: "to add the menu" });
    expect(last("POST", "/requests")!.body).toEqual({ kind: "app_access", appObjectId: "app1", why: "to add the menu" });
    const said = out.content[0]!.text;
    expect(said).toContain('Access to "Shop" (app1): waiting.');
    expect(said).toContain("Coding with AI");
    expect(said).toContain("Request: req1");
  });

  it("never picks an app: an unknown or a doubled name is given back to the person", async () => {
    const before = api.requests.length;
    const unknown = await call("request_app_access", { app: "Sho" });
    expect(unknown.isError).toBe(true);
    expect(unknown.content[0]!.text).toContain("never pick one yourself");
    const twins = await call("request_app_access", { app: "Twin" });
    expect(twins.content[0]!.text).toContain("app3, app4");
    expect(api.requests.slice(before).some((r) => r.method === "POST")).toBe(false);
  });

  it("does not ask for an app it already works in", async () => {
    const before = api.requests.length;
    const out = await call("request_app_access", { app: "Menu" });
    expect(out.content[0]!.text).toContain("nothing to ask for");
    expect(api.requests.slice(before).some((r) => r.method === "POST")).toBe(false);
  });

  it("asks for a secret by name and reason, never by value", async () => {
    api.answers.set("POST /requests", {
      data: request({ id: "req2", kind: "secret", name: "MAIL_API_KEY", next: "Waits for the person: they type the value." }),
    });
    const out = await call("request_secret", { appObjectId: "app2", name: "MAIL_API_KEY", why: "to send the welcome email" }, IN_MENU);
    // in an app the token does not reach, the connection refuses before the API is asked
    const elsewhere = await call("request_secret", { appObjectId: "app1", name: "A_KEY", why: "x" }, IN_MENU);
    expect(elsewhere.isError).toBe(true);
    expect(elsewhere.content[0]!.text).toContain("request_app_access");
    expect(last("POST", "/requests")!.body).toEqual({
      kind: "secret",
      appObjectId: "app2",
      name: "MAIL_API_KEY",
      why: "to send the welcome email",
    });
    expect(out.content[0]!.text).toContain("Secret MAIL_API_KEY");
    const tools = (await rpc("tools/list", {}, ASKING)).result.tools as Array<{ name: string; inputSchema: { properties: object } }>;
    const schema = tools.find((t) => t.name === "request_secret")!.inputSchema.properties;
    expect(Object.keys(schema).sort()).toEqual(["appObjectId", "name", "why"]);
  });

  it("tells how a request stands, in the API's words", async () => {
    api.answers.set("GET /requests/req1", {
      data: request({ state: "denied", next: "The person said no. Do not ask again unless they tell you to." }),
    });
    const out = await call("get_request", { requestId: "req1" });
    expect(out.content[0]!.text).toContain("denied");
    expect(out.content[0]!.text).toContain("Do not ask again");
  });
});

describe("a request to commit and deploy code", () => {
  it("names the operation to follow once the person saved it", async () => {
    api.answers.set("GET /requests/req9", {
      data: request({
        id: "req9",
        kind: "publish",
        state: "approved",
        change: { version: 4, files: ["cloud/main.js", "public/index.html"], deletes: [], operationId: "op77" },
        next: "The person saved it: the commit is on its way.",
      }),
    });
    const text = (await call("get_request", { requestId: "req9" })).content[0]!.text;
    expect(text).toContain("Commit & Deploy of draft version 4");
    expect(text).toContain("2 written, 0 removed");
    expect(text).toContain("approved");
    expect(text).toContain("op77");
    expect(text).toContain("wait_for_code");
  });
});

describe("the words of a request", () => {
  it("say where the person answers only while it waits", () => {
    expect(describeRequest(request({}) as never)).toContain("Where the person answers");
    expect(describeRequest(request({ state: "approved", next: "The person allowed it." }) as never)).not.toContain(
      "Where the person answers",
    );
  });

  it("find an app by id or by its one name", () => {
    expect(pickApp(APPS, "app3").objectId).toBe("app3");
    expect(pickApp(APPS, " MENU ").objectId).toBe("app2");
    expect(() => pickApp(APPS, "Twin")).toThrow(/Several apps/);
    expect(() => pickApp([], "Shop")).toThrow(/none/);
  });
});
