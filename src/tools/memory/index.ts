import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { AppMemory, AppMemoryChange, AppMemoryNote } from "../../client/sashido.js";

// The memory of an app: rules the person agreed to, decisions with their
// reason, and how the app is built. It outlives the conversation and the
// assistant: whoever works on the app next reads it first, and keeps it true.

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });
const appObjectId = z.string().describe("The application object ID");

const TITLES: Record<string, string> = {
  rule: "Rules (the person agreed to these: follow them)",
  decision: "Decisions (already taken; do not reopen without a reason)",
  fact: "How the app is built",
};

const day = (iso: string) => String(iso).slice(0, 10);

function line(note: AppMemoryNote): string {
  const by = note.by.client && note.by.client !== "api" ? note.by.client : note.by.tokenName || note.by.name || "";
  const why = note.why ? ` Why: ${note.why}` : "";
  return `- [${note.id}] ${note.text}${why} (${[by, day(note.updatedAt)].filter(Boolean).join(", ")})`;
}

/** The whole memory, as an assistant should read it before it works */
export function describeMemory(appName: string, memory: AppMemory): string {
  if (!memory.notes.length) {
    return [
      `The memory of "${appName}" is empty.`,
      "As you work, remember what the next conversation will need: what was decided and why, how the app is built, and the rules the person states.",
    ].join("\n");
  }
  const out = [`The memory of "${appName}" (${memory.notes.length} of at most ${memory.limits.maxNotes} notes):`];
  ["rule", "decision", "fact"].forEach((kind) => {
    const notes = memory.notes.filter((note) => note.kind === kind);
    if (notes.length) {
      out.push("", `${TITLES[kind]}:`, ...notes.map(line));
    }
  });
  out.push(
    "",
    "Keep it true while you work: when you see that a note is out of date, contradicts another or says what another says, fix it with revise_memory (rewrite, or retire). When what the person asks goes against a rule, say so before you do it.",
  );
  return out.join("\n");
}

/** A short pointer to the memory, added to what other tools say */
export function memoryHint(memory: AppMemory): string {
  const rules = memory.notes.filter((note) => note.kind === "rule");
  if (!memory.notes.length) {
    return "";
  }
  const head = `This app has a memory (${memory.notes.length} notes). Read it with get_app_memory before you change anything.`;
  return rules.length ? [head, "Its rules:", ...rules.map((note) => `- ${note.text}`)].join("\n") : head;
}

function describeChange(change: AppMemoryChange, done: string): string {
  if (change.waiting) {
    return [`Not in the memory yet. ${change.waiting.next}`, `Request: ${change.waiting.requestId}`].join("\n");
  }
  return change.note ? `${done}: [${change.note.id}] ${change.note.text}` : done;
}

export function registerMemoryTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "get_app_memory",
    "What is known about an app from earlier work, by you or anyone: the rules the person agreed to, the decisions taken with their reasons, and how the app is built. Read it before you change anything in an app, and again when a conversation is long. Rules are to be followed; when the person asks for something that goes against one, tell them before doing it.",
    { appObjectId },
    async (args) => {
      const [memory, name] = await Promise.all([ctx.sashido().getAppMemory(args.appObjectId), ctx.appName(args.appObjectId)]);
      return text(describeMemory(name, memory));
    },
  );

  server.tool(
    "remember",
    "Write one thing into the app's memory, for the next conversation and the next assistant. kind \"decision\": something decided while working, with why (\"guests sign in by a link, no password: they come once\"). kind \"fact\": how the app is built, the context a good decision needs (classes, indexes, which variable a service reads). kind \"rule\": what must hold from now on; only what the person stated or agreed to in this conversation, sent with agreed: true. Propose a rule when the person corrects you or states a preference that will matter again: say it back in one sentence and ask. One note says one thing, in a sentence or two. Never a secret's value: say where it is kept. Do not ask before remembering a decision or a fact; say in one line that you did.",
    {
      appObjectId,
      kind: z.enum(["rule", "decision", "fact"]),
      text: z.string().describe("What to remember: one thing, in a sentence or two, understandable without this conversation"),
      why: z.string().optional().describe("The reason, in a sentence: what makes it right, so that it can be judged again later"),
      agreed: z.boolean().optional().describe("rule only: true when the person stated it or said yes to it in this conversation"),
    },
    async (args) => {
      const change = await ctx.sashido().addAppMemory(args.appObjectId, {
        kind: args.kind,
        text: args.text,
        why: args.why,
        agreed: args.agreed,
      });
      return text(describeChange(change, "Remembered"));
    },
  );

  server.tool(
    "revise_memory",
    "Keep the app's memory true: rewrite a note that is out of date, or retire one that no longer holds, contradicts a newer one, or repeats another. Do it when you notice it, without being asked, and say in one line what you changed. Two notes that say the same: rewrite one to say it well and retire the other. Changing or retiring a rule needs the person: say what and why, and send agreed: true when they say yes.",
    {
      appObjectId,
      noteId: z.string().describe("The note, by the id in square brackets in get_app_memory"),
      text: z.string().optional().describe("The new wording; leave out to keep it"),
      why: z.string().optional().describe("The new reason; leave out to keep it"),
      retire: z.boolean().optional().describe("true: the note no longer holds and will no longer be told"),
      reason: z.string().optional().describe("Why it is changed or retired, in a sentence"),
      agreed: z.boolean().optional().describe("for a rule: true when the person said yes to this change in this conversation"),
    },
    async (args) => {
      const change = await ctx.sashido().reviseAppMemory(args.appObjectId, args.noteId, {
        text: args.text,
        why: args.why,
        retire: args.retire,
        reason: args.reason,
        agreed: args.agreed,
      });
      return text(describeChange(change, args.retire ? "Retired" : "Rewritten"));
    },
  );
}
