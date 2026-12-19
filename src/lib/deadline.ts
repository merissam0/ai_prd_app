// Time budget helper. Pure and import-free so plain Node can test it.

/**
 * How long the model call may still take: the total budget minus what the request has already spent (for example on
 * retrieval), never less than `floorMs`, so the call is not cancelled the instant it starts.
 */
export function remainingMs(startedAt: number, now: number, totalMs: number, floorMs = 5_000): number {
  return Math.max(totalMs - (now - startedAt), floorMs);
}
