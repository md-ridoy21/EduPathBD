import { test, expect } from "@playwright/test";

test("deadline closes while the calendar stays open", async ({ page }) => {
  const now = new Date("2026-12-07T10:00:00+06:00");
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1_000));
  await page.route("**/api/circulars?**", route => route.fulfill({ json: { data: [{
    id: "expiry-test", institutionName: "Deadline test university", academicSession: "2026-27",
    title: "Test circular", applicationEndsAt: new Date(now.getTime() + 61_000).toISOString(),
    sourceUrl: "https://example.edu", verified: true
  }] } }));
  await page.goto("/institutions#deadlines");
  const reminder = page.locator("#deadlines article").filter({ hasText: "Deadline test university" }).getByRole("button");
  await expect(reminder).toBeEnabled();
  await page.clock.fastForward(59_999);
  await expect(reminder).toBeEnabled();
  await page.clock.fastForward(1);
  await expect(reminder).toBeDisabled();
  await expect(reminder.locator("..").locator("..")).toContainText(/Closed|বন্ধ/);
});
