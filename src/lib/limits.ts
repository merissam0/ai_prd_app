// Shared limits. The database enforces the same limits (CHECK constraints and triggers, see supabase/migrations,
// notably 20261219000000_db_limits.sql), because users can call the API directly with their own token.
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
/**
 * The reply endpoint (src/app/api/prds/[id]/reply/route.ts) sets `export const maxDuration = 60`; Next.js needs that as a
 * literal in the route file, so keep it equal to this. The model call must give up before the function is killed, or the
 * reply is billed and a daily reservation used, yet nothing is saved.
 */
export const MAX_FUNCTION_SECONDS = 60;
export const AI_TIMEOUT_MS = 50_000;
