// How the AI's replies are turned into HTML. Import-free so it can be unit tested with plain Node.
// A reply is text from a model that has read an untrusted PRD, so it is treated as untrusted too.

export const markdownOptions = {
  /** Raw HTML typed or injected into a reply is dropped, never rendered. */
  skipHtml: true,
  /**
   * No images at all: an image URL in a reply (for example from a PRD that tells the model to add one) would make
   * the browser request it, sending whatever the model put in the URL to a stranger.
   */
  disallowedElements: ["img"],
  // react-markdown's default URL transform removes javascript:, data: and other unsafe protocols from links.
} as const;
