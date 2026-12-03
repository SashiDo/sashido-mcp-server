import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { FakeApi, startFakeApi, token } from "./fakeApi.js";
import { describeMemory, memoryHint } from "../src/tools/memory/index.js";

let api: FakeApi;
let server: Server;
let base: string;

const CODER = token(51);
const NO_APPS_SCOPE = token(52);

const note = (fields: Record<string, unknown>) => ({
  id: "n1",
  kind: "fact",
  text: "Classes: Dish, Guest.",
  by: { name: "Ani", tokenName: "laptop", client: "Claude Desktop" },
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-03T10:00:00.000Z",
  ...fields,
});
const MEMORY = {
  notes: [
    note({ id: "r1", kind: "rule", text: "Only the owner changes a dish.", by: { name: "Ani" }, agreed: "dashboard" }),
    note({ id: "d1", kind: "decision", text: "Guests sign in by a link.", why: "they come once" }),
    note({}),
  ],
  rulesNeedMe: false,
  limits: { maxNotes: 200, maxTextLength: 600 },
};

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(CODER, { scopes: ["account:read", "apps:read", "code:write"], appIds: null });
  api.tokens.set(NO_APPS_SCOPE, { scopes: ["account:read"], appIds: null });
  api.answers.set("GET /users/info", { data: { user: {}, products: { apps: [{ objectId: "app1", name: "Menu" }] } } });
  api.answers.set("GET /apps/app1/memory", { data: MEMORY });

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
const call = async (name: string, args: Record<string, unknown>, auth = CODER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };
const last = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

describe("the memory of an app", () => {
  it("is offered with apps:read", async () => {
    expect(await toolNames(CODER)).toEqual(expect.arrayContaining(["get_app_memory", "remember", "revise_memory"]));
    const without = await toolNames(NO_APPS_SCOPE);
    ["get_app_memory", "remember", "revise_memory"].forEach((name) => expect(without).not.toContain(name));
  });

  it("is read rules first, each note with its id, its reason and who wrote it", async () => {
    const said = (await call("get_app_memory", { appObjectId: "app1" })).content[0]!.text;
    expect(said).toContain('The memory of "Menu" (3 of at most 200 notes)');
    expect(said.indexOf("Rules")).toBeLessThan(said.indexOf("Decisions"));
    expect(said.indexOf("Decisions")).toBeLessThan(said.indexOf("How the app is built"));
    expect(said).toContain("- [d1] Guests sign in by a link. Why: they come once (Claude Desktop, 2026-12-03)");
    expect(said).toContain("- [r1] Only the owner changes a dish. (Ani, 2026-12-03)");
    expect(said).toContain("Keep it true while you work");
  });

  it("remembers one thing and says so", async () => {
    api.answers.set("POST /apps/app1/memory", { data: { note: note({ id: "n9", text: "Email goes through Mailgun." }) } });
    const out = await call("remember", { appObjectId: "app1", kind: "fact", text: "Email goes through Mailgun.", why: "moved on 3 Dec" });
    expect(last("POST", "/apps/app1/memory")!.body).toEqual({ kind: "fact", text: "Email goes through Mailgun.", why: "moved on 3 Dec" });
    expect(out.content[0]!.text).toBe("Remembered: [n9] Email goes through Mailgun.");
  });

  it("passes on that a rule waits for the person, where the owner asked for that", async () => {
    api.answers.set("POST /apps/app1/memory", {
      data: { waiting: { requestId: "req7", next: "Waits for the person: they agree to it in the SashiDo Dashboard." } },
    });
    const out = await call("remember", { appObjectId: "app1", kind: "rule", text: "Prices are whole numbers.", agreed: true });
    expect(last("POST", "/apps/app1/memory")!.body).toEqual({ kind: "rule", text: "Prices are whole numbers.", agreed: true });
    expect(out.content[0]!.text).toContain("Not in the memory yet.");
    expect(out.content[0]!.text).toContain("Request: req7");
  });

  it("rewrites and retires a note", async () => {
    api.answers.set("PATCH /apps/app1/memory/n1", { data: { note: note({ text: "Classes: Dish, Guest, Favourite." }) } });
    const rewritten = await call("revise_memory", { appObjectId: "app1", noteId: "n1", text: "Classes: Dish, Guest, Favourite." });
    expect(last("PATCH", "/apps/app1/memory/n1")!.body).toEqual({ text: "Classes: Dish, Guest, Favourite." });
    expect(rewritten.content[0]!.text).toContain("Rewritten: [n1]");
    const retired = await call("revise_memory", { appObjectId: "app1", noteId: "n1", retire: true, reason: "said twice" });
    expect(last("PATCH", "/apps/app1/memory/n1")!.body).toEqual({ retire: true, reason: "said twice" });
    expect(retired.content[0]!.text).toContain("Retired");
  });

  it("is pointed to, with its rules, where work in an app starts", async () => {
    api.answers.set("GET /apps/app1/code", { data: { version: 0, files: [], deletes: [], totalBytes: 0 } });
    api.answers.set("GET /apps/app1/code/operations/latest", { data: null });
    const said = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(said).toContain("This app has a memory (3 notes). Read it with get_app_memory");
    expect(said).toContain("- Only the owner changes a dish.");
  });
});

describe("the words of the memory", () => {
  it("say what to do with an empty one, and nothing where there is nothing to point to", () => {
    const empty = { notes: [], rulesNeedMe: false, limits: { maxNotes: 200, maxTextLength: 600 } };
    expect(describeMemory("Menu", empty)).toContain("is empty");
    expect(memoryHint(empty)).toBe("");
    expect(memoryHint({ ...empty, notes: [MEMORY.notes[2]] } as never)).not.toContain("Its rules");
  });
});
