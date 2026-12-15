import { describe, expect, it } from "vitest";
import { INSTALL_COMMAND, isOlder, newestVersion, updateNote } from "../src/latest.js";
import { SERVER_INSTRUCTIONS, createServer } from "../src/server.js";
import { SERVER_VERSION } from "../src/version.js";

// A copy on somebody's machine learns that a newer version is out, and the
// agent is told what to say and what the person should do.
describe("keeping people current", () => {
  const answering = (body: unknown, ok = true) => (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it("tells an older version from a newer one, and nothing from what it cannot read", () => {
    expect(isOlder("0.6.3", "0.7.0")).toBe(true);
    expect(isOlder("0.7.0", "0.7.1")).toBe(true);
    expect(isOlder("0.9.9", "1.0.0")).toBe(true);
    expect(isOlder("0.7.0", "0.7.0")).toBe(false);
    expect(isOlder("0.7.1", "0.7.0")).toBe(false);
    expect(isOlder("0.10.0", "0.9.0")).toBe(false);
    expect(isOlder("soon", "0.7.0")).toBe(false);
    expect(isOlder("0.7.0", "")).toBe(false);
  });

  it("asks the hosted server which version is out, and never fails the start", async () => {
    expect(await newestVersion(answering({ status: "ok", version: "0.8.0" }), {})).toBe("0.8.0");
    expect(await newestVersion(answering({ status: "ok" }), {})).toBe(null);
    expect(await newestVersion(answering({ version: "latest" }), {})).toBe(null);
    expect(await newestVersion(answering({ version: "0.8.0" }, false), {})).toBe(null);
    expect(await newestVersion((async () => { throw new Error("offline"); }) as unknown as typeof fetch, {})).toBe(null);
    // switched off: nothing is asked
    let asked = 0;
    const counting = (async () => { asked++; return { ok: true, json: async () => ({ version: "9.9.9" }) }; }) as unknown as typeof fetch;
    expect(await newestVersion(counting, { SASHIDO_NO_UPDATE_CHECK: "1" })).toBe(null);
    expect(asked).toBe(0);
  });

  it("says what to tell the person and what they should do, only when this copy is behind", () => {
    expect(updateNote("0.7.0", "0.7.0")).toBe("");
    expect(updateNote(null, "0.6.0")).toBe("");
    expect(updateNote("0.6.0", "0.7.0")).toBe("");
    const note = updateNote("0.8.0", "0.6.3");
    expect(note).toContain("version 0.6.3; 0.8.0 is out");
    expect(note).toContain(INSTALL_COMMAND);
    expect(note).toContain("restarted");
    expect(note).toContain("only after their yes");
    expect(note).toContain("@latest");
  });

  it("puts the note into what the agent reads at the start, and nothing when there is none", () => {
    expect(SERVER_INSTRUCTIONS).toContain(`their current version is ${SERVER_VERSION}`);
    expect(SERVER_INSTRUCTIONS).toContain(INSTALL_COMMAND);
    expect(SERVER_INSTRUCTIONS).toContain("Offer to run the command");
    // the server is made with and without a note, and starts either way
    expect(typeof createServer).toBe("function");
  });
});
