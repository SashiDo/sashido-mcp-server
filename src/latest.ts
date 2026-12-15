import { SERVER_VERSION } from './version.js';

/*
 * Keeping people current (the owner, 2026-12-15: "the customer should always
 * have what is current; if they have to update the MCP server, we tell them
 * what to do").
 *
 * The hosted server is always the newest. A copy that runs on somebody's
 * machine (Claude Desktop, Cursor, an `npx` that was cached months ago) is
 * whatever it was when it was installed, and had no way to know. At its
 * start it asks the hosted server which version is out; when its own is
 * older, the agent is told, in the server's instructions, what to say to
 * the person and what they should do.
 *
 * It is one small public request, without the token, that waits a second
 * and a half at most and never stops the start. SASHIDO_NO_UPDATE_CHECK=1
 * turns it off.
 */

export const NEWEST_URL = 'https://mcp.sashido.io/health';
export const INSTALL_COMMAND = 'npx @sashido/mcp-server@latest install';
const WAIT_MS = 1500;

const parts = (version: string): number[] | null => {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(String(version || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};

/** Is `mine` an older version than `newest`? False when either cannot be read. */
export function isOlder(mine: string, newest: string): boolean {
  const a = parts(mine);
  const b = parts(newest);
  if (!a || !b) {
    return false;
  }
  for (let i = 0; i < 3; i++) {
    if (a[i]! !== b[i]!) {
      return a[i]! < b[i]!;
    }
  }
  return false;
}

/** The version the hosted server runs, or null when it cannot be asked. Never throws. */
export async function newestVersion(
  ask: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<string | null> {
  if (env['SASHIDO_NO_UPDATE_CHECK'] === '1' || env['SASHIDO_NO_UPDATE_CHECK'] === 'true') {
    return null;
  }
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), WAIT_MS);
  try {
    const answer = await ask(NEWEST_URL, { signal: stop.signal, headers: { accept: 'application/json' } });
    if (!answer.ok) {
      return null;
    }
    const body = (await answer.json()) as { version?: unknown };
    return typeof body.version === 'string' && parts(body.version) ? body.version : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * What the agent is told when this copy is older than what is out; '' when
 * it is current or the newest is not known.
 */
export function updateNote(newest: string | null, mine: string = SERVER_VERSION): string {
  if (!newest || !isOlder(mine, newest)) {
    return '';
  }
  return [
    `This copy of the SashiDo MCP server is version ${mine}; ${newest} is out, with fixes and tools this one does not have.`,
    'Tell the person once, at a natural pause and not in the middle of something urgent:',
    `that a newer SashiDo MCP server is out; that one command updates the server, the connection and the SashiDo skills for Claude Code, Cursor and Codex: "${INSTALL_COMMAND}";`,
    'and that the editor or assistant has to be restarted afterwards (a new session) for the new version to be used.',
    'Offer to run the command for them, and run it only after their yes. If this server was added by hand with a fixed version (for example "@sashido/mcp-server@0.6.0" in a config file), say that the number in that file has to be changed to "@latest".',
    'Then go on with the job: what they asked for comes first.',
  ].join(' ');
}

/** The note for this copy, asked once at the start */
export async function updateNoteForThisCopy(env: Record<string, string | undefined> = process.env): Promise<string> {
  // the tests start servers too: they ask nobody
  if (env['VITEST'] || env['NODE_ENV'] === 'test') {
    return '';
  }
  return updateNote(await newestVersion());
}
