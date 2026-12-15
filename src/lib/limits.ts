// Shared limits. The DB has matching CHECK constraints (see supabase/migrations).
export const MAX_PRD_CHARS = 40_000;
export const MAX_MESSAGE_CHARS = 4_000;
export const MAX_TITLE_CHARS = 200;
/** Max LLM replies per user per UTC day. Enforced server-side before every OpenRouter call. */
export const DAILY_REPLY_CAP = 40;
/** How many recent chat messages are sent to the model with the latest PRD version. */
export const CONTEXT_MESSAGES = 20;
export const MAX_REPLY_TOKENS = 2_000;
