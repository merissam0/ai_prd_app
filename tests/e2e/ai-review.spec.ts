import { test, expect } from "@playwright/test";

// Signs up a throwaway user on the development project, submits a made-up PRD and checks that the AI reviewer
// really answers and that the answer is saved. This calls the real model (about one reply) every run, and leaves
// the throwaway user and its PRD in the development project (it cannot delete them); remove them now and then.
// Skip it with E2E_SKIP_AI=1.

test.skip(process.env.E2E_SKIP_AI === "1", "E2E_SKIP_AI=1");

const SAMPLE_PRD = `# Room booking from Slack (sample)
Goal: let small teams reserve meeting rooms without leaving Slack.
Users: office managers (admins) and employees.
Requirements: a /book command lists rooms that are free for the next two hours; employees can book for 30, 60 or 90 minutes and cancel their own bookings; admins add, rename and remove rooms; the booking shows in the room's Google Calendar.
Success metric: 60 percent of bookings are made through Slack within three months of launch.
Out of scope: recurring bookings and catering.`;

test("a signed-in user gets a real AI review of a PRD, it is saved, and a signed-out visitor cannot see it", async ({ page, browser }) => {
  const email = `att-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@mailinator.com`;

  await page.goto("/signup");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", "Zq7-mock-pass-916");
  await page.click("button[type=submit]");
  await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();

  await page.goto("/prds/new");
  await page.getByRole("textbox", { name: "Title" }).fill("E2E room booking PRD");
  await page.locator("textarea").first().fill(SAMPLE_PRD);
  await page.getByRole("button", { name: "Get review" }).click();

  // The reply is saved with the model's token counts: this line only exists if the model really answered.
  await expect(page).toHaveURL(/\/prds\/[0-9a-f-]{36}$/, { timeout: 90_000 });
  const usage = page.getByText(/\d[\d,]* in \/ \d[\d,]* out tokens/);
  await expect(usage).toBeVisible({ timeout: 90_000 });
  const reply = usage.locator("xpath=ancestor::div[1]");
  expect((await reply.innerText()).length, "the review should be a real answer, not an empty or error message").toBeGreaterThan(300);

  // It was saved: still there after a reload (read back from the database).
  const prdUrl = page.url();
  await page.reload();
  await expect(page.getByText(/\d[\d,]* in \/ \d[\d,]* out tokens/)).toBeVisible();

  // A visitor with no session who knows the PRD's exact URL is sent to sign in and sees none of it.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(prdUrl);
  await expect(strangerPage).toHaveURL(/\/login$/);
  await expect(strangerPage.getByText("E2E room booking PRD")).toHaveCount(0);
  await expect(strangerPage.getByText(/in \/ \d[\d,]* out tokens/)).toHaveCount(0);
  await stranger.close();
});
