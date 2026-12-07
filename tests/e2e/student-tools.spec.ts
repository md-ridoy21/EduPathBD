import { expect, test, type Page } from "@playwright/test";

test("saved catalog and comparison survive an offline restart", async ({ page, context }) => {
  await page.goto("/institutions");
  const choices = page.getByRole("button", { name: /^Compare / });
  await expect(choices.first()).toBeVisible();
  const names = await Promise.all([0, 1].map(async index =>
    (await choices.nth(index).getAttribute("aria-label"))!.replace(/^Compare /, "")
  ));
  await choices.nth(0).click();
  await choices.nth(1).click();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: names[0], exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: /Compare/i }).click();
  for (const name of names) await expect(page.getByRole("columnheader").filter({ hasText: name })).toBeVisible();
  await page.getByRole("button", { name: "Remove comparison" }).first().click();
  await expect(page.getByRole("button", { name: "Remove comparison" })).toHaveCount(1);
});

test("Bangla sign-in dialog exposes its name and keeps keyboard focus", async ({ page, isMobile }) => {
  await page.goto("/");
  const menu = page.getByTestId("mobile-navigation-toggle");
  if (isMobile) await menu.click();
  await page.getByRole("button", { name: /বাংলা/ }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "bn");
  if (isMobile) await menu.click();
  const opener = page.getByTestId(isMobile ? "mobile-auth-action" : "desktop-auth-action");
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "স্বাগতম" });
  const close = dialog.getByRole("button", { name: "বন্ধ করুন" });
  await expect(close).toBeFocused();
  await expect(dialog.getByRole("button", { name: "অ্যাডমিন ডেমো" })).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog.getByRole("button", { name: "অ্যাডমিন ডেমো" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(isMobile ? menu : opener).toBeFocused();
});

test("deadline reminder sends confirmation and due notification to the browser interface", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    ServiceWorkerRegistration.prototype.showNotification = async function (title, options) {
      sessionStorage.setItem(options!.tag!, title);
    };
  });
  await serveCircular(page);
  await page.goto("/institutions#deadlines");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.locator("#deadlines article").filter({ hasText: "Notification University" }).getByRole("button").click();
  for (const kind of ["enabled", "due"]) {
    await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key),
      `edupath-${kind}-notification-test`)).toBeTruthy();
  }
});

async function serveCircular(page: Page) {
  await page.route("**/api/circulars?**", route => route.fulfill({ json: { data: [{
    id: "notification-test", institutionName: "Notification University", academicSession: "2026-27",
    title: "Admission", applicationEndsAt: new Date(Date.now() + 3600000).toISOString(),
    sourceUrl: "https://example.edu", verified: true
  }] } }));
}

test("denied notification permission keeps a removable in-app reminder", async ({ page, isMobile }) => {
  await page.addInitScript(() => Object.defineProperty(Notification, "permission", { get: () => "denied" }));
  await serveCircular(page);
  await page.goto("/institutions#deadlines");
  await page.locator("#deadlines article").filter({ hasText: "Notification University" }).getByRole("button").click();
  await expect(page.getByText(/Deadline reminder saved inside EduPath/)).toBeVisible();
  await page.goto("/media");
  if (isMobile) await page.getByTestId("mobile-navigation-toggle").click();
  await page.getByRole("button", { name: "Deadline reminders" }).click();
  const dialog = page.getByRole("dialog", { name: "Your saved deadlines" });
  await expect(dialog.getByText("Notification University")).toBeVisible();
  await dialog.getByRole("button", { name: "Remove reminder" }).click();
  await expect(dialog.getByText("No reminder saved yet")).toBeVisible();
  await dialog.getByRole("button", { name: "View deadline calendar" }).click();
  await expect(page).toHaveURL(/\/institutions#deadlines$/);
  await expect(page.locator("#deadlines")).toBeVisible();
});
