// Pure text logic for product documents (RAG): chunking, splitting a PRD into search queries, merging search
// results, and fencing the retrieved text for the prompt. No imports from the app (relative only), so plain Node can
// test it. Sizes come from limits.ts.
import {
  CHUNK_MAX_CHARS,
  CHUNK_TARGET_CHARS,
  MAX_CONTEXT_CHARS,
  MAX_CONTEXT_CHUNKS,
  MAX_QUERY_SECTIONS,
  MIN_SIMILARITY,
  SECTION_MAX_CHARS,
} from "./limits.ts";

export type Chunk = { position: number; content: string };
export type Match = { chunkId: string; docTitle: string; content: string; similarity: number };

const normalise = (text: string) => text.replace(/\r\n?/g, "\n").trim();
const isHeading = (s: string) => /^#{1,6}\s/.test(s);

/** Cuts text into pieces of at most `max` characters, at a sentence end if there is one in the window, else at a space, else hard. */
function cutAt(text: string, max: number): string[] {
  const pieces: string[] = [];
  let rest = text;
  while (rest.length > max) {
    const window = rest.slice(0, max);
    const floor = Math.floor(max / 2);
    let end = -1;
    for (let i = window.length - 1; i > floor; i--) {
      if (/[.!?]/.test(window[i]) && (i + 1 >= window.length || /\s/.test(window[i + 1]))) {
        end = i + 1;
        break;
      }
    }
    if (end === -1) {
      const space = window.lastIndexOf(" ");
      end = space > floor ? space : max;
    }
    const piece = rest.slice(0, end).trim();
    if (piece) pieces.push(piece);
    rest = rest.slice(end).trimStart();
  }
  if (rest.trim()) pieces.push(rest.trim());
  return pieces;
}

/** Splits a document into chunks to embed: paragraphs packed up to the target size, a heading starts a new chunk. */
export function chunkText(text: string): Chunk[] {
  const norm = normalise(text);
  if (!norm) return [];

  // Units: blank-line separated blocks, further split before any heading line inside a block.
  const units = norm
    .split(/\n{2,}/)
    .flatMap((block) => block.split(/\n(?=#{1,6}\s)/))
    .map((u) => u.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let cur = "";
  const flush = () => {
    if (cur) chunks.push(cur);
    cur = "";
  };
  for (const unit of units) {
    const pieces = unit.length > CHUNK_MAX_CHARS ? cutAt(unit, CHUNK_MAX_CHARS) : [unit];
    pieces.forEach((piece, i) => {
      if (cur && ((i === 0 && isHeading(piece)) || cur.length + 2 + piece.length > CHUNK_TARGET_CHARS)) flush();
      cur = cur ? `${cur}\n\n${piece}` : piece;
    });
  }
  flush();
  return chunks.map((content, position) => ({ position, content }));
}

/** Splits a PRD into the pieces the opening review searches with: by heading, else by blank lines, at most MAX_QUERY_SECTIONS. */
export function splitSections(text: string): string[] {
  const norm = normalise(text);
  if (!norm) return [];
  const hasHeadings = /^#{1,6}\s/m.test(norm);
  const sections = (hasHeadings ? norm.split(/\n(?=#{1,6}\s)/) : norm.split(/\n{2,}/)).map((s) => s.trim()).filter(Boolean);

  // Too many: merge the neighbouring pair with the smallest combined length until it fits.
  while (sections.length > MAX_QUERY_SECTIONS) {
    let best = 0;
    for (let i = 1; i < sections.length - 1; i++) {
      if (sections[i].length + sections[i + 1].length < sections[best].length + sections[best + 1].length) best = i;
    }
    sections.splice(best, 2, `${sections[best]}\n\n${sections[best + 1]}`);
  }
  return sections.map((s) => s.slice(0, SECTION_MAX_CHARS));
}

/** Combines the matches of several queries: drops weak ones, keeps each chunk's best score, best first, within the budgets. */
export function mergeMatches(perQuery: Match[][]): Match[] {
  const best = new Map<string, Match>();
  for (const match of perQuery.flat()) {
    if (match.similarity < MIN_SIMILARITY) continue;
    const seen = best.get(match.chunkId);
    if (!seen || match.similarity > seen.similarity) best.set(match.chunkId, match);
  }
  const out: Match[] = [];
  let chars = 0;
  for (const match of [...best.values()].sort((a, b) => b.similarity - a.similarity)) {
    if (out.length >= MAX_CONTEXT_CHUNKS || chars + match.content.length > MAX_CONTEXT_CHARS) break;
    out.push(match);
    chars += match.content.length;
  }
  return out;
}

/** The document titles behind the matches, each once, in rank order. */
export function sourcesOf(matches: Match[]): string[] {
  return [...new Set(matches.map((m) => m.docTitle))];
}

/** Stops text (a PRD or a stored document) from closing or opening the prompt's wrapper tags. A mitigation, not a guarantee. */
export function neutralise(text: string) {
  return text.replace(/<(\s*\/?\s*)(product_context|doc|prd)/gi, "&lt;$1$2");
}
const attribute = (title: string) => title.replace(/\s+/g, " ").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** The block added to the system prompt: reference material about the existing product. Empty when nothing matched. */
export function buildContextBlock(matches: Match[]): string {
  if (matches.length === 0) return "";
  const docs = matches.map((m) => `<doc title="${attribute(m.docTitle)}">\n${neutralise(m.content)}\n</doc>`);
  return `<product_context>\n${docs.join("\n")}\n</product_context>`;
}
