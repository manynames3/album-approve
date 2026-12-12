import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const { chromium, webkit } = require(
  process.env.PLAYWRIGHT_MODULE || "playwright",
);
const base = process.env.BASE_URL || "http://localhost:8787";
assert(
  [
    "http://localhost:8787",
    "https://localhost:8787",
    "https://127.0.0.1:8787",
  ].includes(base),
  "Only run on an isolated local preview",
);
const engine = process.env.BROWSER_ENGINE === "webkit" ? webkit : chromium;
const browser = await engine.launch(
  engine === chromium && process.env.BROWSER_CHANNEL
    ? { channel: process.env.BROWSER_CHANNEL }
    : {},
);
const errors = [];
async function page(width) {
  const p = await browser.newPage({
    // Wrangler's temporary local certificate is self-signed.
    ignoreHTTPSErrors: base.startsWith("https:"),
    timezoneId: "America/New_York",
    viewport: { width, height: 900 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(15000);
  p.on("pageerror", (e) =>
    errors.push(new URL(p.url()).pathname.split("/")[1] + ": " + e.message),
  );
  return p;
}
const field = (p, name) => p.locator('[name="' + name + '"]:visible');
const button = (p, name) => p.getByRole("button", { name, exact: true });
const credentials = {
  email: randomUUID() + "@example.test",
  password: randomUUID(),
};
const owner = await page(1440);
const guest = await page(390);
const fill = async (p, fields) => {
  for (const [k, v] of Object.entries(fields)) await field(p, k).fill(v);
};
const client = {
  clientName: "Sample Reviewer",
  clientEmail: "guest@example.test",
};
try {
  await owner.goto(base + "/sign-up");
  if (await owner.locator("[name=invite]").count())
    await field(owner, "invite").fill("disposable-local-invitation-for-test");
  await fill(owner, { name: "Test Studio", ...credentials });
  await button(owner, "Create account").click();
  await owner.waitForURL("**/dashboard");
  console.log("Account created");
  await fill(owner, { title: "Wedding test", ...client });
  await button(owner, "Create album").click();
  await owner.waitForURL("**/dashboard/projects/*");
  const project = owner.url();
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOa0AAAAASUVORK5CYII=",
    "base64",
  );
  await owner.locator('input[name="spreads"]').setInputFiles(
    ["opening.png", "finale.png"].map((name) => ({
      name,
      mimeType: "image/png",
      buffer: png,
    })),
  );
  await button(owner, "Upload design files").click();
  await owner.locator("figure img").nth(1).waitFor();
  await field(owner, "password").fill("review-only");
  await button(owner, "Create proof link").click();
  await owner.waitForURL(/shareToken=/);
  const token = new URL(owner.url()).searchParams.get("shareToken");
  const link = base + "/proof/" + token;
  assert(
    (await owner.content()).includes(link),
    "Check APP_URL for the copy link",
  );
  console.log("Uploaded two files and created a password protected proof");
  await guest.goto(link);
  await field(guest, "password").fill("review-only");
  await button(guest, "Open proof").click();
  await guest.locator("[data-spread-canvas] img").waitFor();
  await guest.waitForFunction(
    () => document.querySelector("[data-spread-canvas] img")?.naturalWidth > 0,
  );
  await button(guest, "Add comment").click();
  await fill(guest, {
    authorName: client.clientName,
    authorEmail: client.clientEmail,
    body: "Keep the wider crop.",
  });
  assert(await button(guest, "Approve album").isDisabled());
  await button(guest, "Next spread").click();
  await guest.reload();
  await button(guest, "Previous spread").click();
  await button(guest, "Resume draft").click();
  assert.equal(await field(guest, "body").inputValue(), "Keep the wider crop.");
  await button(guest, "Save comment").click();
  await guest.waitForURL(/saved=comment/);
  await guest.getByText("Keep the wider crop.", { exact: true }).waitFor();
  await owner.goto(project);
  await owner.getByLabel("Reply to comment").fill("Will keep that crop.");
  await button(owner, "Reply").click();
  await owner.getByText("Will keep that crop.", { exact: true }).waitFor();
  await guest.reload();
  await guest.getByText("Will keep that crop.", { exact: true }).waitFor();
  await button(guest, "Reply").click();
  await field(guest, "body").fill("Thanks for confirming.");
  await button(guest, "Send reply").click();
  await guest.getByText("Thanks for confirming.", { exact: true }).waitFor();
  await button(guest, "Mark reviewed").click();
  await guest.getByText("1 of 2 reviewed").waitFor();
  await button(guest, "Mark reviewed").click();
  await guest.getByText("All spreads reviewed").waitFor();
  await guest.reload();
  await button(guest, "Approve album").click();
  await guest.getByRole("dialog").waitFor();
  await fill(guest.getByRole("dialog"), client);
  await guest.locator("[name=acceptedDigest]").check();
  await guest.locator('input[name="confirmed"]').check();
  await button(guest, "Confirm approval").click();
  await guest.waitForURL(/receipt=approval_/);
  await guest.getByText(/Your approval was recorded/).waitFor();
  assert.match(
    await guest.getByText("Download receipt").getAttribute("download"),
    /^approval-v1-/,
  );
  await guest.reload();
  await guest.getByText(/approved and locked/).waitFor();
  console.log(
    "Mobile guest saved a comment and received a persisted approval receipt",
  );
  const returning = await page(1440);
  await returning.goto(base + "/sign-in");
  await fill(returning, credentials);
  await returning.locator("form:has([name=password]) button").click();
  await returning.waitForURL("**/dashboard");
  await returning.goto(project);
  await returning
    .getByText("Keep the wider crop.", { exact: true })
    .first()
    .waitFor();
  assert.equal(await returning.locator('input[name="spreads"]').count(), 0);
  await button(returning, "Create revised version").click();
  await returning
    .locator('input[name="spreads"]')
    .waitFor({ state: "attached" });
  assert.equal(await returning.locator("figure img").count(), 2);
  await guest.reload();
  await guest.getByText(/approved and locked/).waitFor();
  await returning.locator("[name=compare]").check();
  await button(returning, "Create proof link").click();
  await returning.waitForURL(/shareToken=/);
  const compare = await page(1440);
  await compare.goto(
    base + "/proof/" + new URL(returning.url()).searchParams.get("shareToken"),
  );
  await compare.getByRole("button", { name: /Compare with v1/ }).click();
  await compare.getByText("No file or order changes.").waitFor();
  assert(await button(compare, "Approve album").isDisabled());
  await returning.getByRole("tab", { name: /v1/i }).click();
  await button(returning, "Revoke link").click();
  await returning.waitForURL(/revoked=1/);
  await guest.reload();
  await button(guest, "Open proof").waitFor();
  await returning.goto(base + "/dashboard/settings");
  await field(returning, "password").fill(credentials.password);
  await button(returning, "Generate recovery code").click();
  const code = await returning.locator('[role="status"] code').innerText();
  const newPassword = randomUUID();
  await guest.goto(base + "/recover");
  await guest.locator("#email").fill(credentials.email);
  await fill(guest, { code, password: newPassword, confirm: newPassword });
  await button(guest, "Reset password and sign out all devices").click();
  await guest.waitForURL(/sign-in.*reset=done/);
  await owner.goto(base + "/dashboard");
  await owner.waitForURL(/sign-in/);
  await fill(guest, { email: credentials.email, password: newPassword });
  await button(guest, "Continue").click();
  await guest.waitForURL("**/dashboard");
  console.log("Recovery code, session invalidation and new password passed");
  assert.deepEqual(errors, []);
  console.log("Fresh sign-in, locked v1 and editable v2 passed");
} finally {
  await browser.close();
}
