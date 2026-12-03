import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { findSecrets } from "./secrets.js";
import { size } from "./format.js";

/**
 * Writing code into the draft from the person's disk: a file, or a whole
 * folder such as the output of a frontend's build. Only on the local
 * server, which runs on the person's machine; the content goes from the
 * disk to the API without passing through the assistant, so a page of
 * 30 KB is not typed out again and costs nothing to send.
 */

const MAX_FILES = 500;
const SKIPPED = new Set(["node_modules", ".git", ".DS_Store"]);
const TEXT = /\.(js|mjs|cjs|ts|tsx|jsx|json|html?|css|svg|txt|md|xml|map|webmanifest|ya?ml|csv)$/i;

export interface LocalFile {
  /** on the disk */
  from: string;
  /** in the app's code: cloud/…, public/… */
  to: string;
}

/** The files a path stands for, each with its place in the app's code */
export function collect(localPath: string, to: string): LocalFile[] {
  const stat = fs.statSync(localPath);
  if (stat.isFile()) {
    // "public/" keeps the file's name; "public/index.html" names it
    return [{ from: localPath, to: to.endsWith("/") ? to + path.basename(localPath) : to }];
  }
  const base = to.replace(/\/+$/, "");
  const files: LocalFile[] = [];
  const walk = (dir: string, relative: string) => {
    for (const name of fs.readdirSync(dir).sort()) {
      if (SKIPPED.has(name) || name.startsWith(".")) {
        continue;
      }
      const full = path.join(dir, name);
      const inner = relative ? `${relative}/${name}` : name;
      const entry = fs.lstatSync(full);
      if (entry.isDirectory()) {
        walk(full, inner);
      } else if (entry.isFile()) {
        files.push({ from: full, to: `${base}/${inner}` });
      }
    }
  };
  walk(localPath, "");
  return files;
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });

export function registerCodeFromPath(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "write_code_from_path",
    "Write a file or a whole folder from the person's disk into the app's code draft: a page you already have as a file, or the output folder of a frontend's build (dist/, build/, out/) under public/. Use it instead of write_code_file whenever the content is on disk: nothing is typed again. Hidden files, node_modules and .git are left out. A file that holds what looks like a secret is not written. Nothing runs yet: apply_code loads the draft. Only on the local server.",
    {
      appObjectId: z.string().describe("The application object ID"),
      localPath: z.string().describe('Absolute path of the file or folder on the disk, e.g. "/Users/me/site/dist"'),
      to: z
        .string()
        .describe('Where it goes in the app\'s code. For a folder: the folder to put its content in, e.g. "public". For a file: its path, e.g. "public/index.html", or a folder ending in "/" to keep its name'),
    },
    async (args) => {
      if (!path.isAbsolute(args.localPath) || !fs.existsSync(args.localPath)) {
        return { ...text(`Nothing was written: there is no file or folder at ${args.localPath} (give an absolute path).`), isError: true };
      }
      const files = collect(args.localPath, args.to);
      if (!files.length) {
        return { ...text(`Nothing was written: ${args.localPath} holds no files.`), isError: true };
      }
      if (files.length > MAX_FILES) {
        return {
          ...text(`Nothing was written: ${files.length} files, and one call writes up to ${MAX_FILES}. Is this the build's output folder, and not the project with its sources?`),
          isError: true,
        };
      }
      const client = ctx.sashido();
      const written: string[] = [];
      const refused: string[] = [];
      let bytes = 0;
      let version = 0;
      for (const file of files) {
        const data = fs.readFileSync(file.from);
        const isText = TEXT.test(file.from) && data.indexOf(0) === -1;
        if (isText) {
          const secrets = findSecrets(data.toString("utf8"));
          if (secrets.length) {
            refused.push(`  ${file.to}: looks like it holds a secret (line ${secrets[0]!.line}: ${secrets[0]!.what})`);
            continue;
          }
        }
        try {
          const change = await client.writeCodeFile(args.appObjectId, {
            path: file.to,
            content: isText ? data.toString("utf8") : data.toString("base64"),
            encoding: isText ? "utf8" : "base64",
          });
          version = change.version;
          bytes += data.length;
          written.push(`  ${file.to}  ${size(data.length)}`);
        } catch (error) {
          refused.push(`  ${file.to}: ${(error as Error).message}`);
        }
      }
      const lines = [`Wrote ${written.length} of ${files.length} file${files.length === 1 ? "" : "s"} (${size(bytes)}) to the draft${version ? `, now version ${version}` : ""}.`];
      lines.push(...written.slice(0, 40));
      if (written.length > 40) {
        lines.push(`  … and ${written.length - 40} more`);
      }
      if (refused.length) {
        lines.push("Not written:", ...refused);
      }
      if (written.length) {
        lines.push("It does not run yet: apply_code loads the draft into the running app.");
      }
      return { ...text(lines.join("\n")), isError: written.length === 0 };
    },
  );
}
