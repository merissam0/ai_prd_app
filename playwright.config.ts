import { defineConfig } from "@playwright/test";

const PORT = 3210;
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${PORT}`;

// These tests sign up real users and call the real AI model, so they must never run against the live site
// (production has CAPTCHA, real users and a real bill). They run against this machine only.
const host = new URL(baseURL).hostname;
if (host !== "localhost" && host !== "127.0.0.1") {
  throw new Error(`Refusing to run browser tests against ${baseURL}: only localhost is allowed.`);
}

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 120_000, // the AI review takes about 15 s; leave room for a slow reply
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: { baseURL, trace: "retain-on-failure" },
  // Builds the app and serves it on its own port, using .env.local (the DEVELOPMENT Supabase project and AI key).
  // Reuses a server that is already running on that port.
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `${baseURL}/login`,
    reuseExistingServer: true,
    timeout: 300_000,
  },
});
