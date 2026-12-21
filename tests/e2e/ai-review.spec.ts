import { test, expect, type Page } from "@playwright/test";

// Signs up a throwaway user on the development project, submits a made-up PRD and checks that the AI reviewer
// really answers, that the answer streams in and is saved, and that a follow-up does too. This calls the real model
// (two replies) every run, and leaves
// the throwaway user and its PRD in the development project (it cannot delete them); remove them now and then.
// Skip it with E2E_SKIP_AI=1.

test.skip(process.env.E2E_SKIP_AI === "1", "E2E_SKIP_AI=1");

const SAMPLE_PRD = `# Room booking from Slack (sample)
Goal: let small teams reserve meeting rooms without leaving Slack.
Users: office managers (admins) and employees.
Requirements: a /book command lists rooms that are free for the next two hours; employees can book for 30, 60 or 90 minutes and cancel their own bookings; admins add, rename and remove rooms; the booking shows in the room's Google Calendar.
Success metric: 60 percent of bookings are made through Slack within three months of launch.
Out of scope: recurring bookings and catering.`;

const TOKEN_LINE = /\d[\d,]* in \/ \d[\d,]* out tokens/;

/**
 * Watches the streaming reply until `done()` is true and returns the different lengths of its text that were seen.
 * A reply that really streams shows several growing lengths; one that appears all at once shows at most one.
 */
async function watchReplyGrow(page: Page, done: () => Promise<boolean>): Promise<number[]> {
  const lengths: number[] = [];
  const deadline = Date.now() + 90_000;
  while (!(await done())) {
    if (Date.now() > deadline) throw new Error("the reply did not finish within 90 seconds");
    const bubble = page.getByTestId("streaming-reply").first();
    if ((await bubble.count()) > 0) {
      const length = (await bubble.innerText({ timeout: 1_000 }).catch(() => "")).length;
      if (length > 0 && lengths.at(-1) !== length) lengths.push(length);
    }
    await page.waitForTimeout(200);
  }
  return lengths;
}

test("a signed-in user watches a real AI review stream in, it is saved, follow-ups stream too, and a signed-out visitor cannot see it", async ({ page, browser }) => {
  test.setTimeout(240_000);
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

  // The PRD is saved and the thread opens at once; the review is written onto the page while the model produces it.
  await expect(page).toHaveURL(/\/prds\/[0-9a-f-]{36}(\?start=1)?$/);
  const tokenLines = page.getByText(TOKEN_LINE);
  const grew = await watchReplyGrow(page, async () => (await tokenLines.count()) >= 1);
  expect(grew.length, `the review should grow in several steps, saw lengths ${JSON.stringify(grew)}`).toBeGreaterThanOrEqual(2);

  // The saved reply carries the model's token counts: this line only exists if the model really answered.
  await expect(tokenLines).toHaveCount(1);
  await expect(page).toHaveURL(/\/prds\/[0-9a-f-]{36}$/); // ?start=1 is gone, so a reload cannot start a second review
  // The cost OpenRouter reported for this reply is shown next to the token counts, from the database (not guessed).
  const cost = page.getByTestId("reply-cost");
  await expect(cost).toHaveCount(1);
  await expect(cost).toHaveText(/^\s*·\s*\$\d+\.\d{2,4}$/);
  expect(Number((await cost.innerText()).replace(/[^0-9.]/g, "")), "a real reply costs something").toBeGreaterThan(0);
  const reply = tokenLines.locator("xpath=ancestor::div[1]");
  expect((await reply.innerText()).length, "the review should be a real answer, not an empty or error message").toBeGreaterThan(300);
  const prdId = page.url().split("/prds/")[1];

  // Cheap checks of the endpoint itself, signed in: refused before any model call, so no daily reply is used.
  const unknown = await page.request.post("/api/prds/00000000-0000-4000-8000-000000000000/reply", { data: {} });
  expect(unknown.status()).toBe(404);
  const empty = await page.request.post(`/api/prds/${prdId}/reply`, { data: { content: "   " } });
  expect(empty.status()).toBe(400);
  const second = await page.request.post(`/api/prds/${prdId}/reply`, { data: {} });
  expect(second.status(), "a PRD that already has a review cannot be given a second one").toBe(409);

  // It was saved: still there after a reload (read back from the database), and still only one review.
  const prdUrl = page.url();
  await page.reload();
  await expect(tokenLines).toHaveCount(1);

  // A follow-up streams the same way: the question shows at once, the box empties, the answer grows, both are saved.
  await page.getByRole("textbox", { name: "Your message" }).fill("Which gap should I fix first? Answer in two sentences.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("textbox", { name: "Your message" })).toHaveValue("");
  await expect(page.getByText("Which gap should I fix first? Answer in two sentences.")).toBeVisible();
  const grewAgain = await watchReplyGrow(page, async () => (await tokenLines.count()) >= 2);
  expect(grewAgain.length, `the follow-up should grow in steps, saw lengths ${JSON.stringify(grewAgain)}`).toBeGreaterThanOrEqual(2);
  await page.reload();
  await expect(tokenLines).toHaveCount(2);
  await expect(page.getByText("Which gap should I fix first? Answer in two sentences.")).toHaveCount(1);

  // A visitor with no session who knows the PRD's exact URL is sent to sign in and sees none of it.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(prdUrl);
  await expect(strangerPage).toHaveURL(/\/login$/);
  await expect(strangerPage.getByText("E2E room booking PRD")).toHaveCount(0);
  await expect(strangerPage.getByText(/in \/ \d[\d,]* out tokens/)).toHaveCount(0);
  const strangerPost = await stranger.request.post(`/api/prds/${prdId}/reply`, { data: { content: "hello" }, maxRedirects: 0 });
  expect(strangerPost.status()).toBeGreaterThanOrEqual(300);
  expect(strangerPost.status()).toBeLessThan(400);
  await stranger.close();
});
