import { mkdtempSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { claudeConnection, otherServer, removeCommand } from "../src/install/claudeConnection.js";
import { cmdLine, install, Shell } from "../src/install/index.js";

// the answers of Claude Code 2.1.353, as it gave them on 19 December 2026
const GET_NEW = 'plugin:sashido:sashido:\n  Scope: Dynamic config\n  Status: ! Needs authentication\n  URL: https://mcp.sashido.io/mcp';
const GET_IN = 'plugin:sashido:sashido:\n  Status: \u2714 Connected\n  URL: https://mcp.sashido.io/mcp';
const LIST_OLD = 'Checking MCP server health\u2026\n\nclaude.ai Canva: https://mcp.canva.com/mcp - \u2714 Connected\nsashido: https://mcp.sashido.io/mcp (HTTP) - \u2718 Failed to connect \u2014 Server rejected the configured Authorization header';
const GET_OLD = 'sashido:\n  Scope: User config\n\nTo remove this server, run: claude mcp remove sashido -s user';

const shellOf = (answers: Record<string, { status: number; output: string }>, ran: string[] = []): Shell => ({
  run(command, args) {
    const line = [command, ...args].join(" ");
    ran.push(line);
    return answers[line] ?? { status: 0, output: "" };
  },
});
const heldUp = {
  "claude mcp get plugin:sashido:sashido": { status: 1, output: 'No MCP server named "plugin:sashido:sashido". Configured servers: sashido' },
  "claude mcp list": { status: 0, output: LIST_OLD },
  "claude mcp get sashido": { status: 0, output: GET_OLD },
};

describe("how Claude Code stands with SashiDo", () => {
  it("is signed in, or waits for a sign-in", () => {
    expect(claudeConnection(shellOf({ "claude mcp get plugin:sashido:sashido": { status: 0, output: GET_IN } }))).toEqual({ state: "connected" });
    expect(claudeConnection(shellOf({ "claude mcp get plugin:sashido:sashido": { status: 0, output: GET_NEW } }))).toEqual({ state: "needsSignIn" });
  });

  it("is held up by a connection added by hand, with the command that removes it", () => {
    expect(claudeConnection(shellOf(heldUp))).toEqual({ state: "heldUp", by: "sashido", works: false, remove: "claude mcp remove sashido -s user" });
  });

  it("is missing when no other server explains it", () => {
    expect(claudeConnection(shellOf({ ...heldUp, "claude mcp list": { status: 0, output: "none" } }))).toEqual({ state: "missing" });
    expect(otherServer("plugin:sashido:sashido: https://mcp.sashido.io/mcp (HTTP) - ! Needs authentication")).toBeNull();
    expect(removeCommand("", "my own")).toBe('claude mcp remove "my own"');
  });
});

describe("installing over an older connection", () => {
  it("says what holds the sign-in up and the two commands, and does not try to sign in", () => {
    const ran: string[] = [];
    const lines: string[] = [];
    install(["claude"], { home: mkdtempSync(join(tmpdir(), "sashido-held-")), shell: shellOf(heldUp, ran), log: (l: string) => lines.push(l), interactive: true, env: {}, vscode: null } as never);
    const said = lines.join("\n");
    expect(said).toMatch(/already have a SashiDo connection in Claude Code, "sashido"/);
    expect(said).toMatch(/claude mcp remove sashido -s user/);
    expect(ran.join("\n")).not.toMatch(/mcp login/);
    // nothing of the person's is removed for them
    expect(ran.join("\n")).not.toMatch(/mcp remove/);
  });
});

describe("a command file on Windows", () => {
  it("is one line for cmd.exe, with the quotes inside kept", () => {
    expect(cmdLine("C:\\VS Code\\bin\\code.cmd", ["--add-mcp", '{"name":"sashido"}'])).toBe('"C:\\VS Code\\bin\\code.cmd" "--add-mcp" "{\\"name\\":\\"sashido\\"}"');
  });
});
