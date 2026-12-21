import { test, expect } from "@playwright/test";

// A visitor with no session must be sent to the sign-in page. No AI call, no account.
// (That a real PRD's content is not shown to a signed-out visitor is checked in ai-review.spec.ts, which has a
// real PRD to try.)

const protectedPaths = [
  { name: "the New PRD page", path: "/prds/new" },
  { name: "a PRD page by direct URL", path: "/prds/00000000-0000-4000-8000-000000000000" },
  { name: "the reset-password page (it needs a session)", path: "/reset-password" },
  { name: "the product documents page", path: "/knowledge" },
  { name: "the PRD list page", path: "/prds" },
];

for (const { name, path } of protectedPaths) {
  test(`signed out, ${name} redirects to the sign-in page`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("button", { name: /sign out/i })).toHaveCount(0);
  });
}

test("signed out, the home page is the landing page, not a PRD list", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Create your account" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your PRDs" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /sign out/i })).toHaveCount(0);
});

test("signed out, the streaming reply endpoint sends no reply: the proxy redirects to sign-in", async ({ request }) => {
  const res = await request.post("/api/prds/00000000-0000-4000-8000-000000000000/reply", { data: {}, maxRedirects: 0 });
  expect(res.status()).toBeGreaterThanOrEqual(300);
  expect(res.status()).toBeLessThan(400);
  expect(res.headers()["location"] ?? "").toMatch(/\/login$/);
  expect(res.headers()["content-type"] ?? "").not.toContain("ndjson");
});
