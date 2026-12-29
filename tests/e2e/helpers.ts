import { expect, type Browser, type Page } from "@playwright/test";
import { DAY, dubaiMidnight, HOUR, toDubaiInput } from "@/lib/time";
import { PASSWORD } from "./people";

/** Dubai wall-clock times a number of days ahead, so tests can use separate days and never clash. */
export const at = (days: number, hour: number) => toDubaiInput(dubaiMidnight(Date.now()) + days * DAY + hour * HOUR);

export async function login(browser: Browser, villa: number): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(`v${villa}@e2e.test`);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await mapReady(page);
  return page;
}
export async function mapReady(page: Page) {
  await page.waitForURL("**/map*");
  await expect(page.locator("svg.community-map")).toHaveAttribute("data-zoom", /\d/);
}
export async function setWindow(page: Page, start: string, end: string) {
  const startNow = page.getByRole("button", { name: "Start now" });
  if ((await startNow.getAttribute("aria-pressed")) === "true") await startNow.click();
  await page.getByLabel("From", { exact: true }).fill(start);
  await page.getByLabel("Until", { exact: true }).fill(end);
}
export async function offerFromMap(page: Page, spaces: 1 | 2, start: string, end: string) {
  await page.getByRole("button", { name: "I have a space" }).click();
  if (spaces === 2) await page.getByRole("button", { name: "Space 2" }).click();
  await setWindow(page, start, end);
  await page.getByRole("button", { name: `Offer ${spaces} space${spaces > 1 ? "s" : ""}` }).click();
  await expect(page.getByTestId("toast")).toContainText("Thank you");
}
export async function findVilla(page: Page, number: number) {
  await page.getByLabel("Find a villa number").fill(String(number));
  await page.getByRole("button", { name: "Search" }).click();
}
