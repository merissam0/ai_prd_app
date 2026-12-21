import { test } from "node:test";
import assert from "node:assert/strict";
import { EMBEDDING_DIMENSIONS, parseEmbeddingResponse, toVectorLiteral } from "../../src/lib/embedding-format.ts";

const vec = (seed: number) => Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i + seed) / 10_000);
const item = (index: number, embedding: unknown) => ({ object: "embedding", index, embedding });

test("a valid response returns the vectors ordered by index, whatever order they arrive in", () => {
  const out = parseEmbeddingResponse({ data: [item(1, vec(2)), item(0, vec(1))] }, 2);
  assert.deepEqual(out, [vec(1), vec(2)]);
});

test("the wrong number of vectors is unusable", () => {
  assert.equal(parseEmbeddingResponse({ data: [item(0, vec(1))] }, 2), null);
  assert.equal(parseEmbeddingResponse({ data: [item(0, vec(1)), item(1, vec(2))] }, 1), null);
});

test("a vector of the wrong length is unusable", () => {
  assert.equal(parseEmbeddingResponse({ data: [item(0, [0.1, 0.2, 0.3])] }, 1), null);
});

test("NaN, Infinity or a non-number inside a vector is unusable", () => {
  for (const bad of [NaN, Infinity, "0.5", null]) {
    const v = vec(1);
    v[7] = bad as number;
    assert.equal(parseEmbeddingResponse({ data: [item(0, v)] }, 1), null, String(bad));
  }
});

test("missing or malformed fields are unusable, not a crash", () => {
  for (const json of [null, undefined, "x", 5, {}, { data: "x" }, { data: [{}] }, { data: [{ index: 0 }] }, { data: [item(0, "nope")] }]) {
    assert.equal(parseEmbeddingResponse(json, 1), null);
  }
});

test("duplicate or out-of-range indexes are unusable", () => {
  assert.equal(parseEmbeddingResponse({ data: [item(0, vec(1)), item(0, vec(2))] }, 2), null);
  assert.equal(parseEmbeddingResponse({ data: [item(5, vec(1))] }, 1), null);
});

test("toVectorLiteral writes the pgvector text form", () => {
  assert.equal(toVectorLiteral([1, 0.5, -0.25]), "[1,0.5,-0.25]");
});

test("toVectorLiteral refuses a number that is not finite, so NaN is never sent to the database", () => {
  assert.throws(() => toVectorLiteral([1, NaN]));
  assert.throws(() => toVectorLiteral([Infinity]));
});
