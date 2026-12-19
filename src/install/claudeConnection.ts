// How Claude Code stands with SashiDo: signed in, waiting for a sign-in, or
// held up by an older connection.
//
// Claude Code keeps one server for an address. Whoever once added SashiDo by
// hand (`claude mcp add ... https://mcp.sashido.io/mcp`, with a token) has
// that one, and the plugin's own server is left out without a word: signing
// in answers 'No MCP server named "plugin:sashido:sashido"'. Met by a tester
// on 19 December 2026, and the same on a clean machine with such a server.

import { CLAUDE_SERVER, MCP_URL, Shell } from './index.js';

export type ClaudeConnection =
  | { state: 'connected' }
  | { state: 'needsSignIn' }
  /** The plugin's server is left out because this one has the same address */
  | { state: 'heldUp'; by: string; works: boolean; remove: string }
  /** Not there, and no other server explains it */
  | { state: 'missing' }
  /** Claude Code did not say */
  | { state: 'unknown' };

const signedIn = (text: string) => /\bConnected\b/.test(text) && !/Needs authentication|Failed to connect/.test(text);

/** The name of another server with our address, from `claude mcp list` */
export function otherServer(list: string): { name: string; works: boolean } | null {
  for (const line of list.split(/\r?\n/)) {
    const at = line.indexOf(`: ${MCP_URL}`);
    const name = at > 0 ? line.slice(0, at).trim() : '';
    if (name && name !== CLAUDE_SERVER) {
      return { name, works: signedIn(line) };
    }
  }
  return null;
}

/** The command Claude Code itself gives for removing a server, or the plain one */
export function removeCommand(details: string, name: string): string {
  const said = /claude mcp remove .+/.exec(details)?.[0]?.trim();
  return said ?? `claude mcp remove "${name}"`;
}

export function claudeConnection(shell: Shell): ClaudeConnection {
  const own = shell.run('claude', ['mcp', 'get', CLAUDE_SERVER]);
  if (!own) {
    return { state: 'unknown' };
  }
  if (own.status === 0) {
    if (/Needs authentication/.test(own.output)) {
      return { state: 'needsSignIn' };
    }
    return signedIn(own.output) ? { state: 'connected' } : { state: 'unknown' };
  }
  const list = shell.run('claude', ['mcp', 'list']);
  const other = list ? otherServer(list.output) : null;
  if (!other) {
    return { state: 'missing' };
  }
  const details = shell.run('claude', ['mcp', 'get', other.name]);
  return { state: 'heldUp', by: other.name, works: other.works, remove: removeCommand(details?.output ?? '', other.name) };
}
