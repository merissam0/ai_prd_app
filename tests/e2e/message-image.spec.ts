import { test, expect, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

// Attaches an image to a follow-up message, checks that it is shown in the thread, survives a reload, is private to its
// owner, and that the real vision model can see it. Calls the real model (two replies) every run and leaves a
// throwaway user in the development project. Skip with E2E_SKIP_AI=1.

test.skip(process.env.E2E_SKIP_AI === "1", "E2E_SKIP_AI=1");

const SAMPLE_PRD = `# Room booking from Slack (sample)
Goal: let small teams reserve meeting rooms without leaving Slack.
Users: office managers (admins) and employees.
Requirements: a /book command lists rooms that are free for the next two hours; employees can book for 30, 60 or 90 minutes and cancel their own bookings.
Success metric: 60 percent of bookings are made through Slack within three months of launch.`;

const TOKEN_LINE = /\d[\d,]* in \/ \d[\d,]* out tokens/;

/** A solid-colour PNG made here, so the test needs no fixture file and the answer ("red") is known. */
function solidPng(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(8 + data.length + 4);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => [r, g, b]).flat())]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function signUp(page: Page) {
  const email = `att-e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@mailinator.com`;
  await page.goto("/signup");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", "Zq7-mock-pass-916");
  await page.click("button[type=submit]");
  await expect(page.getByRole("button", { name: /sign out/i })).toBeVisible();
}

test("a user attaches an image to a follow-up, the model sees it, it is private, and a fake image is refused", async ({ page, browser }) => {
  test.setTimeout(240_000);
  await signUp(page);

  await page.goto("/prds/new");
  await page.getByRole("textbox", { name: "Title" }).fill("E2E image PRD");
  await page.locator("textarea").first().fill(SAMPLE_PRD);
  await page.getByRole("button", { name: "Get review" }).click();
  const tokenLines = page.getByText(TOKEN_LINE);
  await expect(tokenLines).toHaveCount(1, { timeout: 120_000 });

  // No image control on the opening review; it exists on the follow-up form.
  const input = page.getByTestId("image-input");

  // A file that is not an image (a text file with a .png name) is refused with a plain message and nothing is chosen.
  await input.setInputFiles({ name: "fake.png", mimeType: "image/png", buffer: Buffer.from("this is not an image at all") });
  await expect(page.getByTestId("image-error")).toContainText(/could not be read/i);
  await expect(page.getByTestId("image-preview")).toHaveCount(0);
  // A type that is not allowed never reaches the resize step.
  await input.setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByTestId("image-error")).toContainText(/PNG, JPEG or WebP/);

  // A real image: thumbnail and the privacy note appear, then send it with a question.
  await input.setInputFiles({ name: "red.png", mimeType: "image/png", buffer: solidPng(240, 240, [220, 20, 20]) });
  await expect(page.getByTestId("image-preview")).toBeVisible();
  await expect(page.getByText("The image is sent to the AI provider.")).toBeVisible();
  await expect(page.getByTestId("image-error")).toHaveCount(0);
  await page.getByRole("textbox", { name: "Your message" }).fill("What colour is the image I attached? Answer with one word.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(tokenLines).toHaveCount(2, { timeout: 120_000 });

  // The saved message shows the image, from our own route, and it survives a reload.
  await page.reload();
  const shown = page.getByTestId("message-image");
  await expect(shown).toHaveCount(1);
  await expect(shown).toBeVisible();
  expect(await shown.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), "the image really loads").toBe(true);
  const src = await shown.getAttribute("src");
  expect(src).toMatch(/^\/api\/images\/[0-9a-f-]{36}$/);

  // The one non-deterministic assertion: the real vision model reads the picture. A solid red image, one-word answer.
  const reply = tokenLines.nth(1).locator("xpath=ancestor::div[1]");
  expect(await reply.innerText()).toMatch(/red/i);
  // The cost line is there for replies too.
  await expect(page.getByTestId("reply-cost").first()).toBeVisible();

  // The owner can fetch it, with the stored type and no sniffing.
  const own = await page.request.get(src!);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-type"]).toMatch(/^image\/(webp|jpeg)$/);
  expect(own.headers()["x-content-type-options"]).toBe("nosniff");
  expect(own.headers()["cache-control"]).toContain("no-store");

  // Another signed-in user gets "not found"; a signed-out visitor is sent to sign in.
  const otherContext = await browser.newContext();
  const other = await otherContext.newPage();
  await signUp(other);
  expect((await other.request.get(src!)).status()).toBe(404);
  await otherContext.close();
  const anon = await browser.newContext();
  const anonResponse = await anon.request.get(src!, { maxRedirects: 0 });
  expect(anonResponse.status()).toBeGreaterThanOrEqual(300);
  expect(anonResponse.status()).toBeLessThan(400);
  await anon.close();

  // The endpoint itself refuses a fake image by its bytes, whatever its declared type (no model call: refused first).
  const prdId = page.url().split("/prds/")[1].split("?")[0];
  const fake = await page.evaluate(async (id) => {
    const form = new FormData();
    form.set("content", "look");
    form.set("image", new Blob(["%PDF-1.4 not an image"], { type: "image/png" }), "image");
    const res = await fetch(`/api/prds/${id}/reply`, { method: "POST", body: form });
    return { status: res.status, body: await res.json() };
  }, prdId);
  expect(fake.status).toBe(400);
  expect(fake.body.message).toMatch(/PNG, JPEG or WebP/);

  // Route rules, none of which reaches the model. Playwright's request client sends no Origin header (a browser always
  // does for a cross-site form), so multipart without one must be refused; a body far over the limit is refused by its
  // declared length; an unsupported content type is refused.
  const png = solidPng(8, 8, [0, 0, 255]);
  const noOrigin = await page.request.post(`/api/prds/${prdId}/reply`, {
    multipart: { content: "hello", image: { name: "a.png", mimeType: "image/png", buffer: png } },
  });
  expect(noOrigin.status()).toBe(403);
  const huge = await page.request.post(`/api/prds/${prdId}/reply`, {
    headers: { origin: new URL(page.url()).origin },
    multipart: { content: "hello", image: { name: "a.png", mimeType: "image/png", buffer: Buffer.alloc(5 * 1024 * 1024, 1) } },
  });
  expect(huge.status()).toBe(413);
  const wrongType = await page.request.post(`/api/prds/${prdId}/reply`, { headers: { "content-type": "text/plain" }, data: "hello" });
  expect(wrongType.status()).toBe(415);
});
