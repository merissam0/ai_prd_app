import { test, expect } from "@playwright/test";

// The add-document form before anything is sent: free, no embedding call.

test("Add document stays off until there is a title and enough text, and says what is missing", async ({ page }) => {
  const email = `att-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@mailinator.com`;
  await page.goto("/signup");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", "Zq7-mock-pass-916");
  await page.click("button[type=submit]");
  await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();
  await page.goto("/knowledge");

  // Two clearly separate ways in: a PDF, or pasted text.
  await expect(page.getByRole("button", { name: "Upload a PDF" })).toBeVisible();
  await expect(page.getByText("or drop a PDF here")).toBeVisible();
  await expect(page.getByText("Only the text is read (images, diagrams and tables are skipped). The PDF itself is not stored.")).toBeVisible();

  const add = page.getByRole("button", { name: "Add document" });
  await expect(add).toBeDisabled();
  await expect(page.getByText("Paste text or upload a PDF to get started.")).toBeVisible();

  // A little text: the title follows the first line, the button says how much is missing.
  await page.getByLabel("Text", { exact: true }).fill("Billing architecture\nshort");
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Billing architecture");
  await expect(add).toBeDisabled();
  await expect(page.getByText(/more characters? \(documents need at least 50\)/)).toBeVisible();
  await expect(page.getByText(/\d+ \/ 60,000 characters/)).toBeVisible();

  // A line break counts twice, as the server will count it (browsers submit CRLF): 10 + 1 line break + 10 = 22.
  await page.getByLabel("Text", { exact: true }).fill("x".repeat(10) + "\n" + "y".repeat(10));
  await expect(page.getByText("22 / 60,000 characters")).toBeVisible();

  // Enough text: enabled, no hint.
  await page.getByLabel("Text", { exact: true }).fill("Billing architecture\n" + "Invoices are issued monthly in euros and cannot be edited after issue. ".repeat(2));
  await expect(add).toBeEnabled();
  await expect(page.getByText(/more characters?/)).toHaveCount(0);

  // An empty title turns it off again; a title the person typed is kept when the text changes.
  await page.getByRole("textbox", { name: "Title" }).fill("");
  await expect(add).toBeDisabled();
  await expect(page.getByText("Give the document a title.")).toBeVisible();
  await page.getByRole("textbox", { name: "Title" }).fill("My title");
  await page.getByLabel("Text", { exact: true }).fill("Something else entirely\n" + "x".repeat(80));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("My title");
  await expect(add).toBeEnabled();

  // The privacy banner is gone; the library shows its usage.
  await expect(page.getByText(/^Privacy:/)).toHaveCount(0);
  await expect(page.getByText("0 of 20 documents · 0 of 400 passages")).toBeVisible();
});
