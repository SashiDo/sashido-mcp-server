import { parseSettings } from './jsonc.js';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { SERVER_VERSION } from '../version.js';
import { compareVersions } from '../upgrade/versions.js';
import { Editor, MCP_URL, NPX, TOKEN_ENV, Shell, detectEditors, vscodeMcpFile, zedSettingsFile } from './index.js';
import { claudeConnection } from './claudeConnection.js';

/**
 * `npx @sashido/mcp-server doctor`: checks the whole setup from end to end
 * and says, for each thing that is off, what to do about it. It reads and
 * asks; it changes nothing.
 *
 * The one thing it sends anywhere is the access token from the environment,
 * to the SashiDo MCP server it is for, to see whether the server takes it.
 */

export type Level = 'ok' | 'warn' | 'fail';

export interface Check {
  level: Level;
  what: string;
  /** What to do, when it isn't ok */
  fix?: string;
}

export interface DoctorOptions {
  home: string;
  shell: Shell;
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  log: (line: string) => void;
  /** Only these editors; default: the ones found on the machine */
  only?: Editor[];
  /** VS Code's own `code` command; null: there is none (default: looked for) */
  vscode?: string | null;
}

const INSTALL = `${NPX} @sashido/mcp-server@latest install`;
const MARK: Record<Level, string> = { ok: '✓', warn: '!', fail: '✗' };

async function serverChecks(o: DoctorOptions): Promise<Check[]> {
  const out: Check[] = [];
  const health = MCP_URL.replace(/\/mcp$/, '/health');
  let current: string | undefined;
  try {
    const res = await o.fetch(health);
    current = ((await res.json()) as { version?: string }).version;
    out.push({ level: 'ok', what: `The SashiDo MCP server answers (version ${current ?? 'unknown'}).` });
  } catch (e) {
    out.push({
      level: 'fail',
      what: `The SashiDo MCP server can't be reached at ${health}: ${e instanceof Error ? e.message : 'no answer'}.`,
      fix: 'Check your connection, a proxy or a firewall, and try again.',
    });
    return out;
  }
  if (current && compareVersions(current, SERVER_VERSION) > 0) {
    out.push({ level: 'warn', what: `This command is version ${SERVER_VERSION}; ${current} is out.`, fix: `Run: ${INSTALL}` });
  }
  return out;
}

async function tokenChecks(o: DoctorOptions, needed: boolean): Promise<Check[]> {
  const token = o.env[TOKEN_ENV];
  if (!token) {
    return [
      {
        level: 'ok',
        what: `${TOKEN_ENV} is not set, and nothing needs it: the editors sign in to SashiDo.${needed ? ' If Grok Build or Codex shows no SashiDo tools, sign in there: "Needs login" in Grok Build\'s MCP settings, or: codex mcp login sashido.' : ''}`,
      },
    ];
  }
  try {
    const res = await o.fetch(MCP_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    if (res.status === 401 || res.status === 403) {
      return [
        {
          level: 'fail',
          what: `The server refuses the token in ${TOKEN_ENV}: it is wrong, expired or revoked.`,
          fix: 'Create a new one in the SashiDo Dashboard (Account > Access Tokens) and replace it in your shell profile.',
        },
      ];
    }
    const body = (await res.json()) as { result?: { tools?: unknown[] } };
    const tools = body.result?.tools?.length;
    if (!res.ok || tools === undefined) {
      return [{ level: 'warn', what: `The server answered ${res.status} to the token in ${TOKEN_ENV}; try again in a minute.` }];
    }
    return [{ level: 'ok', what: `The server takes the token in ${TOKEN_ENV}: it allows ${tools} tools.` }];
  } catch (e) {
    return [{ level: 'warn', what: `The token in ${TOKEN_ENV} could not be tried: ${e instanceof Error ? e.message : 'no answer'}.` }];
  }
}

function claudeChecks(o: DoctorOptions): Check[] {
  const list = o.shell.run('claude', ['plugin', 'list']);
  if (!list) {
    return [{ level: 'warn', what: 'Claude Code: the `claude` command was not found, so the plugin could not be checked.' }];
  }
  const at = list.output.indexOf('sashido@sashido');
  if (at === -1) {
    return [{ level: 'fail', what: 'Claude Code: the SashiDo plugin is not installed.', fix: `Run: ${INSTALL} --claude` }];
  }
  const version = /Version:\s*([0-9.]+)/.exec(list.output.slice(at))?.[1];
  if (version && compareVersions(version, SERVER_VERSION) < 0) {
    return [{ level: 'warn', what: `Claude Code: the SashiDo plugin is version ${version}; ${SERVER_VERSION} is out.`, fix: `Run: ${INSTALL} --claude, then /reload-plugins in Claude Code` }];
  }
  const installed = `Claude Code: the SashiDo plugin is installed${version ? ` (version ${version})` : ''}`;
  const now = claudeConnection(o.shell);
  switch (now.state) {
    case 'connected':
      return [{ level: 'ok', what: `${installed} and signed in.` }];
    case 'needsSignIn':
      return [{ level: 'warn', what: `${installed}, and nobody has signed in yet.`, fix: `Run: ${INSTALL} --claude, or /mcp in Claude Code` }];
    case 'heldUp':
      return [
        {
          level: now.works ? 'warn' : 'fail',
          what: `Claude Code uses an older SashiDo connection, "${now.by}", added with an access token${now.works ? '' : ' that does not work any more'}. The plugin's own sign-in waits behind it.`,
          fix: `To sign in with the browser, run: ${now.remove}, then: ${INSTALL} --claude`,
        },
      ];
    default:
      return [{ level: 'ok', what: `${installed}. It signs in to SashiDo: if its tools are missing, run /mcp in Claude Code and sign in.` }];
  }
}

function cursorChecks(o: DoctorOptions): Check[] {
  const file = join(o.home, '.cursor', 'mcp.json');
  try {
    const servers = (parseSettings(readFileSync(file, 'utf8')) as { mcpServers?: Record<string, { url?: string }> }).mcpServers ?? {};
    if (servers.sashido) {
      return [{ level: 'ok', what: 'Cursor: the `sashido` server is in ~/.cursor/mcp.json.' }];
    }
  } catch {
    // no file, or not JSON: the same advice
  }
  return [{ level: 'fail', what: 'Cursor: no `sashido` server in ~/.cursor/mcp.json.', fix: `Run: ${INSTALL} --cursor` }];
}

function codexChecks(o: DoctorOptions): Check[] {
  const file = join(o.home, '.codex', 'config.toml');
  if (existsSync(file) && /^\s*\[mcp_servers\.sashido\]/m.test(readFileSync(file, 'utf8'))) {
    return [{ level: 'ok', what: 'Codex: the [mcp_servers.sashido] section is in ~/.codex/config.toml.' }];
  }
  return [{ level: 'fail', what: 'Codex: no [mcp_servers.sashido] section in ~/.codex/config.toml.', fix: `Run: ${INSTALL} --codex` }];
}

function vscodeChecks(o: DoctorOptions): Check[] {
  try {
    const servers = (parseSettings(readFileSync(vscodeMcpFile(o.home), 'utf8')) as { servers?: Record<string, unknown> }).servers ?? {};
    if (servers.sashido) {
      return [{ level: 'ok', what: 'VS Code: the `sashido` server is in the user profile. It signs in when it is started ("MCP: List Servers").' }];
    }
  } catch {
    // no file, or not JSON: the same advice
  }
  return [{ level: 'fail', what: 'VS Code: no `sashido` server in the user profile.', fix: `Run: ${INSTALL} --vscode` }];
}

function zedChecks(o: DoctorOptions): Check[] {
  const file = zedSettingsFile(o.home);
  if (existsSync(file) && /"context_servers"[\s\S]*"sashido"\s*:/.test(readFileSync(file, 'utf8'))) {
    return [{ level: 'ok', what: 'Zed: the `sashido` server is in its settings. It signs in when the agent panel is opened.' }];
  }
  return [{ level: 'fail', what: 'Zed: no `sashido` server in its settings.', fix: `Run: ${INSTALL} --zed` }];
}

function skillChecks(o: DoctorOptions): Check[] {
  const entry = join(o.home, '.agents', 'skills', 'sashido-backend', 'SKILL.md');
  if (!existsSync(entry)) {
    return [{ level: 'fail', what: 'The SashiDo skills are not in ~/.agents/skills (Grok Build, Codex, Zed and VS Code read them there).', fix: `Run: ${INSTALL}` }];
  }
  const version = /These skills are version ([0-9.]+)\./.exec(readFileSync(entry, 'utf8'))?.[1];
  if (!version || compareVersions(version, SERVER_VERSION) < 0) {
    return [{ level: 'warn', what: `The SashiDo skills in ~/.agents/skills are version ${version ?? 'unknown'}; ${SERVER_VERSION} is out.`, fix: `Run: ${INSTALL}` }];
  }
  return [{ level: 'ok', what: `The SashiDo skills are in ~/.agents/skills (version ${version}).` }];
}

/** Runs every check and prints them; `true` when nothing failed */
export async function doctor(o: DoctorOptions): Promise<boolean> {
  const editors = o.only && o.only.length ? o.only : detectEditors(o.home, o.shell, o.vscode);
  const others = editors.indexOf('cursor') !== -1 || editors.indexOf('codex') !== -1;
  // every editor but Claude Code (which has its plugin) reads the skills from ~/.agents/skills
  const withSkills = editors.some((e) => e !== 'claude');
  const checks: Check[] = [...(await serverChecks(o))];
  if (!editors.length) {
    checks.push({ level: 'fail', what: 'No Claude Code, Cursor or Codex was found on this machine.', fix: 'Install one of them, then run: ' + INSTALL });
  }
  if (editors.indexOf('claude') !== -1) {
    checks.push(...claudeChecks(o));
  }
  if (editors.indexOf('cursor') !== -1) {
    checks.push(...cursorChecks(o));
  }
  if (editors.indexOf('codex') !== -1) {
    checks.push(...codexChecks(o));
  }
  if (editors.indexOf('cursor') !== -1 && editors.indexOf('claude') !== -1) {
    checks.push({ level: 'ok', what: 'Grok Build and Claude Code are both here: if Grok Build shows SashiDo twice (its own server and Claude Code\'s plugin), both work; turn one off in its settings, under MCP.' });
  }
  if (editors.indexOf('vscode') !== -1) {
    checks.push(...vscodeChecks(o));
  }
  if (editors.indexOf('zed') !== -1) {
    checks.push(...zedChecks(o));
  }
  if (editors.indexOf('antigravity') !== -1) {
    const list = o.shell.run('agy', ['mcp', 'list']) ?? o.shell.run(join(o.home, '.local', 'bin', 'agy'), ['mcp', 'list']);
    checks.push(list && /\bsashido\b/.test(list.output)
      ? { level: 'ok', what: 'Antigravity: the `sashido` server is added. It signs in from /mcp inside it.' }
      : { level: 'fail', what: 'Antigravity: no `sashido` server.', fix: `Run: ${INSTALL} --antigravity` });
  }
  if (withSkills) {
    checks.push(...skillChecks(o));
  }
  // a token that fails is only worth trying when the server is there
  if (checks[0]!.level !== 'fail') {
    checks.push(...(await tokenChecks(o, others)));
  }

  o.log(`SashiDo for AI coding assistants: checking the setup (this command is version ${SERVER_VERSION})`);
  o.log('');
  for (const c of checks) {
    o.log(`${MARK[c.level]} ${c.what}`);
    if (c.fix) {
      o.log(`    ${c.fix}`);
    }
  }
  const failed = checks.filter((c) => c.level === 'fail').length;
  const warned = checks.filter((c) => c.level === 'warn').length;
  o.log('');
  o.log(
    failed || warned
      ? `${failed ? `${failed} to fix` : ''}${failed && warned ? ', ' : ''}${warned ? `${warned} worth a look` : ''}.`
      : 'Everything is in place. Ask your assistant: "Which SashiDo apps do I have?"',
  );
  return failed === 0;
}
