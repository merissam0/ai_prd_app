import { defineConfig } from "@playwright/test";
import { loadEnvConfig } from "@next/env";
import { checkE2eTarget } from "./tests/e2e/target-guard";

const PORT = 3210;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;

// Load the same .env files, in the same order, that `next build` will read (shell variables win, as in Next).
// Then refuse to run unless the target is this machine and a development Supabase project: these tests sign up
// real users and call the real AI model.
loadEnvConfig(process.cwd(), false);
const problem = checkE2eTarget({
  baseURL,
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
  turnstileSiteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY,
});
if (problem) throw new Error(problem);

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 150_000, // sign-up, then the AI review (about 15 s; the app gives up at 50 s), then a reload
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  // Builds the app and serves it on its own port with the environment checked above. It never reuses a server that
  // is already running there: that one could have been started with other settings.
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `${baseURL}/login`,
    reuseExistingServer: false,
    timeout: 300_000,
  },
});
