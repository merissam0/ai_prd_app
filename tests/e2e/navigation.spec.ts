import { test, expect } from "@playwright/test";

// Header tabs, home cards and the "add product documents" hints. Free: no model or embedding calls.

async function signUp(page: import("@playwright/test").Page) {
  const email = `att-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@mailinator.com`;
  await page.goto("/signup");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", "Zq7-mock-pass-916");
  await page.click("button[type=submit]");
  await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();
}

test("signed-out visitors see no tabs", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Menu" })).toHaveCount(0);
});

test("desktop: the logo opens the dashboard, PRDs has its own page, and an empty library is hinted", async ({ page }) => {
  await signUp(page);
  const tabs = page.getByRole("navigation", { name: "Main" });
  const logo = page.getByRole("link", { name: "PRD Helper" });
  const noTabCurrent = async () => {
    await expect(tabs.getByRole("link", { name: "PRDs" })).not.toHaveAttribute("aria-current", "page");
    await expect(tabs.getByRole("link", { name: "Product documents" })).not.toHaveAttribute("aria-current", "page");
  };

  // Dashboard ("/"): both cards and the list; no tab is highlighted because the logo's page is not a tab.
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Review a PRD" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Product documents" })).toBeVisible();
  await expect(page.getByText("No PRDs yet").filter({ visible: true })).toBeVisible(); // the previous page stays in a hidden layer
  await noTabCurrent();

  // The PRDs tab is a different page: the list (here the empty state) with a New PRD button, and no cards.
  await tabs.getByRole("link", { name: "PRDs" }).click();
  await expect(page).toHaveURL(/\/prds$/);
  await expect(page.getByRole("heading", { name: "Your PRDs", level: 1 })).toBeVisible();
  await expect(page.getByText("No PRDs yet").filter({ visible: true })).toBeVisible(); // the previous page stays in a hidden layer
  await expect(page.getByRole("link", { name: "New PRD" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Review a PRD" }).filter({ visible: true })).toHaveCount(0);
  await expect(tabs.getByRole("link", { name: "PRDs" })).toHaveAttribute("aria-current", "page");

  // The logo leads back to the dashboard from here, and from the documents page.
  await logo.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Review a PRD" })).toBeVisible();
  await page.getByRole("link", { name: "Add documents" }).click();
  await expect(page).toHaveURL(/\/knowledge$/);
  await expect(tabs.getByRole("link", { name: "Product documents" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("No documents yet").filter({ visible: true })).toBeVisible();
  await logo.click();
  await expect(page).toHaveURL(/\/$/);
  await noTabCurrent();

  // New PRD hints at documents while the library is empty, and the PRDs tab is current there.
  await page.getByRole("link", { name: "New PRD" }).first().click();
  await expect(page).toHaveURL(/\/prds\/new$/);
  await expect(tabs.getByRole("link", { name: "PRDs" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Want a sharper review?")).toBeVisible();
  await page.getByRole("link", { name: "Add product documents" }).click();
  await expect(page).toHaveURL(/\/knowledge$/);
});

test("phone: tabs sit behind a menu button that opens, navigates and closes", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await signUp(page);
  const menu = page.getByRole("button", { name: "Menu" });
  await expect(menu).toBeVisible();
  await expect(page.getByRole("link", { name: "Product documents" })).toBeHidden();
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("link", { name: "Product documents" }).click();
  await expect(page).toHaveURL(/\/knowledge$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("link", { name: "Product documents" })).toBeHidden();

  // Escape closes it, and so does any other way of leaving the page (here: Back).
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("the new-PRD page says that images can be attached to follow-up questions", async ({ page }) => {
  await signUp(page);
  await page.goto("/prds/new");
  await expect(page.getByTestId("image-hint")).toHaveText(/attach an image .* to a follow-up question/);
});
