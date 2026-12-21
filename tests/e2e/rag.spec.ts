import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test, expect, type Page } from "@playwright/test";

// Product documents (RAG), end to end with real calls on the development project: the same PRD is reviewed before and
// after the user adds documents; the reply then lists the relevant document as consulted and not the unrelated one.
// The "Documents consulted" line comes from the search results (not from the model's wording), so it is deterministic
// as long as the similarity cut-off separates the made-up fixtures (see MIN_SIMILARITY in src/lib/limits.ts).
// Makes two real model replies and a few embedding calls per run and leaves its throwaway user behind.
// Skip with E2E_SKIP_AI=1.

test.skip(process.env.E2E_SKIP_AI === "1", "E2E_SKIP_AI=1");

const fixture = (name: string) => readFileSync(join(__dirname, "../fixtures/rag", name), "utf8");
const BILLING_TITLE = "Parcelo billing architecture";
const KITCHEN_TITLE = "Office kitchen cleaning rota";

async function addDocument(page: Page, title: string, content: string) {
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.getByLabel("Text", { exact: true }).fill(content);
  await page.getByRole("button", { name: "Add document" }).click();
  // A prominent confirmation (a status region with the title and the passage count), not a line of small text.
  const done = page.getByRole("status").filter({ hasText: `Added “${title}”` });
  await expect(done).toBeVisible({ timeout: 60_000 });
  await expect(done).toContainText(/\d+ passages?/);
  await expect(page.getByRole("listitem").filter({ hasText: title })).toBeVisible();
}

async function reviewPrd(page: Page, title: string) {
  await page.goto("/prds/new");
  await page.getByRole("textbox", { name: "Title" }).fill(title);
  await page.locator("textarea").first().fill(fixture("parcelo-pro-prd.md"));
  await page.getByRole("button", { name: "Get review" }).click();
  await expect(page.getByText(/\d[\d,]* in \/ \d[\d,]* out tokens/)).toBeVisible({ timeout: 90_000 });
  await expect(page).toHaveURL(/\/prds\/[0-9a-f-]{36}$/);
}

test("the reviewer consults the user's product documents, and only the relevant one", async ({ page, browser }) => {
  test.setTimeout(300_000);
  const email = `att-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@mailinator.com`;
  await page.goto("/signup");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", "Zq7-mock-pass-916");
  await page.click("button[type=submit]");
  await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();

  // No documents yet: the page says so, and a review has no "Documents consulted" line.
  await page.goto("/knowledge");
  await expect(page.getByRole("heading", { name: "Product documents" })).toBeVisible();
  await expect(page.getByText("No documents yet")).toBeVisible();
  await expect(page.getByText(/documents? will be used/)).toHaveCount(0);
  await reviewPrd(page, "Parcelo Pro without documents");
  await expect(page.getByTestId("sources")).toHaveCount(0);
  await expect(page.getByText(/could not be used for this reply/)).toHaveCount(0);

  // Add a relevant and an unrelated document.
  await page.goto("/knowledge");
  await addDocument(page, BILLING_TITLE, fixture("parcelo-billing.md"));
  await addDocument(page, KITCHEN_TITLE, fixture("office-kitchen-rota.md"));
  await expect(page.getByRole("listitem").filter({ hasText: BILLING_TITLE })).toContainText(/\d+ passages?/);

  // The same PRD again: the reply lists the billing note as consulted, never the kitchen rota.
  await page.goto("/prds/new");
  await expect(page.getByText("2 product documents will be used")).toBeVisible();
  await reviewPrd(page, "Parcelo Pro with documents");
  const sources = page.getByTestId("sources");
  await expect(sources).toHaveCount(1);
  await expect(sources).toContainText("Documents consulted:");
  await expect(sources).toContainText(BILLING_TITLE);
  await expect(sources).not.toContainText(KITCHEN_TITLE);
  const prdUrl = page.url();
  await page.reload();
  await expect(page.getByTestId("sources")).toContainText(BILLING_TITLE); // saved with the reply

  // Deleting a document removes it from the list; the old reply keeps its title.
  await page.goto("/knowledge");
  const kitchen = page.getByRole("listitem").filter({ hasText: KITCHEN_TITLE });
  await kitchen.locator("summary").click();
  await kitchen.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: KITCHEN_TITLE })).toHaveCount(0);
  await expect(page.getByRole("listitem").filter({ hasText: BILLING_TITLE })).toHaveCount(1);
  await page.goto(prdUrl);
  await expect(page.getByTestId("sources")).toContainText(BILLING_TITLE);

  // Someone with no session cannot open the page or the documents.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto("/knowledge");
  await expect(strangerPage).toHaveURL(/\/login$/);
  await expect(strangerPage.getByText(BILLING_TITLE)).toHaveCount(0);
  await stranger.close();
});
