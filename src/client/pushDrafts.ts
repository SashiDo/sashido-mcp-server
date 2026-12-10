// Push drafts, as the API's /apps/{id}/push/drafts shows them: a push that
// is written and not sent. It holds the message and, at most, a saved
// audience. The person sends it from the SashiDo Dashboard; nothing here,
// and no access token, can mark a draft sent.

/**
 * draft      written, not sent
 * waiting    an assistant tried to send it in an app whose owner sends
 *            pushes themselves: it asks for the person
 * sent       the person sent it from the dashboard
 * discarded  thrown away
 */
export type PushDraftState = "draft" | "waiting" | "sent" | "discarded";

export interface PushDraft {
  id: string;
  state: PushDraftState;
  title?: string;
  /** What `data` of the push holds */
  payload: Record<string, unknown>;
  audienceId?: string;
  /** Who wrote it last: their name, never their email, and through what */
  by?: { name?: string; via?: string };
  /** waiting: what else the request asked for, in words (whom, when) */
  askedTarget?: string;
  /** waiting: the request to the person that points at this draft */
  requestId?: string;
  /** sent: the push as the app knows it (see get_push_status) */
  pushStatusId?: string;
  createdAt?: string;
  updatedAt?: string;
  /** A draft nobody sent or discarded is removed then */
  expiresAt?: string;
}

/** A draft as it is written, whole: what is left out is not in it */
export interface PushDraftBody {
  payload: Record<string, unknown>;
  audienceId?: string;
  title?: string;
}

/**
 * What the API's Parse proxy answers `POST push` with (409, code 331) where
 * a push from an access token waits for the person: nothing was sent.
 */
export interface HeldPush {
  draftId: string;
  requestId?: string;
  state?: string;
  /** What to do now, in the API's words */
  next?: string;
}

/** A push that was not sent: it is kept as a draft that waits for the person */
export class PushHeldError extends Error {
  constructor(
    message: string,
    public waiting: HeldPush,
  ) {
    super(message);
    this.name = "PushHeldError";
  }
}

const HELD_STATUS = 409;
const HELD_CODE = 331;

/** The held answer of a response, or null when it is any other error */
export function heldPushOf(status: number, data: unknown): HeldPush | null {
  const body = (data && typeof data === "object" ? data : {}) as {
    code?: unknown;
    sent?: unknown;
    waiting?: { draftId?: unknown; requestId?: unknown; state?: unknown; next?: unknown };
  };
  const waiting = body.waiting;
  if (status !== HELD_STATUS || body.code !== HELD_CODE || body.sent !== false) {
    return null;
  }
  if (!waiting || typeof waiting.draftId !== "string" || !waiting.draftId) {
    return null;
  }
  const said = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  return {
    draftId: waiting.draftId,
    requestId: said(waiting.requestId),
    state: said(waiting.state),
    next: said(waiting.next),
  };
}
