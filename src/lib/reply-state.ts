// The browser's state for ONE streaming reply, as a pure reducer so it can be unit tested. The component feeds it
// what happens (the request starts, an event arrives, the connection drops) and renders whatever state comes out.
import type { ReplyEvent } from "./reply-events.ts";

export const SESSION_ENDED_MESSAGE = "Your session has ended. Please sign in again.";
export const CONNECTION_LOST_MESSAGE = "The connection was lost before the reply finished. Please try again.";
const EMPTY_REPLY_MESSAGE = "The AI reviewer sent no reply. Please try again.";

export type ReplyState =
  | { status: "idle" }
  | { status: "waiting" } // request sent, no text yet
  | { status: "streaming"; text: string }
  | { status: "done"; text: string }
  /** `text` is whatever had arrived before the failure (empty for an error before the stream started). */
  | { status: "error"; text: string; code: string; message: string };

export type ReplyAction =
  | { type: "start" }
  | { type: "event"; event: ReplyEvent }
  | { type: "http-error"; code: string; message: string }
  | { type: "connection-lost" }
  /** The saved reply has replaced the streaming one on the page. Ignored while a reply is still running. */
  | { type: "reset" };

const textOf = (s: ReplyState) => (s.status === "streaming" || s.status === "done" || s.status === "error" ? s.text : "");

export function replyReducer(state: ReplyState, action: ReplyAction): ReplyState {
  switch (action.type) {
    case "start":
      // A second start while a reply is running would be a second request (and a second daily slot).
      return state.status === "waiting" || state.status === "streaming" ? state : { status: "waiting" };
    case "reset":
      return state.status === "waiting" || state.status === "streaming" ? state : { status: "idle" };
    case "http-error":
      return state.status === "waiting" ? { status: "error", text: "", code: action.code, message: action.message } : state;
    case "connection-lost":
      return state.status === "waiting" || state.status === "streaming"
        ? { status: "error", text: textOf(state), code: "connection", message: CONNECTION_LOST_MESSAGE }
        : state;
    case "event": {
      if (state.status !== "waiting" && state.status !== "streaming") return state; // ignore stragglers after the end
      const e = action.event;
      if (e.t === "delta") return { status: "streaming", text: textOf(state) + e.text };
      if (e.t === "error") return { status: "error", text: textOf(state), code: e.code, message: e.message };
      // done
      return state.status === "streaming"
        ? { status: "done", text: state.text }
        : { status: "error", text: "", code: "empty", message: EMPTY_REPLY_MESSAGE };
    }
  }
}
