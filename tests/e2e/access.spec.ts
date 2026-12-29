import { expect, test } from "@playwright/test";
import { at, login, offerFromMap } from "./helpers";

test("visitors see no resident data", async ({ page, request }) => {
  for (const path of ["/map", "/parking", "/notifications", "/account", "/admin", "/bookings/anything"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    expect(await page.content()).not.toMatch(/@e2e\.test|Neighbour \d|97150222/);
  }
  for (const path of ["/api/map", "/api/pulse"]) expect((await request.get(path)).status()).toBe(401);
  // Server-rendered streams must not leak either.
  const rsc = await request.get("/map", { headers: { RSC: "1" }, maxRedirects: 0 });
  expect(await rsc.text()).not.toMatch(/villaId|Neighbour|97150222/);

  const landing = await request.get("/");
  expect(landing.headers()["x-robots-tag"]).toContain("noindex");
  await page.goto("/");
  await expect(page.getByText("Run by residents. Not affiliated with the developer or community management.")).toBeVisible();
  await expect(page.getByText("With love by Aadit from Villa 125")).toBeVisible();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/home.png`, fullPage: true });
  await expect(page.locator("svg text")).toHaveCount(0);
  expect(await (await request.get("/robots.txt")).text()).toContain("Disallow: /");
});

test("public pages never load a script that contains villa numbers or make third-party requests", async ({ page }) => {
  const outside: string[] = [];
  const scripts: string[] = [];
  page.on("request", (r) => { if (!r.url().startsWith("http://localhost:3123") && !r.url().startsWith("data:")) outside.push(r.url()); });
  page.on("response", async (r) => { if (r.url().endsWith(".js")) scripts.push(await r.text().catch(() => "")); });
  for (const path of ["/", "/login", "/register", "/forgot", "/reset", "/privacy", "/terms"]) await page.goto(path, { waitUntil: "networkidle" });
  expect(outside).toEqual([]);
  expect(scripts.join("")).not.toContain("861.6,315.4") // villa 1 in the villa data file;
});

test("residents can't reach admin; admins can edit villas, send password links and end sessions at once", async ({ browser }) => {
  const [resident, admin] = await Promise.all([login(browser, 110), login(browser, 147)]);
  await resident.goto("/admin");
  await expect(resident).toHaveURL(/\/map$/);
  await admin.goto("/admin");
  await admin.getByRole("button", { name: "Villas" }).click();
  await admin.getByLabel("Find a villa").fill("100");
  await admin.getByRole("button", { name: "Edit villa" }).click();
  await admin.getByLabel("Rotation (degrees)").fill("-120.5");
  await admin.getByRole("button", { name: "Save villa" }).click();
  await expect(admin.getByText("Villa 100 is saved.")).toBeVisible();
  await admin.getByRole("button", { name: "Residents" }).click();
  await admin.getByRole("button", { name: "Deactivate Neighbour 110" }).click();
  await admin.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(admin.getByRole("button", { name: "Reactivate Neighbour 110" })).toBeVisible();
  await resident.goto("/parking");
  await expect(resident).toHaveURL(/\/login$/);
  // A reset link lets someone choose a new password, once.
  await admin.getByRole("button", { name: "Password link for Neighbour 140" }).click();
  const link = await admin.getByTestId("reset-link").innerText();
  const visitor = await (await browser.newContext()).newPage();
  const choose = async () => { await visitor.goto("/"); await visitor.goto(link); await visitor.getByLabel("New password").fill("another-long-one"); await visitor.getByRole("button", { name: "Save new password" }).click(); };
  await choose();
  await expect(visitor.getByText("Your new password is saved")).toBeVisible();
  await choose();
  await expect(visitor.getByText("expired or was already used")).toBeVisible();
});

test("offers can be edited and withdrawn, and the list matches the map", async ({ browser }) => {
  const [owner, viewer] = await Promise.all([login(browser, 165), login(browser, 175)]);
  await offerFromMap(owner, 1, at(9, 10), at(9, 20));
  await owner.goto("/parking");
  const offers = owner.getByRole("region", { name: "Spaces I'm sharing" });
  await offers.getByRole("button", { name: "Edit" }).click();
  await owner.getByRole("dialog").getByRole("button", { name: "Space 2" }).click();
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(offers.getByText("2 spaces")).toBeVisible();
  const day = viewer.getByLabel("Day", { exact: true });
  await day.selectOption({ index: 9 });
  await viewer.getByRole("slider", { name: "Time of day" }).fill(String(12 * 4));
  await expect(viewer.getByTestId("map-time")).toContainText("12pm");
  await viewer.getByRole("button", { name: "Show the list" }).or(viewer.getByRole("button", { name: "Show as a list" })).click();
  await viewer.getByRole("button", { name: "2", exact: true }).click();
  await expect(viewer.getByTestId("free-list").getByText("Villa 165")).toBeVisible();
  await viewer.getByTestId("free-list").getByRole("button").first().click();
  await expect(viewer.getByRole("heading", { name: "Villa 165" })).toBeVisible();
  await offers.getByRole("button", { name: "Withdraw" }).click();
  await expect(owner.getByText("Your offer has been withdrawn.")).toBeVisible();
});

test("a page from before an update says to refresh, not that the connection failed", async ({ page }) => {
  await page.goto("/login");
  await page.route("**/login", (route) => (route.request().method() === "POST" ? route.continue({ headers: { ...route.request().headers(), "next-action": "00".repeat(21) } }) : route.continue()));
  await page.getByLabel("Email").fill("v20@e2e.test");
  await page.getByLabel("Password").fill("anything-at-all");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("The app has just been updated")).toBeVisible();
});
