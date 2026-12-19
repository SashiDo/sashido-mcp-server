import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "net";
import type { Server } from "http";
import { ErrorAnswer, FakeApi, startFakeApi, token } from "./fakeApi.js";

let api: FakeApi;
let server: Server;
let base: string;

const CODER = token(21);
const READER = token(22);
const DEPLOYER = token(23);

const by = { id: "u1", name: "Ani", via: "Claude Code" };
const DRAFT = {
  version: 3,
  updatedAt: "2026-12-03T10:00:00.000Z",
  files: [
    { path: "cloud/main.js", size: 2048, sha256: "aa", at: "2026-12-03T10:00:00.000Z", by },
    { path: "public/index.html", size: 300, sha256: "bb", at: "2026-12-03T09:00:00.000Z", by },
  ],
  deletes: [{ path: "cloud/old.js", at: "2026-12-03T09:30:00.000Z", by }],
  totalBytes: 2348,
  limits: { maxFileBytes: 10 * 1024 * 1024, maxTotalBytes: 100 * 1024 * 1024, maxFiles: 2000 },
};
const operation = (fields: Record<string, unknown>) => ({
  id: "0123456789abcdef",
  kind: "apply",
  state: "running",
  stage: "loading",
  version: 3,
  processes: ["api"],
  startedAt: "2026-12-03T10:01:00.000Z",
  ...fields,
});

beforeAll(async () => {
  api = await startFakeApi();
  process.env["SASHIDO_API_URL"] = api.url;
  process.env["SASHIDO_POLL_MS"] = "20";
  api.tokens.set(CODER, { scopes: ["account:read", "apps:read", "code:write"], appIds: null });
  api.tokens.set(READER, { scopes: ["account:read", "apps:read"], appIds: null });
  api.tokens.set(DEPLOYER, { scopes: ["account:read", "apps:read", "deploy"], appIds: null });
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

const lastRequest = (method: string, path: string) =>
  [...api.requests].reverse().find((r) => r.method === method && r.path === path);

/** Answers a running operation `looks` times, then `end` */
const endsAfter = (looks: number, end: Record<string, unknown>) => {
  let seen = 0;
  api.answers.set("GET /apps/app1/code/operations/0123456789abcdef", () => ({
    data: seen++ < looks ? operation({ stage: "restarting" }) : operation(end),
  }));
};

describe("code tools per scope", () => {
  it("shows the changing ones only with code:write, and the restart only with deploy", async () => {
    const changing = ["write_code_file", "edit_code_file", "add_package", "delete_code_file", "discard_code", "apply_code", "test_code"];
    const reading = ["get_code_status", "read_code_file", "wait_for_code"];

    const coder = await toolNames(CODER);
    expect(coder).toEqual(expect.arrayContaining([...changing, ...reading]));
    expect(coder).not.toContain("restart_app");

    const reader = await toolNames(READER);
    expect(reader).toEqual(expect.arrayContaining(reading));
    changing.concat("restart_app").forEach((name) => expect(reader).not.toContain(name));

    const deployer = await toolNames(DEPLOYER);
    expect(deployer).toContain("restart_app");
    changing.forEach((name) => expect(deployer).not.toContain(name));
  });
});

describe("the draft", () => {
  it("lists the files, what it removes and that it was not loaded yet", async () => {
    api.answers.set("GET /apps/app1/code", { data: DRAFT });
    api.answers.set("GET /apps/app1/code/operations/latest", new ErrorAnswer(404, { code: 330, message: "No such operation." }));
    const result = await call("get_code_status", { appObjectId: "Shop" }, READER);
    const text = result.content[0]!.text;
    expect(result.isError).toBeFalsy();
    expect(text).toContain("Draft version 3");
    expect(text).toContain("cloud/main.js  2.0 KB");
    expect(text).toContain("by Ani via Claude Code");
    expect(text).toContain("cloud/old.js");
    expect(text).toContain("not loaded into the running app yet: apply_code");
    expect(text).toContain("Not kept yet: this draft is not in the app's repository");
  });

  it("says when the draft has changed since the last load", async () => {
    api.answers.set("GET /apps/app1/code/operations/latest", { data: operation({ state: "done", stage: "done", version: 2, seconds: 21 }) });
    const text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("Draft version 2 is loaded");
    expect(text).toContain("has changed since (it is version 3)");
  });

  it("does not claim the draft was never loaded when the last operation was a restart", async () => {
    api.answers.set("GET /apps/app1/code/operations/latest", {
      data: operation({ kind: "restart", version: undefined, state: "done", stage: "done", seconds: 13 }),
    });
    const text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("Restarted api in 13 s");
    expect(text).not.toContain("was not loaded into the running app yet");
    expect(text).toContain("not known from a restart");
  });

  it("says when the container loads the draft by itself after a start, and when a load did not end well", async () => {
    api.answers.set("GET /apps/app1/code/operations/latest", { data: operation({ state: "done", stage: "done" }) });
    api.answers.set("GET /apps/app1/code", {
      data: { ...DRAFT, loaded: null, loading: { version: 3, since: "2026-12-04T10:00:00.000Z", atStart: true } },
    });
    let text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("started again and is loading draft version 3 by itself since 2026-12-04T10:00:00.000Z");
    expect(text).toContain("the code of its last build (what was published), not with the draft");
    expect(text).not.toContain("The app runs nothing of the draft now");

    api.answers.set("GET /apps/app1/code", {
      data: { ...DRAFT, loaded: null, lastLoad: { version: 3, error: "the build failed", at: "2026-12-04T10:05:00.000Z" } },
    });
    text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("The last load of draft version 3 into the app did not end well (2026-12-04T10:05:00.000Z): the build failed");
    expect(text).toContain("not the draft");
  });

  it("says which version the app runs when the container told, and the settings", async () => {
    const settings = { restoreAtStart: true, containers: "one" };
    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings, loaded: { version: 3 } } });
    api.answers.set("GET /apps/app1/code/operations/latest", {
      data: operation({ kind: "restart", version: undefined, state: "done", stage: "done", seconds: 13 }),
    });
    let text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("The app runs this version of the draft (3).");
    expect(text).toContain("restoreAtStart: on");
    expect(text).not.toContain("not known from a restart");

    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings, loaded: { version: 2 } } });
    text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("The app runs version 2 of the draft; the draft is now version 3: apply_code loads it.");

    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings: { ...settings, restoreAtStart: false }, loaded: null } });
    text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("The app runs nothing of the draft now");
    expect(text).toContain("restoreAtStart: off");
    api.answers.set("GET /apps/app1/code", { data: DRAFT });
  });

  it("turns taking the draft at start on and off", async () => {
    api.answers.set("PATCH /apps/app1/code/settings", { data: { restoreAtStart: false, containers: "one" } });
    const result = await call("update_code_settings", { appObjectId: "app1", restoreAtStart: false });
    expect(lastRequest("PATCH", "/apps/app1/code/settings")!.body).toEqual({ restoreAtStart: false });
    expect(result.content[0]!.text).toContain("starts with the code of the repository");
  });

  it("discards and brings the repository's code back in one step", async () => {
    const BOTH = token(24);
    api.tokens.set(BOTH, { scopes: ["account:read", "apps:read", "code:write", "deploy"], appIds: null });
    api.answers.set("POST /apps/app1/code/discard", {
      data: { version: 9, path: "", action: "discard", size: 0, at: "2026-12-03T10:07:00.000Z" },
    });
    const before = api.requests.length;
    let text = (await call("discard_code", { appObjectId: "app1", restoreRepository: true }, BOTH)).content[0]!.text;
    const made = api.requests.slice(before).filter((r) => r.method === "POST").map((r) => r.path);
    expect(made[0]).toBe("/apps/app1/code/discard");
    expect(made.some((path) => /deploy/.test(path))).toBe(true);
    expect(text).toContain("no new container of the app takes it again");
    expect(text).toContain("wait_for_deployment");

    // without the deploy scope the draft is still discarded, and it says what was not done
    text = (await call("discard_code", { appObjectId: "app1", restoreRepository: true }, CODER)).content[0]!.text;
    expect(text).toContain("The draft is discarded");
  });

  it("says an empty draft is empty", async () => {
    api.answers.set("GET /apps/app1/code", { data: { version: 0, updatedAt: null, files: [], deletes: [], totalBytes: 0 } });
    api.answers.set("GET /apps/app1/code/operations/latest", new ErrorAnswer(404, { code: 330, message: "No such operation." }));
    const text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("The draft is empty");
  });

  it("reads a file, and does not print one that is not text", async () => {
    api.answers.set("GET /apps/app1/code/files", {
      data: { path: "cloud/main.js", size: 31, sha256: "aa", encoding: "utf8", content: "Parse.Cloud.define('a', () => 1)" },
    });
    let result = await call("read_code_file", { appObjectId: "app1", path: "cloud/main.js" }, READER);
    expect(lastRequest("GET", "/apps/app1/code/files")!.query).toEqual({ path: "cloud/main.js" });
    expect(result.content[0]!.text).toContain("Parse.Cloud.define('a', () => 1)");

    api.answers.set("GET /apps/app1/code/files", {
      data: { path: "public/logo.png", size: 5000, sha256: "cc", encoding: "base64", content: "iVBORw0KGgo=" },
    });
    result = await call("read_code_file", { appObjectId: "app1", path: "public/logo.png" }, READER);
    expect(result.content[0]!.text).toContain("is not text");
    expect(result.content[0]!.text).not.toContain("iVBORw0KGgo=");
  });

  it("reads a file the draft does not hold as the repository has it, and says which it is", async () => {
    const missing = new ErrorAnswer(404, { code: 330, message: "package.json is not in the draft." });
    api.answers.set("GET /apps/app1/code/files", missing);
    api.answers.set("GET /apps/app1/code/base", {
      data: { path: "package.json", found: true, size: 60, encoding: "utf8", content: '{"dependencies":{"zod":"^3.23.8"}}' },
    });
    let text = (await call("read_code_file", { appObjectId: "app1", path: "package.json" }, READER)).content[0]!.text;
    expect(lastRequest("GET", "/apps/app1/code/base")!.query).toEqual({ path: "package.json" });
    expect(text).toContain("as the app's repository has it (not in the draft)");
    expect(text).toContain('"zod":"^3.23.8"');

    api.answers.set("GET /apps/app1/code/base", { data: { path: "cloud/x.js", found: false } });
    text = (await call("read_code_file", { appObjectId: "app1", path: "cloud/x.js" }, READER)).content[0]!.text;
    expect(text).toContain("neither in the draft nor in the app's repository");

    api.answers.set("GET /apps/app1/code/base", new ErrorAnswer(409, { code: 330, message: "The app's container can't say." }));
    text = (await call("read_code_file", { appObjectId: "app1", path: "cloud/x.js" }, READER)).content[0]!.text;
    expect(text).toContain("could not say whether the repository has it");
  });

  describe("edit_code_file", () => {
    const PAGE = "<h1>Books</h1>\n<p>one</p>\n<p>one</p>\n";
    const writes = () => api.requests.filter((r) => r.method === "PUT" && r.path === "/apps/app1/code/files");
    const inDraft = (content: string, encoding = "utf8") =>
      api.answers.set("GET /apps/app1/code/files", { data: { path: "public/index.html", size: content.length, sha256: "aa", encoding, content } });
    const edit = (edits: unknown[], more = {}) => call("edit_code_file", { appObjectId: "app1", path: "public/index.html", edits, ...more });
    const written = () => writes().at(-1)!.body as { path: string; content: string };

    it("changes only what it was given, and takes the new text as it is", async () => {
      inDraft(PAGE);
      api.answers.set("PUT /apps/app1/code/files", { data: { version: 7, path: "public/index.html", action: "write", size: 50 } });
      const text = (
        await edit([
          { old_text: "Books", new_text: "Our $& books, $1 each" },
          { old_text: "each</h1>", new_text: "each!</h1>" },
          { old_text: "<p>one</p>", new_text: "<p>two</p>", all: true },
        ])
      ).content[0]!.text;
      expect(written()).toMatchObject({ path: "public/index.html", content: "<h1>Our $& books, $1 each!</h1>\n<p>two</p>\n<p>two</p>\n" });
      expect(text).toContain("Changed public/index.html (3 changes");
      expect(text).toContain("draft version 7");
      expect(text).toContain("apply_code");
    });

    it("writes nothing when one change cannot be made, or nothing would change", async () => {
      inDraft(PAGE);
      const before = writes().length;
      let result = await edit([{ old_text: "Books", new_text: "Films" }, { old_text: "missing", new_text: "x" }]);
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain("Change 2 of 2: old_text is not in the file");

      result = await edit([{ old_text: "<p>one</p>", new_text: "<p>two</p>" }]);
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain("2 times (lines 2, 3)");

      result = await edit([{ old_text: "Books", new_text: "Books" }]);
      expect(result.content[0]!.text).toContain("already like this");
      expect(writes().length).toBe(before);
    });

    it("keeps Windows line ends", async () => {
      inDraft("a\r\nb\r\nc\r\n");
      await edit([{ old_text: "a\nb", new_text: "a\nx\nb" }]);
      expect(written().content).toBe("a\r\nx\r\nb\r\nc\r\n");
    });

    it("refuses a secret it would add, and not one that was there before", async () => {
      const key = ["AKIA", "ABCDEFGHIJKLMNOP"].join("");
      inDraft(PAGE);
      const before = writes().length;
      const result = await edit([{ old_text: "Books", new_text: key }]);
      expect(result.isError).toBe(true);
      expect(result.content[0]!.text).toContain("an AWS access key");
      expect(result.content[0]!.text).not.toContain(key);
      expect(writes().length).toBe(before);

      inDraft(`${key}\n${PAGE}`);
      expect((await edit([{ old_text: "Books", new_text: "Films" }])).isError).toBeFalsy();
      expect(writes().length).toBe(before + 1);
    });

    it("starts from the repository's copy, and says when there is no file or it is not text", async () => {
      api.answers.set("GET /apps/app1/code/files", new ErrorAnswer(404, { code: 330, message: "not in the draft" }));
      api.answers.set("GET /apps/app1/code/base", { data: { path: "public/index.html", found: true, size: 40, encoding: "utf8", content: PAGE } });
      const text = (await edit([{ old_text: "Books", new_text: "Films" }])).content[0]!.text;
      expect(text).toContain("started from the repository's copy");
      expect(written().content).toContain("<h1>Films</h1>");

      const before = writes().length;
      api.answers.set("GET /apps/app1/code/base", { data: { path: "public/index.html", found: false } });
      expect((await edit([{ old_text: "a", new_text: "b" }])).content[0]!.text).toContain("write_code_file makes a new file");
      api.answers.set("GET /apps/app1/code/base", new ErrorAnswer(409, { code: 330, message: "can't say" }));
      expect((await edit([{ old_text: "a", new_text: "b" }])).content[0]!.text).toContain("could not say whether the repository has it");
      inDraft("iVBORw0KGgo=", "base64");
      expect((await edit([{ old_text: "i", new_text: "b" }])).content[0]!.text).toContain("is not text");
      expect(writes().length).toBe(before);
    });
  });

  it("adds a package to the package.json the app has, and touches nothing else in it", async () => {
    api.answers.set("GET /apps/app1/code/files", new ErrorAnswer(404, { code: 330, message: "not in the draft" }));
    api.answers.set("GET /apps/app1/code/base", {
      data: {
        path: "package.json",
        found: true,
        size: 90,
        encoding: "utf8",
        content: JSON.stringify({ name: "shop", version: "2.0.0", scripts: { test: "node t.js" }, dependencies: { zod: "^3.23.8" } }),
      },
    });
    api.answers.set("PUT /apps/app1/code/files", { data: { version: 5, path: "package.json", action: "write", size: 120 } });
    let text = (await call("add_package", { appObjectId: "app1", name: "dayjs", version: "^1.11.13" })).content[0]!.text;
    const written = lastRequest("PUT", "/apps/app1/code/files")!.body as { path: string; content: string };
    expect(written.path).toBe("package.json");
    expect(JSON.parse(written.content)).toEqual({
      name: "shop",
      version: "2.0.0",
      scripts: { test: "node t.js" },
      dependencies: { zod: "^3.23.8", dayjs: "^1.11.13" },
    });
    expect(text).toContain("Added dayjs ^1.11.13 in package.json, draft version 5.");
    expect(text).toContain("apply_code");

    // a change of version, and a package for the tests only
    text = (await call("add_package", { appObjectId: "app1", name: "zod", version: "3.24.0" })).content[0]!.text;
    expect(text).toContain("Changed zod from ^3.23.8 to 3.24.0");
    await call("add_package", { appObjectId: "app1", name: "mocha", version: "^10.7.0", dev: true });
    expect(JSON.parse((lastRequest("PUT", "/apps/app1/code/files")!.body as { content: string }).content).devDependencies).toEqual({ mocha: "^10.7.0" });
  });

  it("does not add a package when it cannot know what the app has, or the name or version is no good", async () => {
    const writes = () => api.requests.filter((r) => r.method === "PUT" && r.path === "/apps/app1/code/files").length;
    const before = writes();
    api.answers.set("GET /apps/app1/code/files", new ErrorAnswer(404, { code: 330, message: "not in the draft" }));
    api.answers.set("GET /apps/app1/code/base", new ErrorAnswer(409, { code: 330, message: "can't say" }));
    let text = (await call("add_package", { appObjectId: "app1", name: "dayjs", version: "^1.11.13" })).content[0]!.text;
    expect(text).toContain("Not added");
    expect(text).toContain("could drop the packages the app has");

    api.answers.set("GET /apps/app1/code/base", { data: { path: "package.json", found: false } });
    text = (await call("add_package", { appObjectId: "app1", name: "dayjs", version: "latest" })).content[0]!.text;
    expect(text).toContain('"latest" makes every install different');
    text = (await call("add_package", { appObjectId: "app1", name: "../evil", version: "1.0.0" })).content[0]!.text;
    expect(text).toContain("is not a package name");
    expect(writes()).toBe(before);

    // an app without a package.json gets one
    api.answers.set("PUT /apps/app1/code/files", { data: { version: 6, path: "package.json", action: "write", size: 80 } });
    text = (await call("add_package", { appObjectId: "app1", name: "dayjs", version: "1.11.13" })).content[0]!.text;
    expect(text).toContain("The app had no package.json; a new one was made.");
  });

  it("writes a file whole and says it does not run yet", async () => {
    api.answers.set("PUT /apps/app1/code/files", {
      data: { version: 4, path: "cloud/main.js", action: "write", size: 12, at: "2026-12-03T10:05:00.000Z" },
    });
    const result = await call("write_code_file", { appObjectId: "app1", path: "cloud/main.js", content: "// new code\n" });
    expect(lastRequest("PUT", "/apps/app1/code/files")!.body).toEqual({ path: "cloud/main.js", content: "// new code\n" });
    expect(result.content[0]!.text).toContain("now version 4");
    expect(result.content[0]!.text).toContain("apply_code");
  });

  it("does not write a file that holds a secret, and says where the secret belongs", async () => {
    const writes = () => api.requests.filter((r) => r.method === "PUT" && r.path === "/apps/app1/code/files").length;
    const before = writes();
    const key = "sk_live_" + "a1B2c3D4e5F6g7H8i9J0k1L2";
    let result = await call("write_code_file", {
      appObjectId: "app1",
      path: "cloud/main.js",
      content: `const stripe = require("stripe")("${key}");\n`,
    });
    expect(result.isError).toBe(true);
    let said = result.content[0]!.text;
    expect(said).toContain("Not written: cloud/main.js holds what looks like a secret (line 1: a Stripe secret key)");
    expect(said).toContain("process.env.NAME");
    expect(said).toContain("Runtime › Environment Variables");
    expect(said).not.toContain(key);

    result = await call("write_code_file", {
      appObjectId: "app1",
      path: "public/app.js",
      content: 'Parse.initialize("appId", "jsKey");\nconst cfg = { masterKey: "g7vloKjQvugkEa0xdORRmJgmRqPOE5sQ" };\n',
    });
    said = result.content[0]!.text;
    expect(said).toContain("line 2: a master key");
    expect(said).toContain("sent to every visitor");
    expect(writes()).toBe(before);

    // ordinary code, a secret read from the environment, and a placeholder pass
    api.answers.set("PUT /apps/app1/code/files", { data: { version: 9, path: "cloud/main.js", action: "write", size: 90 } });
    result = await call("write_code_file", {
      appObjectId: "app1",
      path: "cloud/main.js",
      content: 'const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);\nconst password = "<set in the dashboard>";\nconst apiKey = process.env.MAIL_API_KEY;\n',
    });
    expect(result.isError).toBeFalsy();
    // on purpose, after checking with the person
    result = await call("write_code_file", {
      appObjectId: "app1",
      path: "cloud/tests/fixture.js",
      content: `module.exports = "${key}";\n`,
      allowSecretLookalike: true,
    });
    expect(result.isError).toBeFalsy();
    expect(writes()).toBe(before + 2);
  });

  it("passes on the API's refusal of a path", async () => {
    api.answers.set("PUT /apps/app1/code/files", new ErrorAnswer(400, { code: 330, message: "Only files under cloud/ and public/ can be written." }));
    const result = await call("write_code_file", { appObjectId: "app1", path: "../etc/passwd", content: "x" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("Only files under cloud/ and public/");
  });

  it("removes a file and discards the draft", async () => {
    api.answers.set("DELETE /apps/app1/code/files", {
      data: { version: 5, path: "cloud/old.js", action: "delete", size: 0, at: "2026-12-03T10:06:00.000Z" },
    });
    let result = await call("delete_code_file", { appObjectId: "app1", path: "cloud/old.js" });
    expect(lastRequest("DELETE", "/apps/app1/code/files")!.query).toEqual({ path: "cloud/old.js" });
    expect(result.content[0]!.text).toContain("Removed cloud/old.js");

    api.answers.set("POST /apps/app1/code/discard", {
      data: { version: 6, path: "", action: "discard", size: 0, at: "2026-12-03T10:07:00.000Z" },
    });
    result = await call("discard_code", { appObjectId: "app1" });
    expect(result.content[0]!.text).toContain("discarded");
    expect(result.content[0]!.text).toContain("deploy_app");
  });
});

describe("loading the draft and restarting", () => {
  it("waits for the load and says it is live", async () => {
    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(2, { state: "done", stage: "done", seconds: 24, npm: { exitCode: 0, seconds: 6, output: "added 3 packages" } });
    const result = await call("apply_code", { appObjectId: "app1" });
    const text = result.content[0]!.text;
    expect(text).toContain("Draft version 3 is loaded and the app answers with it");
    expect(text).toContain("in 24 s");
    expect(text).toContain("npm install ran (6 s)");
  });

  it("says why and where when the code does not load", async () => {
    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(1, {
      state: "failed",
      stage: "failed",
      seconds: 19,
      error: "The code is in place but did not load: Cannot find module 'zod'",
      where: ["cloud/lib/schema.js:3:11", "cloud/main.js:1:1"],
      hint: "The app is running without its cloud code. Fix the cause and apply again, or discard the draft.",
    });
    const text = (await call("apply_code", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("❌ Draft version 3 was not loaded");
    expect(text).toContain("Cannot find module 'zod'");
    expect(text).toContain("cloud/lib/schema.js:3:11, cloud/main.js:1:1");
    expect(text).toContain("running without its cloud code");
  });

  it("shows the end of npm's output when the install fails", async () => {
    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(0, {
      state: "failed",
      stage: "failed",
      error: "The draft was not loaded: npm install failed",
      npm: { exitCode: 1, seconds: 9, output: "npm error code E404\nnpm error 404 'no-such-package@1.0.0' is not in this registry." },
      hint: "Nothing was restarted. Fix the cause and apply again.",
    });
    const text = (await call("apply_code", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("npm install ended with code 1");
    expect(text).toContain("'no-such-package@1.0.0' is not in this registry");
    expect(text).toContain("Nothing was restarted");
  });

  it("shows what the app's own build step printed when it fails, and says when it ran", async () => {
    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(0, {
      state: "failed",
      stage: "failed",
      error: "The draft was not loaded: the build failed",
      build: { exitCode: 2, seconds: 6, output: "cloud/ts/hello.ts(12,7): error TS2322: Type 'string' is not assignable to type 'number'." },
      hint: "Nothing was restarted. Fix the cause and apply again.",
    });
    const failed = (await call("apply_code", { appObjectId: "app1" })).content[0]!.text;
    expect(failed).toContain("The app's build step (sashido-build) ended with code 2");
    expect(failed).toContain("error TS2322");

    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(0, { state: "done", stage: "done", seconds: 40, build: { exitCode: 0, seconds: 9, output: "" } });
    const done = (await call("apply_code", { appObjectId: "app1" })).content[0]!.text;
    expect(done).toContain("The app's build step (sashido-build) ran (9 s)");
  });

  it("returns before the client gives up and tells how to go on waiting", async () => {
    process.env["SASHIDO_POLL_MS"] = "20";
    api.answers.set("POST /apps/app1/code/apply", { data: operation({ stage: "requested" }) });
    endsAfter(1000000, {});
    const started = Date.now();
    const text = (await call("apply_code", { appObjectId: "app1", timeoutSeconds: 5 })).content[0]!.text;
    expect(Date.now() - started).toBeLessThan(6000);
    expect(text).toContain("restarting");
    expect(text).toContain('wait_for_code with operationId "0123456789abcdef"');
  }, 10000);

  it("goes on waiting for an operation, the last one by default", async () => {
    api.answers.set("GET /apps/app1/code/operations/latest", { data: operation({ stage: "restarting" }) });
    endsAfter(1, { state: "done", stage: "done", seconds: 40 });
    const text = (await call("wait_for_code", { appObjectId: "app1" }, READER)).content[0]!.text;
    expect(text).toContain("is loaded and the app answers");

    api.answers.set("GET /apps/app1/code/operations/latest", new ErrorAnswer(404, { code: 330, message: "No such operation." }));
    expect((await call("wait_for_code", { appObjectId: "app1" }, READER)).content[0]!.text).toContain("no such operation");
  });

  it("restarts the processes asked for and says how it went", async () => {
    api.answers.set("POST /apps/app1/restart", { data: operation({ kind: "restart", version: undefined, processes: ["api", "worker"], stage: "requested" }) });
    endsAfter(1, { kind: "restart", version: undefined, processes: ["api", "worker"], state: "done", stage: "done", seconds: 17 });
    const text = (await call("restart_app", { appObjectId: "app1", processes: ["api", "worker"] }, DEPLOYER)).content[0]!.text;
    expect(lastRequest("POST", "/apps/app1/restart")!.body).toEqual({ processes: ["api", "worker"] });
    expect(text).toContain("Restarted api and worker in 17 s");
  });

  it("shows publish_code only to a token with both code:write and deploy", async () => {
    const BOTH = token(24);
    api.tokens.set(BOTH, { scopes: ["account:read", "apps:read", "code:write", "deploy"], appIds: null });
    expect(await toolNames(BOTH)).toContain("publish_code");
    expect(await toolNames(CODER)).not.toContain("publish_code");
    expect(await toolNames(DEPLOYER)).not.toContain("publish_code");
  });

  it("says that nothing was restarted when only the website's files changed", async () => {
    const apply = { kind: "apply", processes: [], stage: "requested" };
    api.answers.set("POST /apps/app1/code/apply", { data: operation(apply) });
    endsAfter(0, { ...apply, state: "done", stage: "done", seconds: 3 });
    const text = (await call("apply_code", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("Draft version 3 is loaded in 3 s.");
    expect(text).toContain("nothing was restarted");
  });

  it("publishes the draft and says what the commit changed and what follows", async () => {
    const BOTH = token(24);
    const publish = { kind: "publish", processes: [], stage: "requested" };
    api.answers.set("POST /apps/app1/code/publish", { data: operation(publish) });
    endsAfter(1, {
      ...publish,
      state: "done",
      stage: "done",
      seconds: 6,
      commit: "0123456789abcdef0123456789abcdef01234567",
      changed: ["cloud/main.js", "public/index.html"],
      pushed: true,
    });
    const text = (await call("publish_code", { appObjectId: "app1", message: "Add the greeting" }, BOTH)).content[0]!.text;
    expect(lastRequest("POST", "/apps/app1/code/publish")!.body).toEqual({ message: "Add the greeting" });
    expect(text).toContain("is in the app's repository in 6 s: commit 0123456789, 2 files changed");
    expect(text).toContain("  cloud/main.js");
    expect(text).toContain("wait_for_deployment");
  });

  it("says so, and commits nothing, where Commit & Deploy is the person's", async () => {
    const BOTH = token(24);
    api.answers.set("POST /apps/app1/code/publish", {
      data: { waiting: { requestId: "req9", version: 4, next: "Waits for the person: they look the changes over and save them in the SashiDo Dashboard." } },
    });
    const text = (await call("publish_code", { appObjectId: "app1", message: "Add the greeting" }, BOTH)).content[0]!.text;
    expect(text).toContain("Nothing was committed");
    expect(text).toContain("Draft version 4 now waits for them");
    expect(text).toContain("SashiDo Dashboard › the app › Coding with AI");
    expect(text).toContain("get_request with req9");
    // nothing was followed: there is no operation yet
    expect(text).not.toContain("is in the app's repository");
  });

  it("shows in the draft's status whose Commit & Deploy is", async () => {
    api.answers.set("GET /apps/app1/code/operations/latest", { data: operation({ state: "done", stage: "done" }) });
    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings: { restoreAtStart: true, containers: "one", publishNeedsMe: true } } });
    let text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("Commit & Deploy is the person's");
    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings: { restoreAtStart: true, containers: "one", publishNeedsMe: false } } });
    text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).toContain("let assistants commit and deploy by themselves");
    // an API without the setting: nothing is claimed
    api.answers.set("GET /apps/app1/code", { data: { ...DRAFT, settings: { restoreAtStart: true, containers: "one" } } });
    text = (await call("get_code_status", { appObjectId: "app1" })).content[0]!.text;
    expect(text).not.toContain("publishNeedsMe");
  });

  it("publishes an untried version only when asked to, and passes on a refusal", async () => {
    const BOTH = token(24);
    const publish = { kind: "publish", processes: [], stage: "requested" };
    api.answers.set("POST /apps/app1/code/publish", { data: operation(publish) });
    endsAfter(0, { ...publish, state: "done", stage: "done", commit: "0123456789abcdef", changed: ["cloud/main.js"], pushed: true });
    await call("publish_code", { appObjectId: "app1", untested: true }, BOTH);
    expect(lastRequest("POST", "/apps/app1/code/publish")!.body).toEqual({ untested: true });

    api.answers.set(
      "POST /apps/app1/code/publish",
      new ErrorAnswer(409, { code: 330, message: "The app's tests did not pass with this version of the draft, so it is not published." }),
    );
    const refused = await call("publish_code", { appObjectId: "app1" }, BOTH);
    expect(refused.content[0]!.text).toContain("tests did not pass");
  });

  it("runs the app's tests and says how they ended, with what they printed", async () => {
    const test = { kind: "test", processes: [], stage: "requested" };
    api.answers.set("POST /apps/app1/code/test", { data: operation(test) });
    endsAfter(1, { ...test, state: "done", stage: "done", seconds: 4, output: "  4 passing (120ms)" });
    const passed = (await call("test_code", { appObjectId: "app1" })).content[0]!.text;
    expect(passed).toContain("The app's tests passed with draft version 3 in 4 s.");
    expect(passed).toContain("4 passing (120ms)");

    endsAfter(0, {
      ...test,
      state: "failed",
      stage: "failed",
      seconds: 3,
      error: "The app's tests did not pass.",
      output: "  1 failing\n  AssertionError: expected 2 to equal 3",
      hint: "What the tests printed is in the output. Fix the code or the tests and run them again.",
    });
    const failed = (await call("test_code", { appObjectId: "app1" })).content[0]!.text;
    expect(failed).toContain("❌ The app's tests did not pass.");
    expect(failed).toContain("expected 2 to equal 3");
    expect(failed).toContain("Draft version 3 is not published while its tests do not pass.");

    api.answers.set(
      "POST /apps/app1/code/test",
      new ErrorAnswer(409, { code: 330, message: "This app has no tests: its package.json has no test script." }),
    );
    expect((await call("test_code", { appObjectId: "app1" })).content[0]!.text).toContain("has no tests");
  });

  it("says nothing was pushed when the repository changed meanwhile", async () => {
    const BOTH = token(24);
    const publish = { kind: "publish", processes: [], stage: "requested" };
    api.answers.set("POST /apps/app1/code/publish", { data: operation(publish) });
    endsAfter(0, {
      ...publish,
      state: "failed",
      stage: "failed",
      error: "The repository changed while the draft was being published, so nothing was pushed. Publish again.",
      hint: "Publish again: the draft is put on top of what is there now.",
    });
    const text = (await call("publish_code", { appObjectId: "app1" }, BOTH)).content[0]!.text;
    expect(text).toContain("❌ Draft version 3 was not published");
    expect(text).toContain("nothing was pushed");
    expect(text).toContain("on top of what is there now");
  });

  it("passes on the API's refusal, e.g. an app with several containers", async () => {
    api.answers.set("POST /apps/app1/code/apply", new ErrorAnswer(409, { code: 330, message: "This app runs on more than one container." }));
    const result = await call("apply_code", { appObjectId: "app1" });
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("more than one container");
  });
});
