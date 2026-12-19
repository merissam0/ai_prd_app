// Turns an OpenRouter model slug into a readable name for the UI, e.g.
// "anthropic/claude-sonnet-5.5" -> "Claude Sonnet 5.5 (Anthropic)".
// Pure string handling, no lookups: anything that does not look like a slug is returned unchanged, and a provider
// we do not know is shown as written (never guessed). The raw slug stays available for a tooltip.

const PROVIDERS: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  "meta-llama": "Meta",
  mistralai: "Mistral AI",
  deepseek: "DeepSeek",
  "x-ai": "xAI",
};

const ACRONYMS: Record<string, string> = { gpt: "GPT" };

const SLUG = /^(?:([a-z0-9][a-z0-9._-]*)\/)?([a-z0-9][a-z0-9._-]*)(?::([a-z0-9_-]+))?$/i;

function readableWord(word: string): string {
  const lower = word.toLowerCase();
  if (ACRONYMS[lower]) return ACRONYMS[lower];
  // "4o" and "3.5" keep their form; words get a capital letter.
  return /^[a-z]/i.test(word) ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

export function formatModelName(slug: string): string {
  const match = SLUG.exec(slug);
  if (!match) return slug;
  const [, provider, model, variant] = match;
  // "3-5" in a model name is the version 3.5.
  const dotted = model.replace(/(\d)-(\d)(?=-|$)/g, "$1.$2");
  const name = dotted.split("-").map(readableWord).join(" ");
  const notes = [provider ? (PROVIDERS[provider.toLowerCase()] ?? provider) : null, variant].filter(Boolean);
  return notes.length ? `${name} (${notes.join(", ")})` : name;
}
