import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { FakeApi, startFakeApi, token } from "./fakeApi.js";

// A request to SashiDo support, about an app or about none, and create_app
// in the two regions of the dashboard (the others: a dedicated setup on request).

let api: FakeApi;
let server: Server;
let base: string;

const SUPPORT = token(31);
const READER = token(32);

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(SUPPORT, { scopes: ["account:read", "apps:read", "apps:write", "support:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app1", name: "Shop" }] } } });
  api.answers.set("POST /apps/app1/support", { data: { ticketId: "4711", answerTo: "you@example.com" } });
  api.answers.set("POST /support", { data: { ticketId: "4712", answerTo: "you@example.com" } });
  api.answers.set("POST /apps", { objectId: "new1", name: "Shop EU", region: "1-eu" });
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
const toolNames = async (auth: string) =>
  ((await rpc("tools/list", {}, auth)).result.tools as Array<{ name: string }>).map((t) => t.name);
const call = async (name: string, args: Record<string, unknown>, auth = SUPPORT) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as { content: Array<{ text: string }> };
const sent = (method: string, path: string) => api.requests.filter((r) => r.method === method && r.path === path);

const REGION = {
  subject: "An app in Japan, as a dedicated setup",
  message: "We need an app in Japan for our users there. The dashboard says the region is on request. What does it take?",
  kind: "other",
};

describe("contact_support", () => {
  it("is there for a token with support:write only", async () => {
    expect(await toolNames(SUPPORT)).toContain("contact_support");
    expect(await toolNames(READER)).not.toContain("contact_support");
  });

  it("sends nothing until the person said yes, and gives the text back", async () => {
    const before = sent("POST", "/support").length;
    const text = (await call("contact_support", REGION)).content[0]!.text;
    expect(text).toMatch(/^Not sent\./);
    expect(text).toContain(REGION.subject);
    expect(sent("POST", "/support").length).toBe(before);
  });

  it("sends a request about no app to POST /support", async () => {
    const text = (await call("contact_support", { ...REGION, confirmed: true })).content[0]!.text;
    expect(text).toContain("4712");
    expect(sent("POST", "/support").pop()?.body).toEqual({ kind: "other", subject: REGION.subject, message: REGION.message });
  });

  it("shows the debug information before sending, and sends it in its parts with what it runs as", async () => {
    const debug = {
      happened: "Saving an Order answers 500 since the deploy.",
      since: "2026-12-15 09:40 UTC, after deployment 41",
      errors: ["Error 141: Cannot read property 'id' of undefined"],
      checked: ["get_error_logs: 14 errors since 09:40, all in cloud/orders.js"],
      logs: "09:40:12 error Cannot read property 'id' of undefined at cloud/orders.js:40",
    };
    const shown = (await call("contact_support", { ...REGION, debug })).content[0]!.text;
    expect(shown).toContain("Debug information (sent with the request)");
    expect(shown).toContain("What happens: Saving an Order answers 500");
    expect(shown).toContain("  - Error 141");
    expect(shown).toContain("Log lines:\n09:40:12");
    expect(shown).toMatch(/Sent with: SashiDo MCP server \d/);
    await call("contact_support", { ...REGION, debug, confirmed: true });
    const body = sent("POST", "/support").pop()?.body as { debug: Record<string, unknown> };
    expect(body.debug).toMatchObject(debug);
    expect(String(body.debug["client"])).toMatch(/^SashiDo MCP server \d/);
    // nothing found: no empty section is sent
    await call("contact_support", { ...REGION, debug: { steps: [] }, confirmed: true });
    expect((sent("POST", "/support").pop()?.body as Record<string, unknown>)["debug"]).toBeUndefined();
  });

  it("sends a request about an app to its own address, by name too", async () => {
    const text = (await call("contact_support", {
      appObjectId: "Shop",
      subject: "Saving an order fails since yesterday",
      message: "Every save of an Order answers 141 since yesterday 14:00 UTC. The logs show a timeout in beforeSave.",
      confirmed: true,
    })).content[0]!.text;
    expect(text).toContain("4711");
    expect(sent("POST", "/apps/app1/support").length).toBe(1);
  });
});

describe("create_app regions", () => {
  it("creates in Europe or North America", async () => {
    await call("create_app", { name: "Shop EU", region: "eu" });
    expect(sent("POST", "/apps").pop()?.body).toMatchObject({ name: "Shop EU", region: "1-eu" });
  });

  it("explains that another region is on request, and creates nothing", async () => {
    const before = sent("POST", "/apps").length;
    for (const region of ["jp", "au", "1-jp", "asia"]) {
      const text = (await call("create_app", { name: "Shop JP", region })).content[0]!.text;
      expect(text).toMatch(/^Not created/);
      expect(text).toMatch(/dedicated setup/);
      expect(text).toMatch(/contact_support/);
    }
    expect(sent("POST", "/apps").length).toBe(before);
  });
});
