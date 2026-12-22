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
/**
 * Output cap for one reply, hidden reasoning tokens included. 2,000 was too low: reasoning plus a long review exceeded it and
 * replies were cut off (a review is about 1,500 visible tokens). 4,000 is about 33 s at the measured ~120 tokens a second,
 * inside AI_TIMEOUT_MS; do not go much higher without raising that budget (a reply that times out saves nothing).
 */
export const MAX_REPLY_TOKENS = 4_000;
/**
 * The reply endpoint (src/app/api/prds/[id]/reply/route.ts) sets `export const maxDuration = 60`; Next.js needs that as a
 * literal in the route file, so keep it equal to this. The model call must give up before the function is killed, or the
 * reply is billed and a daily reservation used, yet nothing is saved.
 */
export const MAX_FUNCTION_SECONDS = 60;
/** The model call must end within this many ms of the START of the request (retrieval, below, uses part of it). */
export const AI_TIMEOUT_MS = 50_000;

// --- Product documents (RAG). The SQL in supabase/migrations/20261221000000_knowledge.sql must carry the same numbers
// (tests/unit/knowledge-sql-limits.test.ts checks it). Sizes and counts are starting values, to be tuned on real use.
export const MAX_DOCS_PER_USER = 20;
export const MAX_CHUNKS_PER_USER = 400;
/** Documents a user may add per UTC day (insert-only usage rows, so adding and deleting in a loop cannot reset it). */
export const DAILY_DOC_UPLOADS = 20;
export const MIN_DOC_CHARS = 50;
export const MAX_DOC_CHARS = 60_000;
export const MAX_DOC_TITLE_CHARS = 120;
export const CHUNK_TARGET_CHARS = 1_000;
/** Hard ceiling for one stored chunk (also a CHECK in SQL). */
export const CHUNK_MAX_CHARS = 2_000;
/** The opening review searches the library once per PRD section, at most this many sections. */
export const MAX_QUERY_SECTIONS = 8;
export const SECTION_MAX_CHARS = 2_000;
export const MATCHES_PER_QUERY = 4;
export const MAX_CONTEXT_CHUNKS = 6;
export const MAX_CONTEXT_CHARS = 6_000;
/**
 * Matches below this cosine similarity are dropped. Measured ONCE with openai/text-embedding-3-small on made-up
 * documents (tests/fixtures/rag, a fictional product): PRD sections that really relate to a document scored 0.52 to
 * 0.67 against its best passage; a section about unrelated metrics scored at most 0.18 and an unrelated document
 * never reached the top four; loose matches on a shared product name scored 0.35 to 0.39. 0.40 keeps the first and
 * drops the rest. Real documents may need a different value: re-measure before trusting it.
 */
export const MIN_SIMILARITY = 0.4;
/** Retrieval (embedding call + searches) gives up after this and the reply runs without documents. */
export const RETRIEVAL_TIMEOUT_MS = 8_000;

// --- Images on messages. The SQL in supabase/migrations/20261222010000_message_images.sql carries the same numbers
// (tests/unit/image-sql-limits.test.ts checks it).
/** Messages with an image a user may keep (a database trigger; deleting a PRD frees its images). */
export const MAX_IMAGES_PER_USER = 100;
/** The largest image stored, after the browser has resized it (also the bucket's file size limit). */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
/** The largest original the browser will try to resize; anything bigger is refused with a message. */
export const MAX_IMAGE_ORIGINAL_BYTES = 15 * 1024 * 1024;
export const IMAGE_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageMime = (typeof IMAGE_MIME_TYPES)[number];
/** Images sent to the model in one request: the newest ones in the thread. Older ones become a text note. */
export const MAX_IMAGES_SENT = 4;
/**
 * The browser shrinks the longest side to this many pixels before upload. ASSUMPTION, not verified against the model's
 * documentation (the docs tool was unavailable): larger images are normally downscaled by providers anyway, so this
 * mostly saves upload size and cost.
 */
export const MAX_IMAGE_LONG_SIDE = 1568;
