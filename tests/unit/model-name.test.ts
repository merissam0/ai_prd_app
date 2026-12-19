import { test } from "node:test";
import assert from "node:assert/strict";
import { formatModelName } from "../../src/lib/model-name.ts";

test("an Anthropic slug becomes a readable name with the provider in brackets", () => {
  assert.equal(formatModelName("anthropic/claude-sonnet-5.5"), "Claude Sonnet 5.5 (Anthropic)");
});

test("known provider spellings are used (OpenAI, Google, Meta)", () => {
  assert.equal(formatModelName("openai/gpt-4o-mini"), "GPT 4o Mini (OpenAI)");
  assert.equal(formatModelName("google/gemini-2.5-pro"), "Gemini 2.5 Pro (Google)");
  assert.equal(formatModelName("meta-llama/llama-3.3-70b-instruct"), "Llama 3.3 70B Instruct (Meta)");
});

test("version numbers written with a dash become dotted: claude-3-5-sonnet -> Claude 3.5 Sonnet", () => {
  assert.equal(formatModelName("anthropic/claude-3-5-sonnet"), "Claude 3.5 Sonnet (Anthropic)");
});

test("a :free suffix is kept, readably", () => {
  assert.equal(formatModelName("meta-llama/llama-3.3-70b-instruct:free"), "Llama 3.3 70B Instruct (Meta, free)");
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

test("sizes and mixture-of-experts tags are upper case: 70b -> 70B, a22b -> A22B", () => {
  assert.equal(formatModelName("qwen/qwen3-235b-a22b"), "Qwen3 235B A22B (Qwen)");
});

test("brand names inside the model part keep their spelling: deepseek-r1", () => {
  assert.equal(formatModelName("deepseek/deepseek-r1"), "DeepSeek R1 (DeepSeek)");
});

test("providers seen on OpenRouter beyond the big three get their proper names", () => {
  assert.equal(formatModelName("moonshotai/kimi-k2"), "Kimi K2 (Moonshot AI)");
  assert.equal(formatModelName("x-ai/grok-4"), "Grok 4 (xAI)");
});

test("other variant suffixes are kept like :free", () => {
  assert.equal(formatModelName("anthropic/claude-sonnet-5.5:thinking"), "Claude Sonnet 5.5 (Anthropic, thinking)");
  assert.equal(formatModelName("openai/gpt-4o:online"), "GPT 4o (OpenAI, online)");
});

test("two single digits joined by a dash read as a version (opus-4-1 -> 4.1) but longer numbers are left alone", () => {
  assert.equal(formatModelName("anthropic/claude-opus-4-1"), "Claude Opus 4.1 (Anthropic)");
  assert.equal(formatModelName("mistralai/mistral-large-2411"), "Mistral Large 2411 (Mistral AI)");
});

test("an empty provider or an alias with a tilde is not a slug and is returned unchanged", () => {
  assert.equal(formatModelName("/x"), "/x");
  assert.equal(formatModelName("~anthropic/claude-sonnet-latest"), "~anthropic/claude-sonnet-latest");
});
