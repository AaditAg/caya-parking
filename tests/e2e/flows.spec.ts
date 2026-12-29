import { expect, test } from "@playwright/test";
import { at, findVilla, login, mapReady, offerFromMap, setWindow } from "./helpers";

test("a) sign up, wait for approval, offer through the map, cross-phase request, approve, contacts appear", async ({ browser, page }) => {
  await page.goto("/register");
  await page.getByLabel("Villa number").fill("12");
  await page.getByLabel("Your name").fill("Newcomer Twelve");
  await page.getByLabel("Email", { exact: true }).fill("new12@e2e.test");
  await expect(page.getByLabel("Email me when any neighbour needs parking")).not.toBeChecked();
  await page.getByLabel("Email me when any neighbour needs parking").check();
  await page.getByLabel("Mobile number").fill("050 999 1212");
  await page.getByLabel("Password").fill("a-long-password");
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page.getByText("your sign-up has been sent")).toBeVisible();
  const signIn = async () => {
    await page.goto("/login");
    await page.getByLabel("Email").fill("new12@e2e.test");
    await page.getByLabel("Password").fill("a-long-password");
    await page.getByRole("button", { name: "Log in" }).click();
  };
  await signIn();
  await expect(page.getByText("waiting for an admin to approve it")).toBeVisible();
  await page.goto("/map");
  await expect(page).toHaveURL(/\/login$/);
  const admin = await login(browser, 147);
  await admin.goto("/admin");
  await admin.getByRole("button", { name: /^Sign-ups/ }).click();
  await admin.getByRole("button", { name: "Approve Newcomer Twelve" }).click();
  await expect(admin.getByRole("button", { name: "Approve Newcomer Twelve" })).toHaveCount(0);
  await signIn();
  await mapReady(page);
  // New residents get a tour the first time, and only then.
  const tour = page.getByTestId("tour");
  const shot = async (n: number) => { if (process.env.SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOTS}/t${n}.png` }); } };
  await expect(tour.getByRole("heading", { name: "Welcome to Caya Parking" })).toBeVisible();
  await shot(0);
  await tour.getByRole("button", { name: "Show me" }).click();
  for (const [i, title] of ["This is your villa", "Guests coming over?", "Got a space to spare?", "Everything in one place"].entries()) {
    await expect(tour.getByRole("heading", { name: title })).toBeVisible();
    await expect(tour.locator(".tour-light")).toBeVisible();
    await shot(i + 1);
    await tour.getByRole("button", { name: "Next" }).click();
  }
  await shot(5);
  const saved = page.waitForResponse((r) => r.request().method() === "POST");
  await tour.getByRole("button", { name: "Get started" }).click();
  await saved;
  await expect(tour).toHaveCount(0);
  await page.goto("/map");
  await mapReady(page);
  await expect(tour).toHaveCount(0);
  await page.goto("/account");
  await page.getByRole("link", { name: "Show me the tour again" }).click();
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
  // Tap my own villa on the map itself.
  await page.locator('[data-villa][data-number="12"]').first().tap();
  await expect(page.getByRole("heading", { name: "Villa 12, your villa" })).toBeVisible();
  await page.getByRole("button", { name: "Offer a space" }).click();
  await page.getByRole("button", { name: "Space 2" }).click();
  await setWindow(page, at(3, 19), at(4, 1));
  await page.getByRole("button", { name: "Offer 2 spaces" }).click();
  await expect(page.getByTestId("toast")).toContainText("2 spaces now showing");

  const guest = await login(browser, 200);
  await findVilla(guest, 12);
  await expect(guest.getByRole("heading", { name: "Villa 12" })).toBeVisible();
  await guest.getByRole("button", { name: "Request a space" }).click();
  await guest.getByRole("button", { name: "Send request" }).click();
  await expect(guest.getByTestId("toast")).toContainText("Request sent");
  expect(await guest.content()).not.toContain("Newcomer");

  await page.goto("/parking");
  await expect(page.getByText("Villa 200 would like 1 space")).toBeVisible();
  expect(await page.content()).not.toMatch(/Neighbour 200|\+97150222/);
  await page.getByRole("button", { name: "Approve villa 200" }).click();
  await page.getByRole("region", { name: "Coming up" }).getByRole("link").click();
  await expect(page.getByTestId("contact-name")).toHaveText("Neighbour 200");
  await expect(page.getByTestId("contact-mobile")).toHaveText("+971502220200");

  await guest.goto("/parking");
  await guest.getByRole("region", { name: "Coming up" }).getByRole("link").click();
  await expect(guest.getByTestId("contact-name")).toHaveText("Newcomer Twelve");
  await expect(guest.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/971509991212");
  await expect(guest.getByText("Caya gate (north)")).toBeVisible();
  await guest.getByLabel("Car 1").fill("Dubai A 1");
  await guest.getByRole("button", { name: "Save plates" }).click();
  await expect(guest.getByText("Number plates saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("DUBAI A 1")).toBeVisible();
  await guest.getByRole("link", { name: "Show the walk on the map" }).click();
  await expect(guest.getByTestId("walk-route")).toBeVisible();

  // The host sends directions to people without an account.
  await guest.goBack();
  await guest.getByRole("button", { name: "Create guest link" }).click();
  const link = (await guest.getByRole("link", { name: "See what guests see" }).getAttribute("href"))!;
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(link);
  await expect(friend.getByRole("heading", { name: "Park at villa 12" })).toBeVisible();
  await expect(friend.getByRole("img", { name: /Walk from villa 12 to villa 200/ })).toBeVisible();
  await expect(friend.getByRole("img", { name: /Drive from the Caya gate \(north\) to villa 12/ })).toBeVisible();
  expect(await friend.content()).not.toMatch(/Newcomer|Neighbour|97150|DUBAI A 1/);
  expect(await friend.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // Every villa is numbered once the map is close enough to read.
  const walkMap = friend.getByRole("img", { name: /Walk from villa 12 to villa 200/ });
  const zoomIn = friend.getByRole("button", { name: "Zoom in" }).last();
  await expect(friend.locator("#community-numbers text")).toHaveCount(245);
  await expect(walkMap.locator(".villa-numbers").first()).toBeHidden();
  if (process.env.SHOTS) await friend.screenshot({ path: `${process.env.SHOTS}/guest.png`, fullPage: true });
  while (await zoomIn.isEnabled()) await zoomIn.click();
  await expect(walkMap.locator(".villa-numbers").first()).toBeVisible();
  // Zooming goes to the parking villa, not to a corner of the map.
  const offCentre = () => walkMap.evaluate((svg) => {
    const box = svg.closest("[role=group]")!.getBoundingClientRect();
    const villa = [...svg.querySelectorAll(":scope > g .villa-numbers text")].find((t) => t.textContent === "12")!.getBoundingClientRect();
    return Math.max(Math.abs(villa.x + villa.width / 2 - box.x - box.width / 2), Math.abs(villa.y + villa.height / 2 - box.y - box.height / 2));
  });
  expect(await offCentre()).toBeLessThan(60);
  if (process.env.SHOTS) await friend.screenshot({ path: `${process.env.SHOTS}/zoomed.png`, fullPage: true });
  if (process.env.SHOTS) await guest.getByRole("region", { name: "Share with guests" }).screenshot({ path: `${process.env.SHOTS}/card.png` });

  // Another resident cannot open the booking.
  const other = await login(browser, 215);
  await other.goto(page.url());
  await expect(other.getByText("We can't find that page")).toBeVisible();

  await guest.getByRole("button", { name: "Cancel booking" }).click();
  await guest.getByLabel("Reason").fill("Dinner moved to next week");
  await guest.getByRole("dialog").getByRole("button", { name: "Cancel booking" }).click();
  await expect(guest.getByText("Cancelled by your villa.")).toBeVisible();
  await friend.reload();
  await expect(friend.getByText("This link no longer works")).toBeVisible();
  expect(await friend.content()).not.toMatch(/villa 12|villa 200/);
  await page.reload();
  await expect(page.getByText("Dinner moved to next week")).toBeVisible();
  await expect(page.getByTestId("contact-name")).toHaveCount(0);
});

test("b) a need for 3 spaces is filled by pledges from two villas", async ({ browser }) => {
  const [host, one, two] = await Promise.all([login(browser, 30), login(browser, 105), login(browser, 230)]);
  await host.getByRole("button", { name: "I need parking" }).click();
  await host.getByRole("button", { name: "More" }).click();
  await setWindow(host, at(5, 19), at(6, 1));
  await host.getByRole("button", { name: "Show me what's free" }).click();
  await host.getByRole("button", { name: "Post to everyone: I need 3 spaces" }).click();
  await expect(host.getByTestId("toast")).toContainText("Posted");
  const pledge = async (p: typeof one, spaces: number) => {
    await p.goto("/notifications");
    await p.getByRole("button", { name: /Villa 30 needs 3 spaces/ }).click();
    await expect(p.getByText("This villa needs")).toBeVisible();
    if (spaces === 2) await p.getByRole("button", { name: "More" }).click();
    await p.getByRole("button", { name: "I can help" }).click();
    await expect(p.getByTestId("toast")).toContainText("Thank you");
  };
  await Promise.all([pledge(one, 2), pledge(two, 1)]);
  await host.goto("/parking");
  await host.getByRole("button", { name: "Accept villa 105" }).click();
  await expect(host.getByText("2 of 3 spaces filled")).toBeVisible();
  await host.getByRole("button", { name: "Accept villa 230" }).click();
  // A full post has nothing left to wait for, so only its bookings remain.
  await expect(host.getByText("of 3 spaces filled")).toHaveCount(0);
  await expect(host.getByRole("region", { name: "Coming up" }).getByRole("listitem")).toHaveCount(2);
});

test("c) choose several villas on the map and ask them all together", async ({ browser }) => {
  const owners = await Promise.all([80, 90].map((v) => login(browser, v)));
  await offerFromMap(owners[0], 2, at(7, 18), at(8, 2));
  await offerFromMap(owners[1], 1, at(7, 18), at(8, 2));
  const host = await login(browser, 71);
  await host.getByRole("button", { name: "I need parking" }).click();
  await host.getByRole("button", { name: "More" }).click();
  await setWindow(host, at(7, 19), at(8, 1));
  await host.getByRole("button", { name: "Show me what's free" }).click();
  const list = host.getByRole("dialog").getByRole("listitem");
  await expect(list).toHaveCount(2);
  await expect(list.first()).toContainText("Villa 80"); // nearest first
  for (const n of [80, 90]) {
    const villa = host.locator(`svg.community-map g[role=button][data-number="${n}"]`);
    // The camera starts on the closest one; search brings the other into view. Both are chosen by touch.
    if (n === 90) await findVilla(host, n);
    const box = (await villa.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await villa.tap();
    await expect(villa).toHaveAttribute("aria-pressed", "true");
  }
  await expect(host.getByText("3 of 3 chosen")).toBeVisible();
  await host.getByRole("button", { name: "Send 2 requests" }).click();
  await expect(host.getByTestId("toast")).toContainText("2 requests sent");
  for (const [i, spaces] of [[0, "2 spaces"], [1, "1 space"]] as const) {
    await owners[i].goto("/parking");
    await expect(owners[i].getByText(`Villa 71 would like ${spaces}`)).toBeVisible();
  }
});

test("d) switch between All, Caya and Caya II", async ({ browser }) => {
  const page = await login(browser, 62);
  const map = page.locator("svg.community-map");
  const inView = (n: number) => page.locator(`g[role=button][data-number="${n}"]`).evaluate((el) => {
    const r = el.getBoundingClientRect(); const m = el.closest("svg")!.getBoundingClientRect();
    return r.left + r.width / 2 > m.left && r.right - r.width / 2 < m.right && r.top + r.height / 2 > m.top && r.bottom - r.height / 2 < m.bottom;
  });
  // Opens on my own villa, close enough that every villa is a comfortable tap target.
  expect(await inView(62)).toBe(true);
  const smallest = await page.evaluate(() => Math.min(...[...document.querySelectorAll("g[data-number]")].map((g) => { const b = g.querySelector<SVGRectElement>("rect[fill=transparent]")!.getBBox(); const m = (g as SVGGElement).getScreenCTM()!; return Math.min(b.width, b.height) * Math.hypot(m.a, m.b); })));
  expect(smallest).toBeGreaterThanOrEqual(44);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(map).toHaveClass(/far/);
  expect([await inView(105), await inView(230)]).toEqual([true, true]);
  await page.getByRole("button", { name: "Caya II", exact: true }).click();
  expect([await inView(148), await inView(193), await inView(230)]).toEqual([true, true, true]);
  await page.getByRole("button", { name: "Caya", exact: true }).click();
  expect([await inView(10), await inView(60), await inView(105)]).toEqual([true, true, true]);
  await expect(page.getByRole("button", { name: "Caya", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Zoom, find my villa and arrow keys
  await page.getByRole("button", { name: "Find my villa" }).click();
  await expect(map).toHaveClass(/near/);
  await page.locator("#villa-62").focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("#villa-61")).toBeFocused();
  const before = Number(await map.getAttribute("data-zoom"));
  await page.keyboard.press("+");
  expect(Number(await map.getAttribute("data-zoom"))).toBeGreaterThan(before);
  // Dragging pans and does not open a villa.
  const box = (await map.boundingBox())!;
  await page.mouse.move(box.x + 180, box.y + 250);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 180, { steps: 5 });
  await page.mouse.up();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("e) ask one villa that hasn't offered anything, and choose which emails to get", async ({ browser }) => {
  const [host, owner] = await Promise.all([login(browser, 50), login(browser, 55)]);
  // Opened before anything happens, and never reloaded: everything below has to arrive by itself.
  await owner.goto("/parking");
  await expect(owner.getByText("Nothing going on right now")).toBeVisible();
  await findVilla(host, 56);
  await expect(host.getByText("No one from this villa has joined yet")).toBeVisible();
  await findVilla(host, 55);
  await host.getByRole("button", { name: "Ask this villa" }).click();
  await setWindow(host, at(5, 19), at(5, 23));
  await host.getByLabel("Message (optional)").fill("Are you away?");
  if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/ask.png` });
  await host.getByRole("button", { name: "Ask villa 55" }).click();
  await expect(host.getByTestId("toast")).toContainText("We've asked villa 55");
  await expect(owner.getByText("Villa 50 is asking to borrow 1 space")).toBeVisible();
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/answer.png` });
  // Sections with nothing in them stay out of the way, and the main buttons open the right form.
  await expect(owner.getByRole("heading", { level: 2 })).toHaveText(["Needs your answer (1)"]);
  await owner.getByRole("button", { name: "Approve villa 50" }).click();
  await expect(owner.getByText("Booked with villa 50")).toBeVisible();
  // The other villa is still on the map, where the answer shows up too.
  await findVilla(host, 55);
  await expect(host.getByRole("link", { name: "Open booking" })).toBeVisible();
  await host.goto("/parking");
  await expect(host.getByText("Your guests park at villa 55")).toBeVisible();
  await host.getByRole("link", { name: "I have a space" }).click();
  await expect(host.getByRole("button", { name: "Offer 1 space" })).toBeVisible();
  await host.goto("/parking");
  await host.getByRole("link", { name: "I need parking" }).click();
  await expect(host.getByRole("heading", { name: "I need parking" })).toBeVisible();

  await host.goto("/notifications");
  const email = host.getByLabel("Email me when any neighbour needs parking");
  await expect(email).not.toBeChecked();
  await email.click();
  await expect(email).toBeChecked();
  await host.reload();
  await expect(email).toBeChecked();
  if (process.env.SHOTS) { await host.screenshot({ path: `${process.env.SHOTS}/notes.png` }); const p = await (await browser.newContext()).newPage(); await p.goto("/register"); await p.screenshot({ path: `${process.env.SHOTS}/reg.png`, fullPage: true }); }
});

test("f) ask to stay a bit longer than the offer", async ({ browser }) => {
  const [owner, host] = await Promise.all([login(browser, 57), login(browser, 58)]);
  await offerFromMap(owner, 1, at(6, 9), at(6, 11));
  await owner.goto("/parking");
  await host.goto("/map");
  await findVilla(host, 57);
  await host.getByRole("button", { name: "Request a space" }).click();
  await expect(host.getByRole("button", { name: "Send request" })).toBeEnabled();
  await setWindow(host, at(6, 9), at(6, 11.5));
  if (process.env.SHOTS) await host.screenshot({ path: `${process.env.SHOTS}/f1.png` });
  await host.getByRole("button", { name: "Ask for this time" }).click();
  await expect(host.getByTestId("toast")).toContainText("Request sent to villa 57");
  await expect(owner.getByText("If you approve, your offer becomes")).toBeVisible();
  if (process.env.SHOTS) await owner.screenshot({ path: `${process.env.SHOTS}/f2.png` });
  await owner.getByRole("button", { name: "Approve villa 58" }).click();
  await expect(owner.getByRole("region", { name: "Coming up" })).toContainText("9am to 11:30am");
  await expect(owner.getByRole("region", { name: "Spaces I'm sharing" })).toContainText("9am to 11:30am");
});
