import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { beforeEach, describe, expect, it } from "vitest";
import { MCP_URL, Shell, TOKEN_ENV, bundledSkillsDir, install, runCommand, standaloneSkill, exportSkills, CONNECT_NOTE, status, uninstall, zedSettingsFile, zedWithServer } from "../src/install/index.js";
import { SERVER_VERSION } from "../src/version.js";

// The installer writes into a person's home folder and runs their editors'
// own commands. Here the home is a temporary folder and the commands are
// only recorded.

let home: string;
let ran: string[];
let lines: string[];
let present: string[];

const shell: Shell = {
  run(command, args, env) {
    if (present.indexOf(command) === -1) {
      return null;
    }
    ran.push(`${command} ${args.join(" ")}${env ? ` [${Object.keys(env).join(",")}]` : ""}`);
    return { status: 0, output: "" };
  },
};
const options = () => ({ home, shell, log: (l: string) => lines.push(l), env: {} as Record<string, string | undefined>, interactive: true, vscode: null as string | null });
// somebody who set an access token in their shell: it is used, and nobody signs in
const withToken = () => ({ ...options(), env: { [TOKEN_ENV]: "sashido_pat_abcdefghijklmnopqrstuvwxyz0123456789" } });
const everything = () => lines.join("\n") + ran.join("\n") + JSON.stringify(readTree(home));

function readTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of readdirSync(dir, { withFileTypes: true, recursive: true })) {
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name);
      out[path] = readFileSync(path, "utf8");
    }
  }
  return out;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sashido-install-"));
  ran = [];
  lines = [];
  present = ["claude", "codex"];
});

describe("install", () => {
  it("gives Claude Code the plugin, over HTTPS, and signs in", () => {
    const { done } = install(["claude"], options());
    expect(done).toEqual(["claude"]);
    // a plugin that was already installed stays at its old version on "install": the update follows
    expect(ran).toEqual([
      "claude plugin install sashido --marketplace sashido/sashido-mcp-server [CLAUDE_CODE_PLUGIN_PREFER_HTTPS]",
      "claude plugin marketplace update sashido [CLAUDE_CODE_PLUGIN_PREFER_HTTPS]",
      "claude plugin update sashido@sashido [CLAUDE_CODE_PLUGIN_PREFER_HTTPS]",
      "claude mcp get plugin:sashido:sashido",
      "claude mcp login plugin:sashido:sashido",
    ]);
    expect(lines.join("\n")).toMatch(/Signed in/);
    // nothing about a token is asked of a person who signs in
    expect(lines.join("\n")).not.toMatch(/token|plugin configure/i);
    // the plugin carries its own skills: none are copied
    expect(existsSync(join(home, ".agents"))).toBe(false);
  });

  it("updates the plugin when it installed it before", () => {
    install(["claude"], options());
    ran = [];
    install(["claude"], options());
    expect(ran).toEqual([
      "claude plugin marketplace update sashido [CLAUDE_CODE_PLUGIN_PREFER_HTTPS]",
      "claude plugin update sashido@sashido [CLAUDE_CODE_PLUGIN_PREFER_HTTPS]",
      "claude mcp get plugin:sashido:sashido",
      "claude mcp login plugin:sashido:sashido",
    ]);
  });

  it("the plugin holds only the server's address: Claude Code signs in, no token to paste", () => {
    const plugin = JSON.parse(readFileSync(join(bundledSkillsDir(), "..", ".claude-plugin", "plugin.json"), "utf8"));
    expect(plugin.mcpServers.sashido).toEqual({ type: "http", url: MCP_URL });
    expect(JSON.stringify(plugin)).not.toMatch(/token|Authorization/i);
  });

  it("connects Grok Build (ex. Cursor) by sign-in: only the address, and says where to press", () => {
    install(["cursor"], options());
    const config = JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8"));
    expect(config.mcpServers.sashido).toEqual({ url: MCP_URL });
    expect(lines.join("\n")).toMatch(/Needs login/);
  });

  it("run by an assistant in its own shell, it does not try a sign-in and says the one step that is left", () => {
    install(["claude", "codex"], { ...options(), interactive: false });
    expect(ran.join("\n")).not.toMatch(/mcp login/);
    expect(lines.join("\n")).toMatch(/One step is left, yours\. In Claude Code: \/reload-plugins, then \/mcp, choose sashido and sign in/);
    expect(lines.join("\n")).toMatch(/codex mcp login sashido/);
  });

  it("gives VS Code the server with VS Code's own command, the address alone, and says the step that is left", () => {
    present = ["/vs/code"];
    const { done } = install(["vscode"], { ...options(), vscode: "/vs/code" });
    expect(done).toEqual(["vscode"]);
    expect(ran).toEqual([`/vs/code --add-mcp {"name":"sashido","type":"http","url":"${MCP_URL}"}`]);
    expect(lines.join("\n")).toMatch(/MCP: List Servers/);
    expect(lines.join("\n")).not.toMatch(/token/i);
  });

  it("does not take VS Code for found when only another editor's `code` is there", () => {
    const { failed } = install(["vscode"], options());
    expect(failed).toEqual(["vscode"]);
    expect(ran).toEqual([]);
    expect(lines.join("\n")).toMatch(/MCP: Add Server/);
  });

  describe("Zed's settings are text with comments: the server is written in, nothing else is touched", () => {
    const mine = '// my notes on these settings\n{\n  // the theme I like\n  "theme": "One Dark",\n  "vim_mode": true\n}\n';

    it("adds the servers' section after the opening brace, keeping every comment", () => {
      const out = zedWithServer(mine)!;
      expect(out).toContain("// my notes on these settings");
      expect(out).toContain('// the theme I like\n  "theme": "One Dark"');
      expect(out).toContain(`"context_servers": {\n    "sashido": {\n      "url": "${MCP_URL}"\n    }\n  },`);
      // still one object, by a reader that knows comments
      expect(JSON.parse(out.replace(/^\s*\/\/.*$/gm, "")).context_servers.sashido).toEqual({ url: MCP_URL });
    });

    it("puts it first among the servers that are there", () => {
      const out = zedWithServer('{\n  "context_servers": {\n    "other": { "url": "https://example.com/mcp" }\n  }\n}\n')!;
      const parsed = JSON.parse(out);
      expect(Object.keys(parsed.context_servers)).toEqual(["sashido", "other"]);
    });

    it("works with an empty section, an empty object and no file", () => {
      expect(JSON.parse(zedWithServer('{\n  "context_servers": {}\n}\n')!).context_servers.sashido).toEqual({ url: MCP_URL });
      expect(JSON.parse(zedWithServer("{}")!).context_servers.sashido).toEqual({ url: MCP_URL });
      expect(JSON.parse(zedWithServer("")!).context_servers.sashido).toEqual({ url: MCP_URL });
    });

    it("leaves alone a sashido server that is there", () => {
      expect(zedWithServer('{\n  "context_servers": {\n    "sashido": {\n      "url": "http://mine"\n    }\n  }\n}')).toBeNull();
    });

    it("install writes it, says the step that is left, and uninstall takes out exactly that", () => {
      const file = zedSettingsFile(home);
      mkdirSync(join(file, ".."), { recursive: true });
      writeFileSync(file, mine);
      const { done } = install(["zed"], options());
      expect(done).toEqual(["zed"]);
      expect(readFileSync(file, "utf8")).toContain('"sashido"');
      expect(lines.join("\n")).toMatch(/open the agent panel/);
      // Zed reads skills from ~/.agents/skills: they come with it
      expect(existsSync(join(home, ".agents", "skills", "sashido-backend", "SKILL.md"))).toBe(true);
      install(["zed"], options());
      expect(readFileSync(file, "utf8").split('"sashido"').length).toBe(2);
      uninstall(options());
      expect(readFileSync(file, "utf8")).not.toContain("sashido");
      expect(readFileSync(file, "utf8")).toContain("// the theme I like");
    });
  });

  it("with Claude Code and Grok Build together, writes both and says SashiDo may show twice there", () => {
    install(["claude", "cursor"], options());
    expect(JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8")).mcpServers.sashido).toEqual({ url: MCP_URL });
    expect(lines.join("\n")).toMatch(/may show SashiDo twice/);
    lines = [];
    install(["cursor"], { ...options(), home: mkdtempSync(join(tmpdir(), "sashido-install-")) });
    expect(lines.join("\n")).not.toMatch(/twice/);
  });

  it("gives Antigravity the server with its own command and says the step with the code", () => {
    present = ["agy"];
    const { done } = install(["antigravity"], options());
    expect(done).toEqual(["antigravity"]);
    expect(ran).toContain(`agy mcp add sashido ${MCP_URL}`);
    expect(lines.join("\n")).toMatch(/shows a code: paste it back/);
    uninstall(options());
    expect(ran).toContain("agy mcp remove sashido");
  });

  it("connects Codex by sign-in when its command is there", () => {
    install(["codex"], options());
    expect(ran).toContain(`codex mcp add sashido --url ${MCP_URL}`);
    // adding it is what signs in: no second command is run
    expect(ran.join("\n")).not.toMatch(/codex mcp login/);
    expect(lines.join("\n")).toMatch(/codex mcp login sashido/);
  });

  it("connects Cursor with the token read from the environment when one is set, keeping the servers already there", () => {
    mkdirSync(join(home, ".cursor"));
    writeFileSync(join(home, ".cursor", "mcp.json"), JSON.stringify({ mcpServers: { other: { url: "https://example.com/mcp" } } }));
    install(["cursor"], withToken());
    const config = JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8"));
    expect(config.mcpServers.other).toEqual({ url: "https://example.com/mcp" });
    expect(config.mcpServers.sashido).toEqual({ url: MCP_URL, headers: { Authorization: `Bearer \${env:${TOKEN_ENV}}` } });
  });

  it("leaves alone a sashido server it didn't write, and a config it can't read", () => {
    mkdirSync(join(home, ".cursor"));
    const mine = JSON.stringify({ mcpServers: { sashido: { command: "npx", args: ["@sashido/mcp-server"] } } });
    writeFileSync(join(home, ".cursor", "mcp.json"), mine);
    install(["cursor"], options());
    expect(readFileSync(join(home, ".cursor", "mcp.json"), "utf8")).toBe(mine);

    writeFileSync(join(home, ".cursor", "mcp.json"), "{ not json");
    const { failed } = install(["cursor"], options());
    expect(failed).toEqual(["cursor"]);
    expect(readFileSync(join(home, ".cursor", "mcp.json"), "utf8")).toBe("{ not json");
  });

  it("copies every skill where Cursor and Codex read them, named apart from other vendors' skills", () => {
    install(["cursor", "codex"], withToken());
    const names = readdirSync(bundledSkillsDir());
    expect(names.length).toBeGreaterThan(0);
    expect(readdirSync(join(home, ".agents", "skills")).sort()).toEqual(names.map((n) => `sashido-${n}`).sort());
    const entry = readFileSync(join(home, ".agents", "skills", "sashido-backend", "SKILL.md"), "utf8");
    // a skill's name must be its folder's, and it must point to its siblings by the names they have here
    expect(entry).toMatch(/^---\nname: sashido-backend\n/);
    expect(entry).toContain("`sashido-new-backend`");
    expect(entry).not.toContain("| `new-backend` |");
    // the pages a skill sends the assistant to come with it, with the same names inside
    const pages = readdirSync(join(home, ".agents", "skills", "sashido-server-code")).sort();
    expect(pages).toEqual(["SKILL.md", "advanced.md", "build.md", "data.md", "functions.md", "writing.md"]);
    expect(readFileSync(join(home, ".agents", "skills", "sashido-server-code", "functions.md"), "utf8")).toContain("`sashido-server-code`");
    expect(ran).toContain(`codex mcp add sashido --url ${MCP_URL} --bearer-token-env-var ${TOKEN_ENV}`);
  });

  it("adds the server to Codex's config when its command isn't there, once, keeping what the file holds", () => {
    present = [];
    mkdirSync(join(home, ".codex"));
    const file = join(home, ".codex", "config.toml");
    writeFileSync(file, 'model = "x"');
    const { done } = install(["codex"], withToken());
    expect(done).toEqual(["codex"]);
    const config = readFileSync(file, "utf8");
    expect(config.startsWith('model = "x"\n')).toBe(true);
    expect(config).toContain(`[mcp_servers.sashido]\nurl = "${MCP_URL}"\nbearer_token_env_var = "${TOKEN_ENV}"`);

    install(["codex"], withToken());
    expect(readFileSync(file, "utf8")).toBe(config);

    uninstall(options());
    expect(readFileSync(file, "utf8")).toBe('model = "x"\n');
  });

  it("leaves alone a sashido section someone wrote in Codex's config", () => {
    present = [];
    mkdirSync(join(home, ".codex"));
    const mine = '[mcp_servers.sashido]\ncommand = "npx"\n';
    writeFileSync(join(home, ".codex", "config.toml"), mine);
    install(["codex"], options());
    uninstall(options());
    expect(readFileSync(join(home, ".codex", "config.toml"), "utf8")).toBe(mine);
  });

  it("never replaces a skill folder that was there before", () => {
    const theirs = join(home, ".agents", "skills", "sashido-backend");
    mkdirSync(theirs, { recursive: true });
    writeFileSync(join(theirs, "SKILL.md"), "theirs");
    install(["cursor"], options());
    expect(readFileSync(join(theirs, "SKILL.md"), "utf8")).toBe("theirs");
    uninstall(options());
    expect(readFileSync(join(theirs, "SKILL.md"), "utf8")).toBe("theirs");
  });

  it("with a token in the environment: never writes it anywhere, and says how to sign in instead", () => {
    process.env[TOKEN_ENV] = "sashido_pat_abcdefghijklmnopqrstuvwxyz0123456789";
    try {
      install(["claude", "cursor", "codex"], withToken());
      status(options());
      expect(everything()).not.toContain("sashido_pat_abcdefghijklmnopqrstuvwxyz0123456789");
      expect(lines.join("\n")).toMatch(/To sign in instead/);
    } finally {
      delete process.env[TOKEN_ENV];
    }
  });

  it("changes nothing in a dry run", () => {
    install(["claude", "cursor", "codex"], { ...options(), dryRun: true });
    // asking a program for its version is the only thing it may run
    expect(ran).toEqual(["codex --version"]);
    expect(readTree(home)).toEqual({});
    expect(lines.join("\n")).toMatch(/dry run/);
    expect(lines.join("\n")).toContain("~/.agents/skills/sashido-backend");
    expect(lines.join("\n")).not.toContain(home);
  });
});

describe("uninstall and status", () => {
  it("removes exactly what install wrote", () => {
    mkdirSync(join(home, ".cursor"));
    writeFileSync(join(home, ".cursor", "mcp.json"), JSON.stringify({ mcpServers: { other: { url: "https://example.com/mcp" } } }));
    const others = join(home, ".agents", "skills", "someone-elses");
    mkdirSync(others, { recursive: true });
    writeFileSync(join(others, "SKILL.md"), "x");

    install(["claude", "cursor", "codex"], options());
    ran = [];
    uninstall(options());

    expect(readdirSync(join(home, ".agents", "skills"))).toEqual(["someone-elses"]);
    expect(JSON.parse(readFileSync(join(home, ".cursor", "mcp.json"), "utf8"))).toEqual({ mcpServers: { other: { url: "https://example.com/mcp" } } });
    expect(ran.filter((r) => r.indexOf("uninstall") !== -1)).toEqual(["claude plugin uninstall sashido@sashido"]);
    expect(existsSync(join(home, ".sashido", "agents.json"))).toBe(false);
  });

  it("says what is installed and in which version", () => {
    status(options());
    expect(lines.join("\n")).toMatch(/Nothing was installed/);
    lines = [];
    install(["cursor"], options());
    lines = [];
    status(options());
    expect(lines.join("\n")).toContain(`Installed version ${SERVER_VERSION}`);
    expect(lines.join("\n")).toMatch(/Editors: cursor/);
  });
});

describe("the command line", () => {
  it("installs for the editors found on the machine, or the ones named", async () => {
    mkdirSync(join(home, ".cursor"));
    present = [];
    expect(await runCommand(["install"], options())).toBe(true);
    expect(existsSync(join(home, ".cursor", "mcp.json"))).toBe(true);
    expect(ran).toEqual([]);

    present = ["claude"];
    expect(await runCommand(["install", "--claude"], options())).toBe(true);
    expect(ran.length).toBe(5);
  });

  it("leaves everything else to the server itself", async () => {
    expect(await runCommand([], options())).toBe(false);
    expect(await runCommand(["--transport=http"], options())).toBe(false);
  });
});

describe("a skill outside the plugin", () => {
  it("carries the prefix in its name and in every mention of a sibling", () => {
    const out = standaloneSkill("---\nname: backend\ndescription: x\n---\nUse `diagnose`, then `get_app`.", ["backend", "diagnose"]);
    expect(out).toBe("---\nname: sashido-backend\ndescription: x\n---\nUse `sashido-diagnose`, then `get_app`.");
  });
});

describe("the skills for a registry", () => {
  it("stand by themselves: prefixed, each saying how to connect first", () => {
    const out = mkdtempSync(join(tmpdir(), "sashido-skills-"));
    const written = exportSkills(bundledSkillsDir(), out);
    const names = readdirSync(bundledSkillsDir()).filter((n) => existsSync(join(bundledSkillsDir(), n, "SKILL.md")));
    expect(written.length).toBe(names.length);
    for (const name of names) {
      const folder = join(out, "skills", `sashido-${name}`);
      const skill = readFileSync(join(folder, "SKILL.md"), "utf8");
      expect(skill.startsWith(`---\nname: sashido-${name}\ndescription: `)).toBe(true);
      expect(skill).toContain(CONNECT_NOTE);
      // the pages beside it come along, and no sibling is named without the prefix
      for (const file of readdirSync(join(bundledSkillsDir(), name)).filter((f) => f.endsWith(".md"))) {
        expect(existsSync(join(folder, file)), `${name}/${file}`).toBe(true);
      }
      for (const sibling of names) {
        expect(skill.includes(`\`${sibling}\``), `${name} names ${sibling}`).toBe(false);
      }
    }
  });
});
