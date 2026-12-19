import { test } from "node:test";
import assert from "node:assert/strict";
import { formatModelName } from "../../src/lib/model-name.ts";

test("an Anthropic slug becomes a readable name with the provider in brackets", () => {
  assert.equal(formatModelName("anthropic/claude-sonnet-5.5"), "Claude Sonnet 5.5 (Anthropic)");
});

test("known provider spellings are used (OpenAI, Google, Meta)", () => {
  assert.equal(formatModelName("openai/gpt-4o-mini"), "GPT 4o Mini (OpenAI)");
  assert.equal(formatModelName("google/gemini-2.5-pro"), "Gemini 2.5 Pro (Google)");
  assert.equal(formatModelName("meta-llama/llama-3.3-70b-instruct"), "Llama 3.3 70b Instruct (Meta)");
});

test("version numbers written with a dash become dotted: claude-3-5-sonnet -> Claude 3.5 Sonnet", () => {
  assert.equal(formatModelName("anthropic/claude-3-5-sonnet"), "Claude 3.5 Sonnet (Anthropic)");
});

test("a :free suffix is kept, readably", () => {
  assert.equal(formatModelName("meta-llama/llama-3.3-70b-instruct:free"), "Llama 3.3 70b Instruct (Meta, free)");
});

test("an unknown provider is shown as written, never guessed", () => {
  assert.equal(formatModelName("somelab/cool-model-1"), "Cool Model 1 (somelab)");
});

test("a slug with no provider still gets a readable name", () => {
  assert.equal(formatModelName("claude-sonnet-5.5"), "Claude Sonnet 5.5");
});

test("anything that does not look like a slug is returned unchanged", () => {
  assert.equal(formatModelName(""), "");
  assert.equal(formatModelName("???"), "???");
  assert.equal(formatModelName("a/b/c"), "a/b/c");
});
