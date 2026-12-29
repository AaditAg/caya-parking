import { expect, it } from "vitest";
import { renderMail } from "@/server/email";

it("gives each email a fitting button and a plain text version", () => {
  const { html, text } = renderMail({ to: "a@test.example", subject: "Villa 41 said yes", text: "1 space booked.\n\nSee you there.", link: "/bookings/abc" });
  expect(html).toContain("See the booking");
  expect(html).toMatch(/href="http[^"]+\/bookings\/abc"/);
  expect(text).toMatch(/See the booking: http.+\/bookings\/abc/);
  expect(html).not.toMatch(/<img|<script|<link/);
  expect(renderMail({ to: "", subject: "", text: "", link: "/reset#token" }).html).toContain("/reset#token");
});
it("never lets a resident's words become part of the page", () => {
  const { html } = renderMail({ to: "", subject: "<b>Hi</b>", text: 'Reason: <a href="https://bad.example">click</a>', link: "/parking" });
  expect(html).not.toMatch(/<b>|<a href="https:\/\/bad/);
  expect(html).toContain("&#60;a href=");
});
