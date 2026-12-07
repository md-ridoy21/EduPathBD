import { expect, test } from "@playwright/test";

test("production API hides both demo sign-ins", async ({ page, isMobile }) => {
  await page.route("**/api/health", (route) =>
    route.fulfill({ json: { integrations: { demoMode: false } } })
  );
  await page.goto("/");
  if (isMobile) await page.getByTestId("mobile-navigation-toggle").click();
  const health = page.waitForResponse("**/api/health");
  await page.getByTestId(isMobile ? "mobile-auth-action" : "desktop-auth-action").click();
  await health;
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('input[type="email"]')).toBeVisible();
  await expect(dialog.getByRole("button", { name: /student demo|admin demo|শিক্ষার্থী ডেমো|অ্যাডমিন ডেমো/i })).toHaveCount(0);
});
