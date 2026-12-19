#!/usr/bin/env node

import { NPX, runCommand } from '../install/index.js';
import { startStdioServer } from '../transports/stdio.js';

const args = process.argv.slice(2);
const transportArg = args.find((arg) => arg.startsWith('--transport='));
const transport = transportArg?.split('=')[1] ?? 'stdio';

async function main(): Promise<void> {
  try {
    // install, uninstall, status, help: set an editor up instead of serving
    if (await runCommand(args)) {
      return;
    }
    if (transport === 'stdio') {
      // an editor starts it with its input connected; a person at a terminal
      // would look at nothing (a tester took it for frozen, 2026-12-19)
      if (process.stdin.isTTY) {
        console.error(`This is the server an editor starts by itself; it now waits for one. To connect your editor, press Ctrl+C and run:\n  ${NPX} @sashido/mcp-server@latest install`);
      }
      await startStdioServer();
    } else if (transport === 'http') {
      const { startHttpServer } = await import('../transports/http.js');
      await startHttpServer();
    } else {
      console.error(`Unknown transport: ${transport}`);
      console.error('Available transports: stdio, http');
      process.exit(1);
    }
  } catch (error) {
    console.error('Failed to start MCP server:', error);
    process.exit(1);
  }
}

main();
