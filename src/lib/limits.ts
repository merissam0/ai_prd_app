// Shared limits. The DB has matching CHECK constraints (see supabase/migrations).
export const MAX_PRD_CHARS = 40_000;
export const MAX_MESSAGE_CHARS = 4_000;
export const MAX_TITLE_CHARS = 200;
/**
 * Max LLM replies per user per UTC day. The real limit is enforced atomically in the database
 * (public.reserve_ai_reply, migration 20261215020000). Keep this equal to it: it only drives the message shown.
 */
export const DAILY_REPLY_CAP = 40;
/** Max PRDs per user, so a capped user cannot still fill storage with 40,000-character PRDs. */
export const MAX_PRDS_PER_USER = 50;
/** How many recent chat messages are sent to the model with the latest PRD version. */
export const CONTEXT_MESSAGES = 20;
export const MAX_REPLY_TOKENS = 2_000;
