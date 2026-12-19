import { spawnSync } from 'child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { homedir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { SERVER_VERSION } from '../version.js';
import { claudeConnection } from './claudeConnection.js';

/**
 * `npx @sashido/mcp-server install`: connects the editors on this machine
 * (Claude Code, Cursor, Codex) to the hosted SashiDo MCP server and gives
 * them the SashiDo skills. Running it again updates; `uninstall` removes
 * exactly what it wrote; `status` says what is installed.
 *
 * Each editor connects by signing in (the owner, 2026-12-15: the shortest
 * path): the browser opens SashiDo's own screen, the person chooses what
 * the assistant may do, and nothing is copied or pasted. An access token
 * is used only when SASHIDO_ACCESS_TOKEN is already set in the environment
 * (scripts, CI, people who chose a token); it is never asked for and never
 * written to a file.
 */

export const MCP_URL = 'https://mcp.sashido.io/mcp';
export const TOKEN_ENV = 'SASHIDO_ACCESS_TOKEN';
export const EDITORS = ['claude', 'cursor', 'codex', 'vscode', 'zed', 'antigravity'] as const;
export type Editor = (typeof EDITORS)[number];

const MARKETPLACE = 'sashido/sashido-mcp-server';
const PLUGIN = 'sashido';
/** The plugin's server as Claude Code names it (`claude mcp list`) */
export const CLAUDE_SERVER = `plugin:${PLUGIN}:${PLUGIN}`;
// a sign-in waits for a person in a browser: long enough for that, not for ever
const RUN_MS = 5 * 60 * 1000;
/** Skills outside a plugin share one folder with everyone else's: ours are told apart by this */
const PREFIX = 'sashido-';

export interface Shell {
  /** Runs a command; `null` when the program isn't there */
  run(command: string, args: string[], env?: Record<string, string>, own?: boolean): { status: number | null; output: string } | null;
}

export interface InstallOptions {
  home?: string;
  /** The folder with one subfolder per skill, each with a SKILL.md */
  skillsDir?: string;
  shell?: Shell;
  log?: (line: string) => void;
  /** Says what would be done and changes nothing */
  dryRun?: boolean;
  /**
   * A person sits at this terminal (default: it is a terminal). A sign-in
   * needs one: Claude Code refuses it otherwise (tried 2026-12-15), as
   * when an assistant runs this command in its own shell.
   */
  interactive?: boolean;
  /** VS Code's own `code` command; null: there is none (default: looked for) */
  vscode?: string | null;
  /** The environment (default: this process's): a token set there is used */
  env?: Record<string, string | undefined>;
}

interface Manifest {
  version: string;
  /** Skill folders this command created */
  skills: string[];
  /** Config files it added the server to */
  mcp: string[];
  /** Codex's config, when the section was appended by this command */
  codexConfig?: string;
  /** Zed's settings, when the server was put there by this command */
  zedSettings?: string;
  editors: Editor[];
}

/** A command and its arguments as one line for cmd.exe. For our own arguments, which hold no % ^ & | < > */
export function cmdLine(command: string, args: string[]): string {
  const quoted = (text: string) => `"${text.replace(/"/g, '\\"')}"`;
  // Node puts the whole line in one more pair of quotes for cmd.exe (/s /c)
  return [command].concat(args).map(quoted).join(' ');
}

/** PowerShell refuses `npx` on many Windows machines (it is a script there); npx.cmd works everywhere on Windows */
export const NPX = process.platform === 'win32' ? 'npx.cmd' : 'npx';

const realShell: Shell = {
  // own: the program talks to the person itself (a sign-in), in this terminal
  run(command, args, env, own) {
    // a .cmd file is run by cmd.exe alone: started directly, Node refuses it
    const byCmd = process.platform === 'win32' && /\.cmd$/i.test(command);
    const result = spawnSync(byCmd ? cmdLine(command, args) : command, byCmd ? [] : args, { shell: byCmd, encoding: 'utf8', env: { ...process.env, ...env }, timeout: RUN_MS, stdio: own ? 'inherit' : 'pipe' });
    if (result.error) {
      return null;
    }
    return { status: result.status, output: `${result.stdout ?? ''}${result.stderr ?? ''}`.trim() };
  },
};

/** The skills as published: next to dist/ in the package, in plugins/ in the repository */
export function bundledSkillsDir(): string {
  return join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'plugins', 'sashido', 'skills');
}

const manifestPath = (home: string) => join(home, '.sashido', 'agents.json');

function readManifest(home: string): Manifest {
  try {
    const m = JSON.parse(readFileSync(manifestPath(home), 'utf8')) as Partial<Manifest>;
    return { version: m.version ?? '', skills: m.skills ?? [], mcp: m.mcp ?? [], editors: m.editors ?? [], codexConfig: m.codexConfig, zedSettings: m.zedSettings };
  } catch {
    return { version: '', skills: [], mcp: [], editors: [] };
  }
}

/** Which of the editors look installed for this user */
export function detectEditors(home: string, shell: Shell, vscode?: string | null): Editor[] {
  const has = (program: string, folder: string) =>
    existsSync(join(home, folder)) || shell.run(program, ['--version']) !== null;
  const code = vscode === undefined ? vscodeCommand(home) : vscode;
  return EDITORS.filter((e) => {
    if (e === 'vscode') {
      return !!code;
    }
    if (e === 'zed') {
      return existsSync(dirname(zedSettingsFile(home)));
    }
    if (e === 'antigravity') {
      return agyCommand(home, shell) !== null;
    }
    return has(e, e === 'claude' ? '.claude' : e === 'cursor' ? '.cursor' : '.codex');
  });
}

/**
 * VS Code's own `code` command, or null. Not simply `code` on the path:
 * Cursor installs a `code` of its own under that name (seen 2026-12-15),
 * so the application is looked for first, and a `code` that leads into
 * another editor is not taken.
 */
export function vscodeCommand(home: string): string | null {
  const inApp = 'Visual Studio Code.app/Contents/Resources/app/bin/code';
  for (const candidate of [join('/Applications', inApp), join(home, 'Applications', inApp)]) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  for (const dir of (process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':')) {
    for (const name of process.platform === 'win32' ? ['code.cmd'] : ['code']) {
      const candidate = join(dir, name);
      try {
        if (existsSync(candidate) && !/cursor|windsurf|grok/i.test(realpathSync(candidate))) {
          return candidate;
        }
      } catch {
        // a link that leads nowhere
      }
    }
  }
  return null;
}

/** Antigravity's command line, `agy`: on the path, or where its installer puts it */
export function agyCommand(home: string, shell: Shell): string | null {
  if (shell.run('agy', ['--version']) !== null) {
    return 'agy';
  }
  const local = join(home, '.local', 'bin', 'agy');
  return existsSync(local) ? local : null;
}

/** Zed's own settings file */
export function zedSettingsFile(home: string): string {
  return process.platform === 'win32'
    ? join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Zed', 'settings.json')
    : join(home, '.config', 'zed', 'settings.json');
}

/** The server as it stands in Zed's settings, with the indent of where it goes */
export const zedEntry = (indent: string) => `${indent}"sashido": {\n${indent}  "url": "${MCP_URL}"\n${indent}}`;

/**
 * Zed's settings with the server put in, or null when it is there already
 * or the file has no place for it. The file is text with comments (people
 * keep notes in it), so the server is written into the text where it
 * belongs and nothing else is touched: it is never parsed and rewritten.
 */
export function zedWithServer(text: string): string | null {
  const servers = /"context_servers"\s*:\s*\{/.exec(text);
  if (servers) {
    const rest = text.slice(servers.index + servers[0].length);
    if (/^\s*"sashido"\s*:/.test(rest) || /[{,]\s*"sashido"\s*:\s*\{/.test(rest.slice(0, rest.indexOf('\n  }') === -1 ? rest.length : rest.indexOf('\n  }')))) {
      return null;
    }
    const empty = /^\s*\}/.test(rest);
    const at = servers.index + servers[0].length;
    return `${text.slice(0, at)}\n${zedEntry('    ')}${empty ? '\n  ' : ','}${empty ? rest.replace(/^\s*/, '') : rest}`;
  }
  if (!text.trim()) {
    return `{\n  "context_servers": {\n${zedEntry('    ')}\n  }\n}\n`;
  }
  // the object's own opening brace: the first one that starts a line (comments stand above it)
  const open = /^\s*\{/m.exec(text);
  if (!open) {
    return null;
  }
  const at = open.index + open[0].length;
  const rest = text.slice(at);
  const empty = /^\s*\}/.test(rest);
  return `${text.slice(0, at)}\n  "context_servers": {\n${zedEntry('    ')}\n  }${empty ? '\n' : ','}${empty ? rest.replace(/^\s*/, '') : rest}`;
}

/** Where VS Code keeps the servers of the user profile */
export function vscodeMcpFile(home: string): string {
  if (process.platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json');
  }
  if (process.platform === 'win32') {
    return join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Code', 'User', 'mcp.json');
  }
  return join(home, '.config', 'Code', 'User', 'mcp.json');
}

/**
 * A skill as other editors need it: the folder and the name carry our
 * prefix (they share the folder with other vendors' skills), and so does
 * every mention of a sibling skill.
 */
export function standaloneSkill(text: string, names: string[]): string {
  let out = text.replace(/^(---\nname: )(.+)$/m, `$1${PREFIX}$2`);
  for (const name of names) {
    out = out.split(`\`${name}\``).join(`\`${PREFIX}${name}\``);
  }
  return out;
}

/**
 * What a skill says first when it was installed by itself (from a skills
 * registry), where nothing has connected the assistant to SashiDo yet.
 */
export const CONNECT_NOTE = [
  '> **These skills use the SashiDo tools.** If no `sashido` tools are available to you, the assistant is not connected yet:',
  '> ask the person to run `npx @sashido/mcp-server@latest install` in a terminal, sign in in the browser that opens, and restart the editor.',
  '> Never ask for a token or a key. More: <https://www.sashido.io/en/docs/developers/agent-setup.md>',
].join('\n');

/**
 * Writes the skills as a skills registry wants them: `<out>/skills/sashido-<name>/`,
 * each standing by itself, with the note on connecting in its SKILL.md.
 * Returns the folders it wrote.
 */
export function exportSkills(skillsDir: string, out: string): string[] {
  const names = listSkills(skillsDir);
  const written: string[] = [];
  for (const name of names) {
    const folder = join(out, 'skills', `${PREFIX}${name}`);
    mkdirSync(folder, { recursive: true });
    for (const file of readdirSync(join(skillsDir, name)).filter((f) => f.endsWith('.md'))) {
      let text = standaloneSkill(readFileSync(join(skillsDir, name, file), 'utf8'), names);
      if (file === 'SKILL.md') {
        text = text.replace(/^(---\n[\s\S]*?\n---\n)/, `$1\n${CONNECT_NOTE}\n`);
      }
      writeFileSync(join(folder, file), text);
    }
    written.push(folder);
  }
  return written;
}

function listSkills(skillsDir: string): string[] {
  return readdirSync(skillsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(skillsDir, d.name, 'SKILL.md')))
    .map((d) => d.name)
    .sort();
}

/** Copies the skills to ~/.agents/skills, which Cursor and Codex both read */
function installSkills(ctx: Ctx, manifest: Manifest): void {
  const names = listSkills(ctx.skillsDir);
  const root = join(ctx.home, '.agents', 'skills');
  let written = 0;
  for (const name of names) {
    const folder = join(root, `${PREFIX}${name}`);
    if (existsSync(folder) && manifest.skills.indexOf(folder) === -1) {
      ctx.log(`  kept ${folder}: it was there before and isn't ours to replace`);
      continue;
    }
    written += 1;
    if (!ctx.dryRun) {
      mkdirSync(folder, { recursive: true });
      // SKILL.md and the pages beside it that it sends the assistant to
      for (const file of readdirSync(join(ctx.skillsDir, name)).filter((f) => f.endsWith('.md'))) {
        writeFileSync(join(folder, file), standaloneSkill(readFileSync(join(ctx.skillsDir, name, file), 'utf8'), names));
      }
      if (manifest.skills.indexOf(folder) === -1) {
        manifest.skills.push(folder);
      }
    }
  }
  // a skill that a newer version dropped or renamed
  // one line: eight paths hid what is left to do (a tester, 2026-12-19)
  ctx.log(`  ${written} skills in ${root}`);
  for (const folder of manifest.skills.slice()) {
    if (names.map((n) => join(root, `${PREFIX}${n}`)).indexOf(folder) === -1) {
      ctx.log(`  removed ${folder}: no longer part of the skills`);
      if (!ctx.dryRun) {
        removeSkillFolder(folder);
        manifest.skills.splice(manifest.skills.indexOf(folder), 1);
      }
    }
  }
}

function removeSkillFolder(folder: string): void {
  // only ever a folder named like ours
  if (folder.split(/[\\/]/).pop()!.indexOf(PREFIX) === 0) {
    rmSync(folder, { recursive: true, force: true });
  }
}

interface Ctx {
  home: string;
  skillsDir: string;
  shell: Shell;
  log: (line: string) => void;
  dryRun: boolean;
  /** An access token is set in the environment: it is used, and nobody signs in */
  withToken: boolean;
  /** A person is at this terminal, so a sign-in can be run here */
  interactive: boolean;
  /** VS Code's own `code` command, or null */
  vscode: string | null;
}

function installClaude(ctx: Ctx, update: boolean): boolean {
  ctx.log('Claude Code: the SashiDo plugin (the connection and the skills)');
  // Installing a plugin that is already there (by this command or by hand)
  // succeeds and leaves it at its old version, so the update always follows.
  const refresh = [
    ['plugin', 'marketplace', 'update', PLUGIN],
    ['plugin', 'update', `${PLUGIN}@${PLUGIN}`],
  ];
  const steps: string[][] = update ? refresh : [['plugin', 'install', PLUGIN, '--marketplace', MARKETPLACE], ...refresh];
  for (const args of steps) {
    ctx.log(`  claude ${args.join(' ')}`);
    if (ctx.dryRun) {
      continue;
    }
    // without it the marketplace is cloned over SSH, which needs a GitHub key
    const result = ctx.shell.run('claude', args, { CLAUDE_CODE_PLUGIN_PREFER_HTTPS: '1' });
    if (!result) {
      ctx.log('  The `claude` command was not found. In Claude Code run: /plugin install sashido --marketplace sashido/sashido-mcp-server');
      return false;
    }
    if (result.status !== 0) {
      ctx.log(`  It failed:\n${result.output}`);
      return false;
    }
  }
  // signing in: the browser opens SashiDo, the person chooses, done
  const inClaude = 'In Claude Code: /reload-plugins, then /mcp, choose sashido and sign in. The browser opens SashiDo and nothing has to be copied.';
  if (ctx.dryRun || !ctx.interactive) {
    ctx.log(`  One step is left, yours. ${inClaude}`);
    return true;
  }
  const now = claudeConnection(ctx.shell);
  if (now.state === 'connected') {
    ctx.log('  Signed in already.');
    return true;
  }
  if (now.state === 'heldUp') {
    ctx.log(`  You already have a SashiDo connection in Claude Code, "${now.by}", added earlier with an access token. Claude Code uses that one, and the new sign-in waits behind it.`);
    ctx.log(now.works ? '  It works, so you can keep it. To sign in with the browser instead:' : '  Its token does not work any more. To sign in with the browser:');
    ctx.log(`    1. ${now.remove}`);
    ctx.log(`    2. ${NPX} @sashido/mcp-server@latest install --claude`);
    return true;
  }
  ctx.log(`  claude mcp login ${CLAUDE_SERVER}`);
  const signedIn = ctx.shell.run('claude', ['mcp', 'login', CLAUDE_SERVER], undefined, true);
  if (signedIn && signedIn.status === 0) {
    ctx.log('  Signed in. In a session that is already open, run /reload-plugins.');
  } else {
    ctx.log(`  The sign-in did not finish here. ${inClaude}`);
  }
  return true;
}

/** The server as Cursor's config holds it: by sign-in, or with the token from the environment when one is set */
export function cursorEntry(withToken: boolean): { url: string; headers?: Record<string, string> } {
  return withToken ? { url: MCP_URL, headers: { Authorization: `Bearer \${env:${TOKEN_ENV}}` } } : { url: MCP_URL };
}

/** Adds the server to the config of Grok Build (ex. Cursor) */
function installCursor(ctx: Ctx, manifest: Manifest): boolean {
  ctx.log('Grok Build (ex. Cursor): the connection');
  const file = join(ctx.home, '.cursor', 'mcp.json');
  const entry = cursorEntry(ctx.withToken);
  let config: { mcpServers?: Record<string, unknown> } = {};
  if (existsSync(file)) {
    try {
      config = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      ctx.log(`  ${file} is not valid JSON, so it was left alone. Add this under "mcpServers" yourself:\n  "sashido": ${JSON.stringify(entry)}`);
      return false;
    }
  }
  const servers = (config.mcpServers = config.mcpServers ?? {});
  const existing = servers.sashido;
  if (existing && JSON.stringify(existing) !== JSON.stringify(entry) && manifest.mcp.indexOf(file) === -1) {
    ctx.log(`  kept the "sashido" server already in ${file}: it isn't ours to replace`);
    return true;
  }
  if (existing && manifest.mcp.indexOf(file) === -1) {
    // the same as ours and there before us: uninstall must leave it
    ctx.log(`  the "sashido" server is already in ${file}`);
    return true;
  }
  ctx.log(`  server "sashido" in ${file}`);
  if (!ctx.dryRun) {
    servers.sashido = entry;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
    if (manifest.mcp.indexOf(file) === -1) {
      manifest.mcp.push(file);
    }
  }
  if (!ctx.withToken) {
    ctx.log('  Next: open its settings, MCP, and press "Needs login" beside sashido. The browser opens SashiDo and nothing has to be copied.');
  }
  return true;
}

/**
 * VS Code: its own command adds the server to the user profile, with the
 * address alone; VS Code signs in when the server is started (tried
 * 2026-12-15: 108 tools after the sign-in). Always by sign-in: a token in
 * the environment is not used here.
 */
function installVsCode(ctx: Ctx, manifest: Manifest): boolean {
  ctx.log('VS Code: the connection');
  if (!ctx.vscode) {
    ctx.log('  VS Code\'s own `code` command was not found. In VS Code run "MCP: Add Server", choose HTTP and give ' + MCP_URL);
    return false;
  }
  const entry = JSON.stringify({ name: 'sashido', type: 'http', url: MCP_URL });
  ctx.log(`  code --add-mcp '${entry}'`);
  if (!ctx.dryRun) {
    const result = ctx.shell.run(ctx.vscode, ['--add-mcp', entry]);
    if (!result || result.status !== 0) {
      ctx.log(`  It failed${result && result.output ? `:\n${result.output}` : ': VS Code\'s command could not be started.'}`);
      ctx.log(`  In VS Code: the Command Palette, "MCP: Add Server", HTTP, and give ${MCP_URL}`);
      return false;
    }
    const file = vscodeMcpFile(ctx.home);
    if (manifest.mcp.indexOf(file) === -1) {
      manifest.mcp.push(file);
    }
  }
  ctx.log('  One step is left, yours. In VS Code: the Command Palette, "MCP: List Servers", sashido, Start Server. It asks to sign in, the browser opens SashiDo, and nothing has to be copied.');
  return true;
}

/**
 * Zed: the server goes into its settings with the address alone; Zed asks
 * to sign in when the server starts (tried 2026-12-15: "Authorization
 * Successful"). Always by sign-in. Zed has no command for it.
 */
function installZed(ctx: Ctx, manifest: Manifest): boolean {
  ctx.log('Zed: the connection');
  const file = zedSettingsFile(ctx.home);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const next = zedWithServer(text);
  if (next === null) {
    if (/"sashido"\s*:/.test(text)) {
      ctx.log(`  kept the "sashido" server already in ${file}`);
      return true;
    }
    ctx.log(`  ${file} has no place we can find for it. In Zed: the agent panel's menu, Add Server, Add Remote Server, and give ${MCP_URL}`);
    return false;
  }
  ctx.log(`  server "sashido" in ${file}`);
  if (!ctx.dryRun) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, next);
    manifest.zedSettings = file;
  }
  ctx.log('  One step is left, yours. In Zed: open the agent panel. It asks to sign in, the browser opens SashiDo, and nothing has to be copied.');
  return true;
}

/**
 * Antigravity: its own command adds the server with the address alone
 * (it writes "serverUrl" into ~/.gemini/config/mcp_config.json). The
 * sign-in is started inside it, and its browser page hands back a code to
 * paste (tried 2026-12-16 with agy 1.5.31: "Authentication successful").
 */
function installAntigravity(ctx: Ctx): boolean {
  ctx.log('Antigravity: the connection');
  const agy = agyCommand(ctx.home, ctx.shell);
  if (!agy) {
    ctx.log(`  Its \`agy\` command was not found. When it is there, run: agy mcp add sashido ${MCP_URL}`);
    return false;
  }
  ctx.log(`  agy mcp add sashido ${MCP_URL}`);
  if (!ctx.dryRun) {
    const result = ctx.shell.run(agy, ['mcp', 'add', 'sashido', MCP_URL]);
    if (!result || result.status !== 0) {
      ctx.log(`  It failed${result ? `:\n${result.output}` : ''}`);
      return false;
    }
  }
  ctx.log('  One step is left, yours. In Antigravity: /mcp, choose sashido, Authenticate. The browser opens SashiDo, then shows a code: paste it back into Antigravity.');
  return true;
}

/** What this command appends to Codex's config when its own command isn't there */
export const CODEX_SECTION = `
# SashiDo MCP server (added by "npx @sashido/mcp-server install")
[mcp_servers.sashido]
url = "${MCP_URL}"
bearer_token_env_var = "${TOKEN_ENV}"
`;
/** The same, for signing in (no token in the environment) */
export const CODEX_SECTION_SIGN_IN = `
# SashiDo MCP server (added by "npx @sashido/mcp-server install")
[mcp_servers.sashido]
url = "${MCP_URL}"
`;

function installCodex(ctx: Ctx, manifest: Manifest): boolean {
  ctx.log('Codex: the connection');
  const args = ['mcp', 'add', 'sashido', '--url', MCP_URL].concat(ctx.withToken ? ['--bearer-token-env-var', TOKEN_ENV] : []);
  // the desktop app has the config and no `codex` command
  if (ctx.shell.run('codex', ['--version']) !== null) {
    ctx.log(`  codex ${args.join(' ')}`);
    if (ctx.dryRun) {
      return true;
    }
    const result = ctx.shell.run('codex', args);
    if (result && result.status === 0) {
      // Codex signs in by itself when it adds a server that asks for it: the browser opens
      // during `codex mcp add`, also without a terminal (tried 2026-12-16), so no second step is run
      if (!ctx.withToken) {
        ctx.log(/logged in/i.test(result.output)
          ? '  Signed in. Start a new Codex session to use it.'
          : '  If the browser did not open to sign in, run: codex mcp login sashido');
      }
      return true;
    }
    ctx.log(`  It failed${result ? `:\n${result.output}` : ''}`);
  }
  const file = join(ctx.home, '.codex', 'config.toml');
  const config = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (/^\s*\[mcp_servers\.sashido\]/m.test(config)) {
    ctx.log(`  kept the [mcp_servers.sashido] section already in ${file}`);
    return true;
  }
  ctx.log(`  section [mcp_servers.sashido] appended to ${file}`);
  if (!ctx.dryRun) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${config}${config && !config.endsWith('\n') ? '\n' : ''}${ctx.withToken ? CODEX_SECTION : CODEX_SECTION_SIGN_IN}`);
    manifest.codexConfig = file;
  }
  if (!ctx.withToken) {
    ctx.log('  Next, in a terminal: codex mcp login sashido');
  }
  return true;
}

function tokenNote(ctx: Ctx, editors: Editor[]): void {
  if (!ctx.withToken || (editors.indexOf('cursor') === -1 && editors.indexOf('codex') === -1)) {
    return;
  }
  ctx.log('');
  ctx.log(`${TOKEN_ENV} is set in this shell, so Grok Build and Codex use that access token and do not sign in.`);
  ctx.log('To sign in instead (nothing to copy, and you choose the apps and permissions on SashiDo\'s screen), unset it and run this command again.');
}

function context(options: InstallOptions): Ctx {
  const home = options.home ?? homedir();
  const log = options.log ?? ((line: string) => console.log(line));
  return {
    home,
    skillsDir: options.skillsDir ?? bundledSkillsDir(),
    shell: options.shell ?? realShell,
    // paths are shown from the home folder, as people write them
    log: (line) => log(line.split(home).join('~')),
    dryRun: !!options.dryRun,
    withToken: !!(options.env ?? process.env)[TOKEN_ENV],
    interactive: options.interactive ?? !!(process.stdin.isTTY && process.stdout.isTTY),
    vscode: options.vscode === undefined ? vscodeCommand(home) : options.vscode,
  };
}

/** Installs for the given editors, or updates what an earlier run installed */
export function install(editors: Editor[], options: InstallOptions = {}): { done: Editor[]; failed: Editor[] } {
  const ctx = context(options);
  const manifest = readManifest(ctx.home);
  const done: Editor[] = [];
  const failed: Editor[] = [];
  ctx.log(`SashiDo for AI coding assistants, version ${SERVER_VERSION}${ctx.dryRun ? ' (dry run: nothing is changed)' : ''}`);
  ctx.log('');

  for (const editor of editors) {
    let ok: boolean;
    if (editor === 'claude') {
      ok = installClaude(ctx, manifest.editors.indexOf('claude') !== -1);
    } else if (editor === 'cursor') {
      ok = installCursor(ctx, manifest);
    } else if (editor === 'vscode') {
      ok = installVsCode(ctx, manifest);
    } else if (editor === 'zed') {
      ok = installZed(ctx, manifest);
    } else if (editor === 'antigravity') {
      ok = installAntigravity(ctx);
    } else {
      ok = installCodex(ctx, manifest);
    }
    (ok ? done : failed).push(editor);
  }
  // ~/.agents/skills is read by Grok Build, Codex and Zed (Zed's docs), and by VS Code for at least
  // one of its harnesses (its reference lists it; not every harness was checked). Claude Code has its plugin.
  if (editors.some((e) => e !== 'claude')) {
    ctx.log('The skills, for Grok Build, Codex, Zed and VS Code');
    installSkills(ctx, manifest);
  }
  tokenNote(ctx, editors);
  // Grok Build also takes in Claude Code's plugins when its own setting says so, and nothing here can read
  // that setting. Its own entry is written all the same: SashiDo there must not depend on a switch.
  if (editors.indexOf('cursor') !== -1 && (done.indexOf('claude') !== -1 || manifest.editors.indexOf('claude') !== -1)) {
    ctx.log('');
    ctx.log('Grok Build may show SashiDo twice: its own server, and the one in Claude Code\'s plugin (when "Include third-party Plugins, Skills, and other configs" is on in its settings).');
    ctx.log('Both work. Keep one: turn the other off in its settings, under MCP.');
  }

  if (!ctx.dryRun) {
    manifest.version = SERVER_VERSION;
    manifest.editors = EDITORS.filter((e) => manifest.editors.indexOf(e) !== -1 || done.indexOf(e) !== -1);
    mkdirSync(dirname(manifestPath(ctx.home)), { recursive: true });
    writeFileSync(manifestPath(ctx.home), `${JSON.stringify(manifest, null, 2)}\n`);
  }
  ctx.log('');
  ctx.log('To update later, run the same command again:  npx @sashido/mcp-server@latest install');
  ctx.log('To check that everything works:               npx @sashido/mcp-server@latest doctor');
  return { done, failed };
}

/** Removes what `install` wrote, and nothing else */
export function uninstall(options: InstallOptions = {}): void {
  const ctx = context(options);
  const manifest = readManifest(ctx.home);
  for (const folder of manifest.skills) {
    ctx.log(`removed ${folder}`);
    if (!ctx.dryRun) {
      removeSkillFolder(folder);
    }
  }
  for (const file of manifest.mcp) {
    try {
      // Cursor keeps them under "mcpServers", VS Code under "servers"
      const config = JSON.parse(readFileSync(file, 'utf8')) as { mcpServers?: Record<string, unknown>; servers?: Record<string, unknown> };
      const holder = config.mcpServers && config.mcpServers.sashido ? config.mcpServers : config.servers && config.servers.sashido ? config.servers : null;
      if (holder) {
        ctx.log(`removed server "sashido" from ${file}`);
        if (!ctx.dryRun) {
          delete holder.sashido;
          writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`);
        }
      }
    } catch {
      ctx.log(`left ${file} alone: it can't be read`);
    }
  }
  if (manifest.editors.indexOf('antigravity') !== -1) {
    const agy = agyCommand(ctx.home, ctx.shell);
    ctx.log('agy mcp remove sashido');
    if (agy && !ctx.dryRun) {
      ctx.shell.run(agy, ['mcp', 'remove', 'sashido']);
    }
  }
  if (manifest.zedSettings && existsSync(manifest.zedSettings)) {
    const text = readFileSync(manifest.zedSettings, 'utf8');
    // only as it was written: a server the person changed since is theirs
    const ours = [`\n${zedEntry('    ')},`, `\n${zedEntry('    ')}`].find((block) => text.indexOf(block) !== -1);
    if (ours) {
      ctx.log(`removed server "sashido" from ${manifest.zedSettings}`);
      if (!ctx.dryRun) {
        writeFileSync(manifest.zedSettings, text.replace(ours, ''));
      }
    } else {
      ctx.log(`left ${manifest.zedSettings} alone: the server was changed since it was added`);
    }
  }
  if (manifest.editors.indexOf('claude') !== -1) {
    ctx.log(`claude plugin uninstall ${PLUGIN}@${PLUGIN}`);
    if (!ctx.dryRun) {
      ctx.shell.run('claude', ['plugin', 'uninstall', `${PLUGIN}@${PLUGIN}`]);
    }
  }
  if (manifest.codexConfig && existsSync(manifest.codexConfig)) {
    const config = readFileSync(manifest.codexConfig, 'utf8');
    const section = config.indexOf(CODEX_SECTION) !== -1 ? CODEX_SECTION : CODEX_SECTION_SIGN_IN;
    if (config.indexOf(section) !== -1) {
      ctx.log(`removed section [mcp_servers.sashido] from ${manifest.codexConfig}`);
      if (!ctx.dryRun) {
        writeFileSync(manifest.codexConfig, config.replace(section, ''));
      }
    } else {
      ctx.log(`left ${manifest.codexConfig} alone: the section was changed since it was added`);
    }
  } else if (manifest.editors.indexOf('codex') !== -1) {
    ctx.log('Codex: if you no longer want it, run: codex mcp remove sashido (or delete [mcp_servers.sashido] from ~/.codex/config.toml).');
  }
  if (!ctx.dryRun) {
    rmSync(manifestPath(ctx.home), { force: true });
  }
}

export function status(options: InstallOptions = {}): void {
  const ctx = context(options);
  const manifest = readManifest(ctx.home);
  if (!manifest.version) {
    ctx.log('Nothing was installed by this command. Run: npx @sashido/mcp-server@latest install');
    return;
  }
  ctx.log(`Installed version ${manifest.version}; this command is version ${SERVER_VERSION}.`);
  ctx.log(`Editors: ${manifest.editors.join(', ') || 'none'}`);
  manifest.skills.forEach((s) => ctx.log(`  skill ${s}${existsSync(s) ? '' : ' (missing)'}`));
  manifest.mcp.forEach((f) => ctx.log(`  server in ${f}`));
  ctx.log(process.env[TOKEN_ENV] ? `${TOKEN_ENV} is set in this shell: the editors use that access token.` : `${TOKEN_ENV} is not set: the editors sign in to SashiDo.`);
}

const USAGE = `Usage: npx @sashido/mcp-server@latest <command> [options]

  install     Connect your editors to SashiDo and give them the SashiDo skills.
              Run it again to update.
  uninstall   Remove what install wrote.
  doctor      Check the whole setup: the server, the token, each editor, the skills.
  status      Show what this command installed.

Options for install and doctor:
  --claude --cursor --codex --vscode --zed --antigravity   Only these editors (default: the ones found on this machine)

Options for install:
  --dry-run                   Say what would be done, change nothing

Without a command it starts the MCP server itself (what an editor runs).`;

/** The command line: `true` when the arguments were a command of ours */
export async function runCommand(argv: string[], options: InstallOptions = {}): Promise<boolean> {
  const command = argv[0];
  const ctx = context({ ...options, dryRun: options.dryRun || argv.indexOf('--dry-run') !== -1 });
  const pass: InstallOptions = { ...options, dryRun: ctx.dryRun };
  if (command === 'help' || command === '--help' || command === '-h') {
    ctx.log(USAGE);
    return true;
  }
  if (command === 'uninstall') {
    uninstall(pass);
    return true;
  }
  if (command === 'status') {
    status(pass);
    return true;
  }
  if (command === 'doctor') {
    const { doctor } = await import('./doctor.js');
    const only = EDITORS.filter((e) => argv.indexOf(`--${e}`) !== -1);
    const healthy = await doctor({ home: ctx.home, shell: ctx.shell, env: process.env, fetch, log: ctx.log, only });
    if (!healthy) {
      process.exitCode = 1;
    }
    return true;
  }
  // for a release: the skills as a registry's repository holds them
  if (command === 'export-skills') {
    const out = argv[1];
    if (!out || out.startsWith('--')) {
      ctx.log('Say where to write them: export-skills <folder>');
      process.exitCode = 1;
      return true;
    }
    for (const folder of exportSkills(ctx.skillsDir, out)) {
      ctx.log(`  skill ${folder}`);
    }
    return true;
  }
  if (command !== 'install' && command !== 'update') {
    return false;
  }
  const asked = EDITORS.filter((e) => argv.indexOf(`--${e}`) !== -1);
  const editors = asked.length ? asked : detectEditors(ctx.home, ctx.shell, ctx.vscode);
  if (!editors.length) {
    ctx.log('No Claude Code, Grok Build (ex. Cursor), Codex, VS Code, Zed or Antigravity was found on this machine. Name one: --claude, --cursor, --codex, --vscode, --zed or --antigravity.');
    process.exitCode = 1;
    return true;
  }
  const { failed } = install(editors, pass);
  if (failed.length) {
    process.exitCode = 1;
  }
  return true;
}
