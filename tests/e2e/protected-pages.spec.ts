import { test, expect } from "@playwright/test";

// A visitor with no session must be sent to the sign-in page and must not see any data. No AI call, no account.

const protectedPaths = [
  { name: "the New PRD page", path: "/prds/new" },
  { name: "a PRD page by direct URL", path: "/prds/00000000-0000-4000-8000-000000000000" },
  { name: "the reset-password page (needs a session)", path: "/reset-password" },
];

for (const { name, path } of protectedPaths) {
  test(`signed out, ${name} redirects to the sign-in page and shows no data`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
    await expect(page.getByText(/Biggest gaps/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /sign out/i })).toHaveCount(0);
  });
}

test("signed out, the home page is the landing page, not a PRD list", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /sign out/i })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /sign in/i }).first()).toBeVisible();
});
