import { z } from "zod";
import { ToolContext, ToolServer } from "../../context.js";
import { PushDraftBody } from "../../client/pushDrafts.js";
import { SashidoApiError } from "../../client/sashido.js";
import { WHERE, describeDraft, describeWritten } from "./format.js";

// Push drafts: how an assistant gets a push to real people. It writes the
// message; the person looks it over in the Dashboard, with a preview, and
// sends it. No tool here sends anything, and none can mark a draft sent.

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

// the API's refusals about a draft itself (not about the token's scopes)
const DRAFT_REFUSAL_CODE = 330;

const appObjectId = z.string().describe("The application object ID");
const draftId = z.string().describe("The draft's id, from draft_push, list_push_drafts or a push that was held");

const MESSAGE_SHAPE = {
  alert: z.string().optional().describe("The notification's text. Give this or data, not both"),
  data: z
    .record(z.unknown())
    .optional()
    .describe(
      'The whole payload instead of alert, for a title, a silent push or custom data: an object, e.g. {"alert": "Sale ends tonight", "title": "Shop", "badge": 1} or {"content-available": 1}. At most 4096 bytes as JSON',
    ),
  title: z
    .string()
    .optional()
    .describe("A short label for the draft, so the person finds it (up to 80 characters). It is not the notification's title: that goes in data.title"),
  audienceId: z.string().optional().describe("A saved audience to send to: its id, from list_audiences"),
};

interface MessageArgs {
  alert?: string;
  data?: Record<string, unknown>;
  title?: string;
  audienceId?: string;
}

/** The draft as the API takes it, or why it can't be written as asked */
export function draftBody(args: MessageArgs): PushDraftBody | string {
  const hasData = !!args.data && Object.keys(args.data).length > 0;
  const alert = (args.alert || "").trim();
  if (alert && hasData) {
    return "Error: give alert or data, not both. With data, the text goes in data.alert.";
  }
  if (!alert && !hasData) {
    return 'Error: nothing to write. Give alert (the text), or data (the whole payload, e.g. {"alert": "...", "title": "..."}).';
  }
  const body: PushDraftBody = { payload: hasData ? args.data! : { alert: args.alert! } };
  if (args.audienceId) {
    body.audienceId = args.audienceId;
  }
  if (args.title) {
    body.title = args.title;
  }
  return body;
}

export function registerPushDraftTools(server: ToolServer, ctx: ToolContext): void {
  server.tool(
    "draft_push",
    `Write a push notification as a draft for the person to review and send. This is the normal way to get a push out for someone, and it sends nothing: the person sees the draft in the ${WHERE}, with a preview, and sends it there themselves, or discards it. Use it instead of send_push unless the person told you to send directly. Give the message as alert (plain text) or as data (the whole payload), and optionally a saved audience; a draft never carries a filter or channels, so say in your reply whom the push is meant for. An app holds at most 20 drafts that are not sent yet, and a draft nobody sends or discards is removed after 30 days.`,
    { appObjectId, ...MESSAGE_SHAPE },
    async (args) => {
      const body = draftBody(args);
      if (typeof body === "string") {
        return text(body);
      }
      const draft = await ctx.sashido().createPushDraft(args.appObjectId, body);
      return text(describeWritten(draft, await ctx.appName(args.appObjectId), false));
    },
  );

  server.tool(
    "list_push_drafts",
    "The push drafts of an app that are not sent or discarded yet, the newest first: the ones written with draft_push or in the Dashboard, and the pushes an assistant tried to send that wait for the person. For a draft that was sent or discarded, ask get_push_draft with its id.",
    { appObjectId },
    async (args) => {
      const drafts = await ctx.sashido().listPushDrafts(args.appObjectId);
      if (!drafts.length) {
        return text("No push drafts wait in this app. draft_push writes one.");
      }
      return text(
        [`Push drafts that are not sent (${drafts.length}). The person sends them in the ${WHERE}.`]
          .concat(drafts.map(describeDraft))
          .join("\n\n"),
      );
    },
  );

  server.tool(
    "get_push_draft",
    "What became of a push draft: still a draft, waiting for the person, sent (with the id of the push, which get_push_status takes) or discarded, and what it says. Do not call it in a loop: ask once after the person says they looked at it.",
    { appObjectId, draftId },
    async (args) => text(describeDraft(await ctx.sashido().getPushDraft(args.appObjectId, args.draftId))),
  );

  server.tool(
    "update_push_draft",
    "Write a push draft again, whole: the message, the label and the audience are replaced by what you give, and what you leave out is no longer in it. Still sends nothing. A draft that was sent or discarded can't be written again: write a new one with draft_push.",
    { appObjectId, draftId, ...MESSAGE_SHAPE },
    async (args) => {
      const body = draftBody(args);
      if (typeof body === "string") {
        return text(body);
      }
      const draft = await ctx.sashido().updatePushDraft(args.appObjectId, args.draftId, body);
      return text(describeWritten(draft, await ctx.appName(args.appObjectId), true));
    },
  );

  server.tool(
    "discard_push_draft",
    "Throw away a push draft you wrote: it is marked discarded and no longer waits for the person. Only a draft written with this same access token; a draft the person or another token wrote is refused, and the person discards it in the Dashboard. A push that was held and is discarded this way was never sent.",
    { appObjectId, draftId },
    async (args) => {
      try {
        const draft = await ctx.sashido().discardPushDraft(args.appObjectId, args.draftId);
        return text(`Push draft ${draft.id} is discarded. Nothing was sent.`);
      } catch (e) {
        if (e instanceof SashidoApiError && e.statusCode === 403 && e.code === DRAFT_REFUSAL_CODE) {
          return text(
            `Error: push draft ${args.draftId} was not discarded. ${e.message} Tell the person, and leave the draft as it is.`,
          );
        }
        throw e;
      }
    },
  );
}
