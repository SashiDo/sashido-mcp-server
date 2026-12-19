import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseSettings } from "../src/install/jsonc.js";
import { cursorEntry, install, uninstall } from "../src/install/index.js";

describe("the settings of an editor", () => {
  it("are read with comments and a comma at the end", () => {
    const text = `{
      // my servers
      "servers": {
        /* ours */
        "sashido": { "url": "https://mcp.sashido.io/mcp", "note": "a, } // b" },
      },
    }`;
    expect(parseSettings(text)).toEqual({
      servers: { sashido: { url: "https://mcp.sashido.io/mcp", note: "a, } // b" } },
    });
    expect(() => parseSettings("{ nothing")).toThrow();
  });

  it("a server the person added by hand stays after uninstall, also when it is the same as ours", () => {
    const home = mkdtempSync(join(tmpdir(), "sashido-cursor-"));
    mkdirSync(join(home, ".cursor"));
    const file = join(home, ".cursor", "mcp.json");
    writeFileSync(file, JSON.stringify({ mcpServers: { sashido: cursorEntry(false) } }));
    const options = { home, log: () => undefined, shell: { run: () => null }, env: {}, interactive: true, vscode: null };
    install(["cursor"], options);
    uninstall(options);
    expect(JSON.parse(readFileSync(file, "utf8")).mcpServers.sashido).toEqual(cursorEntry(false));
  });
});
