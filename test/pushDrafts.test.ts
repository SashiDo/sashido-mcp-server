import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { ErrorAnswer, FakeApi, startFakeApi, token } from "./fakeApi.js";
import { heldPushOf } from "../src/client/pushDrafts.js";

// The routes, bodies and answers are the ones of the API's push drafts
// (sashido-api src/controllers/appPushController.ts) and of its Parse proxy
// where a push from an access token waits for the person (src/lib/push/hold.ts).

let api: FakeApi;
let server: Server;
let base: string;

const WRITER = token(31);
const READER = token(32);
// may send and draft, may not read drafts (no apps:read)
const DATA_ONLY = token(33);

const DRAFTS = "/apps/app1/push/drafts";
const PUSH = "/apps/app1/parse/push";
const WHERE = "SashiDo Dashboard › the app › Push Notifications › Send New Push";

const draft = (fields: Record<string, unknown> = {}) => ({
  id: "d1",
  state: "draft",
  payload: { alert: "Sale ends tonight" },
  by: { name: "Ivan", via: "mcp" },
  createdAt: "2026-12-10T10:00:00.000Z",
  updatedAt: "2026-12-10T10:00:00.000Z",
  expiresAt: "2027-01-09T10:00:00.000Z",
  ...fields,
});

const NEXT =
  "Waits for the person: nothing was sent. They look the push over and send it themselves in the SashiDo Dashboard, under Push of the app, or discard it. Tell them, go on with what does not need it, and ask for this request again later. Do not send it another way.";

const held = () =>
  new ErrorAnswer(409, {
    code: 331,
    message: "The push was NOT sent. In this app the person sends pushes themselves: it is kept as push draft d9 and waits for them in the SashiDo Dashboard.",
    sent: false,
    waiting: { draftId: "d9", requestId: "r7", state: "waiting", check: "GET /apps/app1/push/drafts/d9", next: NEXT },
  });

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  api.tokens.set(WRITER, { scopes: ["account:read", "apps:read", "data:read", "data:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.tokens.set(DATA_ONLY, { scopes: ["account:read", "data:read", "data:write"], appIds: null });
  api.answers.set("GET /users/info", {
    data: { user: {}, products: { apps: [{ objectId: "app1", name: "Shop" }] } },
  });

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

const rpc = async (method: string, params: unknown, auth: string, query = "") => {
  const res = await fetch(`${base}/mcp${query}`, {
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

interface Tool {
  name: string;
  description: string;
  annotations: { readOnlyHint: boolean; destructiveHint: boolean };
}

const tools = async (auth: string, query = "") => (await rpc("tools/list", {}, auth, query)).result.tools as Tool[];
const toolNames = async (auth: string, query = "") => (await tools(auth, query)).map((t) => t.name);

const call = async (name: string, args: Record<string, unknown>, auth = WRITER) =>
  (await rpc("tools/call", { name, arguments: args }, auth)).result as {
    isError?: boolean;
    content: Array<{ text: string }>;
  };

const lastRequest = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

const DRAFT_TOOLS = ["draft_push", "list_push_drafts", "get_push_draft", "update_push_draft", "discard_push_draft"];

describe("push draft tools per scope", () => {
  it("shows writing with data:write and reading with apps:read", async () => {
    expect(await toolNames(WRITER)).toEqual(expect.arrayContaining(DRAFT_TOOLS));
    const reader = (await toolNames(READER)).filter((n) => /push/.test(n));
    expect(reader.sort()).toEqual(["get_push_draft", "list_push_drafts"]);
    const dataOnly = await toolNames(DATA_ONLY);
    expect(dataOnly).toEqual(expect.arrayContaining(["draft_push", "update_push_draft", "discard_push_draft", "send_push"]));
    expect(dataOnly).not.toContain("get_push_draft");
    expect(dataOnly).not.toContain("list_push_drafts");
  });

  it("keeps only the reading ones in read-only mode", async () => {
    const names = (await toolNames(WRITER, "?read_only=true")).filter((n) => DRAFT_TOOLS.indexOf(n) !== -1);
    expect(names.sort()).toEqual(["get_push_draft", "list_push_drafts"]);
  });

  it("marks discarding as destructive, writing as a change and reading as read-only", async () => {
    const byName = new Map((await tools(WRITER)).map((t) => [t.name, t.annotations]));
    expect(byName.get("discard_push_draft")).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(byName.get("draft_push")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(byName.get("update_push_draft")).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(byName.get("list_push_drafts")).toMatchObject({ readOnlyHint: true });
    expect(byName.get("get_push_draft")).toMatchObject({ readOnlyHint: true });
  });

  it("tells an assistant to draft, not to send", async () => {
    const byName = new Map((await tools(WRITER)).map((t) => [t.name, t.description]));
    expect(byName.get("draft_push")).toMatch(/it sends nothing/);
    expect(byName.get("draft_push")).toMatch(/Use it instead of send_push/);
    expect(byName.get("draft_push")).toContain(WHERE);
    for (const name of ["send_push", "send_push_to_channels"]) {
      expect(byName.get(name)).toMatch(/On most apps a push from an assistant is not sent/);
      expect(byName.get(name)).toMatch(/draft_push is the normal way/);
    }
  });
});

describe("draft_push", () => {
  it("writes a draft from a plain text and says nothing was sent", async () => {
    api.answers.set(`POST ${DRAFTS}`, { data: draft() });
    const result = await call("draft_push", { appObjectId: "Shop", alert: "Sale ends tonight" });
    expect(lastRequest("POST", DRAFTS)!.body).toEqual({ payload: { alert: "Sale ends tonight" } });
    expect(result.isError).toBeFalsy();
    expect(result.content[0]!.text).toBe(
      [
        '📝 Push draft d1 is written for "Shop". Nothing was sent.',
        `The person reviews it in the ${WHERE}, with a preview, and sends it there themselves, or discards it. Tell them it is there, in one plain sentence.`,
        "get_push_draft with draftId d1 says what became of it: sent (with the push's id) or discarded.",
        "",
        `Push draft d1: draft: written, not sent. The person sends it, or discards it, in the ${WHERE}.`,
        'Message: {"alert":"Sale ends tonight"}',
        "Audience: none set",
        "Written by: Ivan via mcp",
        "Last written: 2026-12-10T10:00:00.000Z",
        "Removed if nobody sends or discards it by 2027-01-09T10:00:00.000Z",
      ].join("\n"),
    );
    // a draft is written on the platform: nothing goes to the app's push
    expect(api.requests.some((r) => r.path === PUSH)).toBe(false);
  });

  it("writes the whole payload, the label and a saved audience", async () => {
    const data = { alert: "Hi", title: "Shop", badge: 1, screen: "sale" };
    api.answers.set(`POST ${DRAFTS}`, { data: draft({ payload: data, title: "Friday sale", audienceId: "aud1" }) });
    const result = await call("draft_push", { appObjectId: "app1", data, title: "Friday sale", audienceId: "aud1" });
    expect(lastRequest("POST", DRAFTS)!.body).toEqual({ payload: data, title: "Friday sale", audienceId: "aud1" });
    const text = result.content[0]!.text;
    expect(text).toContain("Title of the draft: Friday sale");
    expect(text).toContain("Audience: aud1 (a saved audience, see list_audiences)");
  });

  it("refuses a message given twice or not at all, without calling the API", async () => {
    const before = api.requests.length;
    const both = await call("draft_push", { appObjectId: "app1", alert: "Hi", data: { alert: "Ho" } });
    expect(both.isError).toBe(true);
    expect(both.content[0]!.text).toMatch(/alert or data, not both/);
    const none = await call("draft_push", { appObjectId: "app1", title: "Empty" });
    expect(none.isError).toBe(true);
    expect(none.content[0]!.text).toMatch(/nothing to write/);
    expect(api.requests.slice(before).some((r) => r.path === DRAFTS)).toBe(false);
  });

  it("passes the API's refusal on", async () => {
    api.answers.set(
      `POST ${DRAFTS}`,
      new ErrorAnswer(409, { code: 330, message: "This app has 20 push drafts that are not sent yet, the most it can." }),
    );
    const result = await call("draft_push", { appObjectId: "app1", alert: "Hi" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("20 push drafts that are not sent yet");
  });
});

describe("reading drafts", () => {
  it("lists what waits, with what a held push asked for", async () => {
    api.answers.set(`GET ${DRAFTS}`, {
      data: [
        draft({ id: "d9", state: "waiting", requestId: "r7", askedTarget: "channels: news; scheduled for 2026-12-24T10:00:00Z" }),
        draft(),
      ],
    });
    const text = (await call("list_push_drafts", { appObjectId: "app1" }, READER)).content[0]!.text;
    expect(text).toContain(`Push drafts that are not sent (2). The person sends them in the ${WHERE}.`);
    expect(text).toContain("Push draft d9: waiting: an assistant tried to send it and nothing was sent.");
    expect(text).toContain("Also asked for: channels: news; scheduled for 2026-12-24T10:00:00Z (shown to the person; nothing is sent by it)");
    expect(text).toContain("Request: r7");
    expect(text).toContain("Push draft d1: draft: written, not sent.");
  });

  it("says when nothing waits", async () => {
    api.answers.set(`GET ${DRAFTS}`, { data: [] });
    const text = (await call("list_push_drafts", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toBe("No push drafts wait in this app. draft_push writes one.");
  });

  it("says a draft was sent, with the push to ask get_push_status about", async () => {
    api.answers.set(`GET ${DRAFTS}/d1`, { data: draft({ state: "sent", pushStatusId: "ps42" }) });
    const text = (await call("get_push_draft", { appObjectId: "app1", draftId: "d1" }, READER)).content[0]!.text;
    expect(text).toContain(
      "Push draft d1: sent by the person from the Dashboard. The push's id is ps42: get_push_status with pushStatusId ps42 says how it went.",
    );
    expect(text).not.toMatch(/Removed if nobody/);
  });

  it("says a draft was discarded", async () => {
    api.answers.set(`GET ${DRAFTS}/d1`, { data: draft({ state: "discarded" }) });
    const text = (await call("get_push_draft", { appObjectId: "app1", draftId: "d1" })).content[0]!.text;
    expect(text).toContain("Push draft d1: discarded: nothing was sent.");
  });

  it("passes on that there is no such draft", async () => {
    api.answers.set(`GET ${DRAFTS}/gone`, new ErrorAnswer(404, { code: 330, message: "No such push draft in this app (a draft is removed 30 days after it was last written)." }));
    const result = await call("get_push_draft", { appObjectId: "app1", draftId: "gone" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("No such push draft in this app");
  });
});

describe("update_push_draft", () => {
  it("writes the draft again, whole", async () => {
    api.answers.set(`PUT ${DRAFTS}/d1`, { data: draft({ payload: { alert: "Sale ends at midnight" } }) });
    const result = await call("update_push_draft", { appObjectId: "app1", draftId: "d1", alert: "Sale ends at midnight" });
    // no title and no audience given: the API drops them from the draft
    expect(lastRequest("PUT", `${DRAFTS}/d1`)!.body).toEqual({ payload: { alert: "Sale ends at midnight" } });
    expect(result.content[0]!.text).toContain('📝 Push draft d1 is written again for "Shop". Nothing was sent.');
  });

  it("passes on that a sent draft can't be written again", async () => {
    api.answers.set(`PUT ${DRAFTS}/d1`, new ErrorAnswer(409, { code: 330, message: "This draft was already sent: write a new one." }));
    const result = await call("update_push_draft", { appObjectId: "app1", draftId: "d1", alert: "Again" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("already sent: write a new one");
  });
});

describe("discard_push_draft", () => {
  it("discards a draft this token wrote", async () => {
    api.answers.set(`DELETE ${DRAFTS}/d1`, { data: draft({ state: "discarded" }) });
    const result = await call("discard_push_draft", { appObjectId: "app1", draftId: "d1" });
    expect(lastRequest("DELETE", `${DRAFTS}/d1`)).toBeTruthy();
    expect(result.isError).toBeFalsy();
    expect(result.content[0]!.text).toBe("Push draft d1 is discarded. Nothing was sent.");
  });

  it("says so when the draft is someone else's", async () => {
    api.answers.set(
      `DELETE ${DRAFTS}/d2`,
      new ErrorAnswer(403, {
        code: 330,
        message: "An access token discards only a draft it wrote itself. The person discards any draft in the SashiDo Dashboard.",
      }),
    );
    const result = await call("discard_push_draft", { appObjectId: "app1", draftId: "d2" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toBe(
      "Error: push draft d2 was not discarded. An access token discards only a draft it wrote itself. The person discards any draft in the SashiDo Dashboard. Tell the person, and leave the draft as it is.",
    );
  });

  it("does not take another refusal for that one", async () => {
    api.answers.set(`DELETE ${DRAFTS}/d3`, new ErrorAnswer(403, { code: 303, message: "The token lacks the scope data:write." }));
    const result = await call("discard_push_draft", { appObjectId: "app1", draftId: "d3" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("lacks the scope");
    expect(result.content[0]!.text).not.toMatch(/was not discarded/);
  });
});

describe("a push that is held for the person", () => {
  it("send_push says it was NOT sent, where it waits and how to check", async () => {
    api.answers.set(`POST ${PUSH}`, held());
    const result = await call("send_push", { appObjectId: "app1", alert: "Sale ends tonight", channels: "news" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toBe(
      [
        `⏳ The push was NOT sent. In this app a push from an assistant waits for the person: it is kept as push draft d9, and they send it themselves, or discard it, in the ${WHERE}.`,
        NEXT,
        "Tell the person this in one plain sentence. get_push_draft with draftId d9 says what became of it: waiting, sent (with the push's id) or discarded. Do not send it again; next time write it with draft_push.",
        "Draft: d9",
        "Request: r7",
      ].join("\n"),
    );
    // what the tool sends is what it sent before
    expect(lastRequest("POST", PUSH)!.body).toEqual({ channels: ["news"], data: { alert: "Sale ends tonight" } });
  });

  it("send_push_to_channels says the same", async () => {
    api.answers.set(`POST ${PUSH}`, held());
    const result = await call("send_push_to_channels", { appObjectId: "app1", channels: "news, sports", alert: "Goal" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toMatch(/^⏳ The push was NOT sent\./);
    expect(result.content[0]!.text).toContain("get_push_draft with draftId d9");
    expect(result.content[0]!.text).not.toMatch(/sent to channels|sent successfully/);
    expect(lastRequest("POST", PUSH)!.body).toEqual({ channels: ["news", "sports"], data: { alert: "Goal" } });
  });

  it("does not point a token that cannot read drafts at get_push_draft", async () => {
    api.answers.set(`POST ${PUSH}`, held());
    const text = (await call("send_push", { appObjectId: "app1", alert: "Hi" }, DATA_ONLY)).content[0]!.text;
    expect(text).toMatch(/^⏳ The push was NOT sent\./);
    expect(text).toContain("This token cannot read drafts (that needs apps:read)");
    expect(text).not.toContain("get_push_draft");
  });

  it("still reports a push that went out, and another refusal, as before", async () => {
    api.answers.set(`POST ${PUSH}`, { result: true });
    const sent = await call("send_push", { appObjectId: "app1", alert: "Hi" });
    expect(sent.isError).toBeFalsy();
    expect(sent.content[0]!.text).toMatch(/^Push notification sent successfully\./);
    expect(lastRequest("POST", PUSH)!.body).toEqual({ where: {}, data: { alert: "Hi" } });

    // 409 is also what the proxy answers for a server URL that isn't SashiDo's
    api.answers.set(`POST ${PUSH}`, new ErrorAnswer(409, { code: 305, message: "The app's server URL isn't a SashiDo one." }));
    const refused = await call("send_push", { appObjectId: "app1", alert: "Hi" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toBe("Error sending push notification: The app's server URL isn't a SashiDo one. (HTTP 409)");
  });
});

describe("the rules apart from the server", () => {
  it("takes only the API's held answer for one", () => {
    const waiting = { draftId: "d9", requestId: "r7", state: "waiting", next: "Waits." };
    expect(heldPushOf(409, { code: 331, sent: false, waiting })).toEqual(waiting);
    expect(heldPushOf(409, { code: 331, sent: false, waiting: { draftId: "d9" } })).toEqual({
      draftId: "d9",
      requestId: undefined,
      state: undefined,
      next: undefined,
    });
    expect(heldPushOf(200, { code: 331, sent: false, waiting })).toBeNull();
    expect(heldPushOf(409, { code: 305, message: "no" })).toBeNull();
    expect(heldPushOf(409, { code: 331, sent: true, waiting })).toBeNull();
    expect(heldPushOf(409, { code: 331, sent: false, waiting: {} })).toBeNull();
    expect(heldPushOf(409, "conflict")).toBeNull();
    expect(heldPushOf(409, null)).toBeNull();
  });

  it("builds the draft's body from alert or data", async () => {
    // loaded here: the tools read the config, which beforeAll points at the fake API
    const { draftBody } = await import("../src/tools/push/drafts.js");
    // the text goes as it was given
    expect(draftBody({ alert: " Hi " })).toEqual({ payload: { alert: " Hi " } });
    expect(draftBody({ data: { "content-available": 1 } })).toEqual({ payload: { "content-available": 1 } });
    // an empty alert next to data is not a second message
    expect(draftBody({ alert: "", data: { alert: "Hi" }, audienceId: "aud1" })).toEqual({ payload: { alert: "Hi" }, audienceId: "aud1" });
    expect(draftBody({ alert: "Hi", data: {} })).toEqual({ payload: { alert: "Hi" } });
    expect(draftBody({ alert: "  " })).toMatch(/^Error: nothing to write/);
    expect(draftBody({ alert: "Hi", data: { title: "Shop" } })).toMatch(/^Error: give alert or data, not both/);
  });
});
