import { HeldPush, PushDraft } from "../../client/pushDrafts.js";

// What an assistant reads about a push draft and about a push that was
// held. One thing must never be misread: whether a push went out.

/** Where the person reviews and sends a draft */
export const WHERE = "SashiDo Dashboard › the app › Push Notifications › Send New Push";

function stateOf(draft: PushDraft): string {
  if (draft.state === "sent") {
    return draft.pushStatusId
      ? `sent by the person from the Dashboard. The push's id is ${draft.pushStatusId}: get_push_status with pushStatusId ${draft.pushStatusId} says how it went.`
      : "sent by the person from the Dashboard.";
  }
  if (draft.state === "discarded") {
    return "discarded: nothing was sent. Do not send it again unless the person tells you to.";
  }
  if (draft.state === "waiting") {
    return `waiting: an assistant tried to send it and nothing was sent. The person sends it themselves, or discards it, in the ${WHERE}.`;
  }
  return `draft: written, not sent. The person sends it, or discards it, in the ${WHERE}.`;
}

/** One draft, as the assistant should read it */
export function describeDraft(draft: PushDraft): string {
  const lines = [`Push draft ${draft.id}: ${stateOf(draft)}`];
  if (draft.title) {
    lines.push(`Title of the draft: ${draft.title}`);
  }
  lines.push(`Message: ${JSON.stringify(draft.payload)}`);
  lines.push(draft.audienceId ? `Audience: ${draft.audienceId} (a saved audience, see list_audiences)` : "Audience: none set");
  if (draft.askedTarget) {
    lines.push(`Also asked for: ${draft.askedTarget} (shown to the person; nothing is sent by it)`);
  }
  if (draft.by && draft.by.name) {
    lines.push(`Written by: ${draft.by.name}${draft.by.via ? ` via ${draft.by.via}` : ""}`);
  }
  if (draft.requestId) {
    lines.push(`Request: ${draft.requestId}`);
  }
  const open = draft.state === "draft" || draft.state === "waiting";
  if (draft.updatedAt) {
    lines.push(`Last written: ${draft.updatedAt}`);
  }
  if (open && draft.expiresAt) {
    lines.push(`Removed if nobody sends or discards it by ${draft.expiresAt}`);
  }
  return lines.join("\n");
}

/** After draft_push or update_push_draft: where it is, and that nothing went out */
export function describeWritten(draft: PushDraft, appName: string, updated: boolean): string {
  return [
    `📝 Push draft ${draft.id} is ${updated ? "written again" : "written"} for "${appName}". Nothing was sent.`,
    `The person reviews it in the ${WHERE}, with a preview, and sends it there themselves, or discards it. Tell them it is there, in one plain sentence.`,
    `get_push_draft with draftId ${draft.id} says what became of it: sent (with the push's id) or discarded.`,
    "",
    describeDraft(draft),
  ].join("\n");
}

/**
 * A push the API kept instead of sending. Said first and in capitals: a
 * model that skims must not tell the person a push went out.
 */
export function describeHeld(held: HeldPush, canReadDrafts: boolean): string {
  const lines = [
    `⏳ The push was NOT sent. In this app a push from an assistant waits for the person: it is kept as push draft ${held.draftId}, and they send it themselves, or discard it, in the ${WHERE}.`,
  ];
  if (held.next) {
    lines.push(held.next);
  }
  lines.push(
    canReadDrafts
      ? `Tell the person this in one plain sentence. get_push_draft with draftId ${held.draftId} says what became of it: waiting, sent (with the push's id) or discarded. Do not send it again; next time write it with draft_push.`
      : `Tell the person this in one plain sentence. This token cannot read drafts (that needs apps:read): the person sees what became of it in the Dashboard. Do not send it again; next time write it with draft_push.`,
  );
  lines.push(`Draft: ${held.draftId}`);
  if (held.requestId) {
    lines.push(`Request: ${held.requestId}`);
  }
  return lines.join("\n");
}
