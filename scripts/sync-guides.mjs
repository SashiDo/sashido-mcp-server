#!/usr/bin/env node
// Brings the Dashboard guides for AI agents into the server, so the tool
// dashboard_guide can hand an agent the one it needs.
//
//   node scripts/sync-guides.mjs <path to the guides>   (the folder with NN-name.agents.md)
//
// The guides are written in their own repository, SashiDo/dashboard-guides
// (folder guides/). Run this before a release and commit what it writes,
// src/guides/content.ts: the server then carries the guides of its own
// version, the hosted one and an installed one alike, and nothing is
// fetched while it runs.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const from = process.argv[2];
if (!from) {
  console.error("Usage: node scripts/sync-guides.mjs <path to the guides folder>");
  process.exit(1);
}

const files = readdirSync(from)
  .filter((name) => /^\d+-[a-z0-9-]+\.agents\.md$/.test(name))
  .sort();
if (!files.length) {
  console.error(`No NN-name.agents.md files in ${from}`);
  process.exit(1);
}

const guides = files.map((name) => {
  const text = readFileSync(join(from, name), "utf8").trim() + "\n";
  const id = name.replace(/^\d+-/, "").replace(/\.agents\.md$/, "");
  const heading = /^#\s+(.+)$/m.exec(text);
  const title = (heading ? heading[1] : id).replace(/:\s*for AI agents\s*$/i, "").trim();
  return { id, title, text };
});

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "guides", "content.ts");
writeFileSync(
  out,
  "// Written by scripts/sync-guides.mjs from SashiDo/dashboard-guides. Do not edit here:\n" +
    "// change the guide in its repository and run the script again.\n" +
    "export interface Guide {\n  /** Its short name: \"backups\", \"data-browser\" */\n  id: string;\n  title: string;\n  /** The guide for AI agents, as markdown */\n  text: string;\n}\n\n" +
    `export const GUIDES: Guide[] = ${JSON.stringify(guides, null, 2)};\n`,
);
console.log(`${guides.length} guides, ${guides.reduce((n, g) => n + g.text.length, 0)} characters -> src/guides/content.ts`);
