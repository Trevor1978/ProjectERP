import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const outDir = path.join(process.cwd(), "screenshot-out");

function screenshotPath(projectName: string, slug: string) {
  return path.join(outDir, projectName, `${slug}.png`);
}

async function login(page: import("@playwright/test").Page) {
  const email = process.env.E2E_EMAIL;
  const password = process.env.E2E_PASSWORD;
  if (!email || !password) {
    throw new Error(
      "Set repository secrets E2E_EMAIL and E2E_PASSWORD for this workflow.",
    );
  }
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Home" })).toBeVisible({
    timeout: 30_000,
  });
}

async function shot(page: import("@playwright/test").Page, file: string) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true });
}

test.describe("deploy screenshot smoke", () => {
  test.beforeAll(() => {
    fs.mkdirSync(outDir, { recursive: true });
  });

  test("key pages", async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    const projectName = testInfo.project.name;
    await login(page);

    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await shot(page, screenshotPath(projectName, "dashboard"));

    await page.goto("/workspace/projects");
    await page.waitForLoadState("networkidle");
    await shot(page, screenshotPath(projectName, "workspace-projects"));

    const projectLink = page
      .locator("main")
      .getByRole("link")
      .filter({ hasText: /./ })
      .first();
    if (await projectLink.isVisible({ timeout: 5_000 }).catch(() => false)) {
      await projectLink.click();
      await page.waitForLoadState("networkidle");
      await shot(page, screenshotPath(projectName, "project-detail"));
    }

    for (const [slug, url] of [
      ["workspace-tasks", "/workspace/tasks"],
      ["workspace-todos", "/workspace/todos"],
      ["workspace-machines", "/workspace/machines"],
      ["waiting", "/waiting"],
    ] as const) {
      await page.goto(url);
      await page.waitForLoadState("networkidle");
      await shot(page, screenshotPath(projectName, slug));
    }
  });
});