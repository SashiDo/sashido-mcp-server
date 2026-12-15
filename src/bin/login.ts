#!/usr/bin/env node

// Signing in is done by the editor itself, in the browser, on SashiDo's
// own screen. This command only says how.

console.log(`
SashiDo: connect your AI assistant by signing in.

  npx @sashido/mcp-server@latest install

It connects Claude Code, Grok Build (ex. Cursor) and Codex on this machine.
The browser opens SashiDo, you choose the apps and what the assistant may do,
and nothing has to be copied.

For scripts and CI, an access token still works: create one in the SashiDo
Dashboard (Account > Access Tokens) and set SASHIDO_ACCESS_TOKEN.
`);
