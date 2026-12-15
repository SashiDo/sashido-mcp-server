import { describe, expect, it } from "vitest";
import { LogEntry, LogPageAsk, MAX_PAGES, PAGE, detailsOf, groupLogs, readLogs, shapeOf, timeOf } from "../src/logs.js";
import { isToolAllowed } from "../src/access.js";

const NOW = Date.parse("2026-12-15T12:00:00.000Z");
const at = (secondsAgo: number) => new Date(NOW - secondsAgo * 1000).toISOString();
const entry = (secondsAgo: number, message: string, level = "info", more: Record<string, unknown> = {}): LogEntry => ({ timestamp: at(secondsAgo), level, message, ...more });

// an app's log as /scriptlog answers it: a window that includes both ends, one level or all, at most 100
function app(all: LogEntry[]) {
  const asks: LogPageAsk[] = [];
  const page = async (ask: LogPageAsk) => {
    asks.push(ask);
    const from = ask.from ? Date.parse(ask.from) : NOW - 7 * 86400e3;
    const until = ask.until ? Date.parse(ask.until) : NOW;
    return all
      .filter(e => Date.parse(e.timestamp) >= from && Date.parse(e.timestamp) <= until && (ask.level === "all" || e.level === ask.level))
      .sort((a, b) => (ask.order === "desc" ? Date.parse(b.timestamp) - Date.parse(a.timestamp) : Date.parse(a.timestamp) - Date.parse(b.timestamp)))
      .slice(0, Math.min(ask.n, PAGE));
  };
  return { page, asks };
}

describe("a time said in words or as a date", () => {
  it("takes minutes, hours and days back, and an ISO time", () => {
    expect(timeOf("15m", NOW)).toBe("2026-12-15T11:45:00.000Z");
    expect(timeOf("2h", NOW)).toBe("2026-12-15T10:00:00.000Z");
    expect(timeOf("3d", NOW)).toBe("2026-12-12T12:00:00.000Z");
    expect(timeOf("2026-12-15T09:00:00Z", NOW)).toBe("2026-12-15T09:00:00.000Z");
  });
  it("gives null for what is not a time", () => {
    expect(timeOf("yesterday-ish", NOW)).toBeNull();
    expect(timeOf(undefined, NOW)).toBeNull();
  });
});

describe("reading an app's logs", () => {
  it("asks for every level, the newest first, when nothing is said", async () => {
    const { page, asks } = app([entry(10, "a"), entry(20, "b", "error")]);
    const got = await readLogs(page, {}, NOW);
    expect(asks[0]).toMatchObject({ level: "all", n: 100, order: "desc" });
    expect(got.entries.map(e => e.message)).toEqual(["a", "b"]);
    expect(got.more).toBe(false);
  });

  it("reads past the first hundred by moving the window, without an entry coming twice", async () => {
    const all = Array.from({ length: 250 }, (_, i) => entry(i + 1, `line ${i}`));
    const { page, asks } = app(all);
    const got = await readLogs(page, { limit: 250 }, NOW);
    expect(got.entries).toHaveLength(250);
    expect(new Set(got.entries.map(e => e.message)).size).toBe(250);
    expect(asks.length).toBeGreaterThan(2);
    expect(asks[1].until).toBe(at(100));
  });

  it("says there is more when the limit was reached", async () => {
    const { page } = app(Array.from({ length: 150 }, (_, i) => entry(i + 1, `line ${i}`)));
    const got = await readLogs(page, { limit: 100 }, NOW);
    expect(got.entries).toHaveLength(100);
    expect(got.more).toBe(true);
  });

  it("reads the oldest first by moving the start of the window", async () => {
    const all = Array.from({ length: 130 }, (_, i) => entry(i + 1, `line ${i}`));
    const { page, asks } = app(all);
    const got = await readLogs(page, { order: "oldest", limit: 130, since: "1h" }, NOW);
    expect(got.entries[0].message).toBe("line 129");
    expect(got.entries).toHaveLength(130);
    expect(asks[0]).toMatchObject({ order: "asc", from: at(3600) });
    expect(asks[1].from).toBe(at(31));
  });

  it("finds a text in the message or the details, in any letter case, across pages", async () => {
    const all = Array.from({ length: 300 }, (_, i) => entry(i + 1, i === 270 ? "Charge failed for order XyZ123" : `line ${i}`, "error", i === 280 ? { meta: { stack: "at chargeCard (cloud/pay.js:10)" } } : {}));
    const { page } = app(all);
    expect((await readLogs(page, { contains: "xyz123" }, NOW)).entries.map(e => e.message)).toEqual(["Charge failed for order XyZ123"]);
    const byStack = await readLogs(page, { contains: "CHARGECARD" }, NOW);
    expect(byStack.entries).toHaveLength(1);
    expect(byStack.scanned).toBe(300);
  });

  it("gets past an instant that holds more than a page, and says some of it was skipped", async () => {
    // a batch written at once: 150 entries with one time, then older ones
    const all = Array.from({ length: 150 }, (_, i) => entry(60, `burst ${i}`)).concat(Array.from({ length: 20 }, (_, i) => entry(120 + i, `old ${i}`)));
    const { page } = app(all);
    const got = await readLogs(page, { limit: 1000 }, NOW);
    expect(got.entries.filter(e => /^old/.test(e.message))).toHaveLength(20);
    expect(got.skippedAt).toBe(at(60));
  });

  it("stops after a fixed number of pages, so one search cannot read a whole log", async () => {
    const all = Array.from({ length: (MAX_PAGES + 5) * PAGE }, (_, i) => entry(i + 1, `line ${i}`));
    const { page, asks } = app(all);
    const got = await readLogs(page, { contains: "never there" }, NOW);
    expect(asks).toHaveLength(MAX_PAGES);
    expect(got.entries).toHaveLength(0);
    expect(got.more).toBe(true);
  });
});

describe("the same message counted once", () => {
  it("takes out what changes from one time to the next", () => {
    expect(shapeOf("Order aB3dE5fG7h failed after 1200 ms")).toBe("Order <id> failed after <n> ms");
    expect(shapeOf("job ran at 2026-12-15T10:00:00.000Z for 5f1e2d3c4b5a69788796a5b4")).toBe("job ran at <time> for <id>");
  });
  it("groups by level and shape, the most frequent first, with the first and the last time", () => {
    const groups = groupLogs([
      entry(10, "Timeout calling payments after 3000 ms", "error"),
      entry(50, "Timeout calling payments after 3100 ms", "error"),
      entry(30, "User 12 signed in"),
      entry(90, "Timeout calling payments after 2900 ms", "error"),
    ]);
    expect(groups[0]).toMatchObject({ count: 3, level: "error", shape: "Timeout calling payments after <n> ms", first: at(90), last: at(10) });
    expect(groups[1].count).toBe(1);
  });
});

describe("what an entry carries besides its words", () => {
  it("keeps a stack and drops what is empty", () => {
    expect(detailsOf({ timestamp: at(1), level: "error", message: "x", meta: { stack: "at a" }, hostname: "pod-1", label: "", extra: {} })).toEqual({ meta: { stack: "at a" }, hostname: "pod-1" });
  });
});

describe("telling SashiDo is never what a token cannot do", () => {
  const base = { appIds: null, groups: null, local: false };
  it("send_feedback is there with a token that reads only data, read-only, and with its group left out", () => {
    expect(isToolAllowed("send_feedback", "support", { ...base, scopes: ["data:read"], readOnly: true })).toBe(true);
    expect(isToolAllowed("send_feedback", "support", { ...base, scopes: [], readOnly: false, groups: ["data"] } as never)).toBe(true);
  });
  it("a ticket still needs its own scope", () => {
    expect(isToolAllowed("contact_support", "support", { ...base, scopes: ["data:read"], readOnly: false })).toBe(false);
  });
});
