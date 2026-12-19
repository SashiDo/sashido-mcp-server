import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { findFile } from "./files.js";
import { size } from "./format.js";
import { findSecrets, refusal } from "./secrets.js";

export interface Edit {
  old_text: string;
  new_text: string;
  all?: boolean;
}

const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
const failed = (t: string) => ({ ...text(t), isError: true });

const lineAt = (content: string, index: number) => content.slice(0, index).split("\n").length;

/** Where a text stands in a file, every place, none overlapping another */
function placesOf(content: string, wanted: string): number[] {
  const places: number[] = [];
  for (let at = content.indexOf(wanted); at !== -1; at = content.indexOf(wanted, at + wanted.length)) {
    places.push(at);
  }
  return places;
}

/**
 * The file with the changes made, one after the other: each one sees what the
 * ones before it did. Throws when one cannot be made, so it is all or nothing.
 */
export function withEdits(original: string, edits: Edit[]): string {
  // a file with Windows line ends keeps them, whatever the edits are written with
  const windows = original.includes("\r\n");
  const ends = (t: string) => (windows ? t.replace(/\r?\n/g, "\r\n") : t);
  return edits.reduce((content, edit, index) => {
    const which = edits.length > 1 ? `Change ${index + 1} of ${edits.length}: ` : "";
    const wanted = ends(edit.old_text);
    const places = placesOf(content, wanted);
    if (!places.length) {
      throw new Error(`${which}old_text is not in the file. It must be there exactly, spaces and line ends too: read_code_file shows the file as it is now.`);
    }
    if (places.length > 1 && !edit.all) {
      const lines = places.slice(0, 10).map((at) => lineAt(content, at)).join(", ");
      throw new Error(`${which}old_text is in the file ${places.length} times (lines ${lines}${places.length > 10 ? ", …" : ""}). Give more of the text around the one you mean, or all: true to change every one.`);
    }
    // not String.replace: it reads $& and $1 in the new text as its own signs
    return content.split(wanted).join(ends(edit.new_text));
  }, original);
}

/** What in the new file looks like a secret and was not in the file before */
function newSecrets(before: string, after: string) {
  const lines = new Set(before.split("\n"));
  const now = after.split("\n");
  return findSecrets(after).filter((found) => !lines.has(now[found.line - 1]!));
}

export function registerCodeEdit(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "edit_code_file",
    "Change a part of a file of the app's code and keep the rest as it is: give the text to replace and the new text, as many changes as you like in one call. Much faster than writing a file again with write_code_file, because only what changes is sent; use it for every change to a file that is already there. It starts from the draft's copy, or from the repository's when the draft does not hold the file, and the result goes into the draft: apply_code loads it into the running app. Either every change is made or none is. Never put a key, a password or another secret in a file; one that adds a secret is refused.",
    {
      appObjectId: z.string().describe("The application object ID"),
      path: z.string().describe('The file\'s path in the app\'s repository, e.g. "public/index.html" or "cloud/main.js"'),
      edits: z
        .array(
          z.object({
            old_text: z.string().min(1).describe("The text as it is in the file now, exactly; enough of it to be found in one place only"),
            new_text: z.string().describe("The text to put in its place; empty removes it"),
            all: z.boolean().optional().describe("Change every place where old_text is found (default: it must be in one place only)"),
          }),
        )
        .min(1)
        .max(50)
        .describe("The changes, made in this order"),
      allowSecretLookalike: z
        .boolean()
        .optional()
        .describe("Make the change although something in it looks like a secret. Only for a value that is not one, checked with the person"),
    },
    async (args) => {
      const client = ctx.sashido();
      const found = await findFile(client, args.appObjectId, args.path);
      if (found.from === "nowhere") {
        return failed(
          found.unknown
            ? `Not changed: ${args.path} is not in the draft, and the app's container could not say whether the repository has it. read_cloud_code reads the repository's server code; write_code_file writes the whole file.`
            : `Not changed: ${args.path} is neither in the draft nor in the app's repository. write_code_file makes a new file.`,
        );
      }
      const { content, encoding } = found.file;
      if (encoding !== "utf8" || content === undefined) {
        return failed(`Not changed: ${args.path} is not text, or is too large to read.`);
      }
      let next: string;
      try {
        next = withEdits(content, args.edits);
      } catch (error) {
        return failed(`Not changed: ${args.path}. ${(error as Error).message}`);
      }
      if (next === content) {
        return text(`${args.path} is already like this: nothing was written.`);
      }
      const secrets = args.allowSecretLookalike ? [] : newSecrets(content, next);
      if (secrets.length) {
        return failed(refusal(args.path, secrets));
      }
      const change = await client.writeCodeFile(args.appObjectId, { path: args.path, content: next });
      const from = found.from === "repository" ? " It started from the repository's copy." : "";
      return text(
        `Changed ${change.path} (${args.edits.length === 1 ? "1 change" : `${args.edits.length} changes`}, now ${size(change.size)}), draft version ${change.version}.${from} It does not run yet: apply_code loads the draft into the running app.`,
      );
    },
  );
}
