import { describe, expect, it } from "vitest";
import { GUIDES } from "../src/guides/content.js";
import { findGuides, listGuides } from "../src/guides/index.js";
import { TOOL_POLICY } from "../src/access.js";

describe("the Dashboard guides that come with the server", () => {
  it("has every guide once, with a name, a title and a text", () => {
    expect(GUIDES.length).toBeGreaterThanOrEqual(19);
    expect(new Set(GUIDES.map((guide) => guide.id)).size).toBe(GUIDES.length);
    for (const guide of GUIDES) {
      expect(guide.id).toMatch(/^[a-z0-9-]+$/);
      expect(guide.title.length).toBeGreaterThan(2);
      expect(guide.title).not.toMatch(/for AI agents/i);
      expect(guide.text.length).toBeGreaterThan(200);
    }
  });

  it("lists them with a line on what each is about", () => {
    const listed = listGuides();
    expect(listed.length).toBe(GUIDES.length);
    expect(listed.every((guide) => guide.about.length > 10)).toBe(true);
    // a link's address is not part of the line
    expect(listed.some((guide) => /\]\(/.test(guide.about))).toBe(false);
  });

  it("finds a guide by its name", () => {
    expect(findGuides("backups")[0]!.id).toBe("backups");
    expect(findGuides("Data Browser")[0]!.id).toBe("data-browser");
  });

  it("finds the guide a question is about", () => {
    expect(findGuides("how do I download a backup")[0]!.id).toBe("backups");
    // the engine has a page under Metrics too: both come, the tool names the second
    expect(findGuides("change the engine and scale").slice(0, 2).map((guide) => guide.id)).toContain("runtime");
    expect(findGuides("where are my invoices")[0]!.id).toBe("billing");
    expect(findGuides("custom domain")[0]!.id).toBe("app-settings");
    expect(findGuides("send a push notification")[0]!.id).toBe("push");
  });

  it("finds nothing for a question about nothing of ours, instead of the nearest guess", () => {
    expect(findGuides("zzzqqq xyzzy")).toEqual([]);
    expect(findGuides("  ")).toEqual([]);
  });

  it("names no tool the server does not have", () => {
    // a guide that sends an agent to a tool that is not there is worse than no guide
    const tools = new Set(Object.keys(TOOL_POLICY));
    const missing: string[] = [];
    for (const guide of GUIDES) {
      const named = guide.text.match(/`([a-z]+(?:_[a-z0-9]+)+)`/g) || [];
      for (const raw of named) {
        const name = raw.replace(/`/g, "");
        // cloud_code is a page's address, not a tool
        if (!tools.has(name) && name !== "cloud_code") {
          missing.push(`${guide.id}: ${name}`);
        }
      }
    }
    expect(Array.from(new Set(missing))).toEqual([]);
  });

  it("carries nothing that looks like a secret or a real address", () => {
    for (const guide of GUIDES) {
      expect(guide.text).not.toMatch(/sashido_pat_[0-9A-Za-z]{20,}/);
      expect(guide.text).not.toMatch(/[A-Za-z0-9_-]{40,}/);
      const emails = guide.text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
      expect(emails.filter((email) => !/example\.com$|@sashido\.io$/.test(email))).toEqual([]);
    }
  });
});
