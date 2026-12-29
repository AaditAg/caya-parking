"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { REPORT_CATEGORIES, type ReportCategory } from "@/lib/labels";
import * as accounts from "./accounts";
import * as admin from "./admin";
import { setMailScheduler, UserError, type Actor } from "./core";
import * as parking from "./parking";
import * as queries from "./queries";
import { clearSessionCookie, clientIp, getActor, sessionToken, setSessionCookie } from "./session";

export type Result<T = undefined> = { ok: true; data: T } | { ok: false; error: string; code: string };

const id = z.string().min(1).max(64);
const spaces = z.number().int().min(1).max(2);
const wall = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Please choose a date and time.").refine((v) => !Number.isNaN(Date.parse(`${v}:00Z`)), "Please choose a real date and time.");
const window = z.object({ start: z.union([z.literal("now"), wall]), end: wall });
const text = (max: number) => z.string().trim().max(max, `Please keep this under ${max} characters.`);
const name = z.string().trim().min(2, "Please enter your name.").max(80);
const email = z.string().trim().toLowerCase().pipe(z.email("Please enter a valid email address.").max(200));
const mobile = z
  .string()
  .transform((v) => v.replace(/[\s()-]/g, "").replace(/^00/, "+").replace(/^0(?=5)/, "+971").replace(/^971/, "+971"))
  .pipe(z.string().regex(/^\+\d{8,15}$/, "Please enter a full mobile number, like 050 123 4567 or +44 7700 900123."));
const villaNumber = z.number("Please enter your villa number.").int("Please enter your villa number.").min(1, "Please enter a villa number.").max(9999, "Please check the villa number.");
const password = z.string().min(10, "Please use at least 10 characters.").max(200);

async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message, code: error.code };
    console.error("Action failed:", error instanceof Error ? error.message : error);
    return { ok: false, error: "Something went wrong on our side. Please try again.", code: "SERVER" };
  }
}
function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw new UserError(result.error.issues[0]?.message ?? "Please check the form.");
  return result.data;
}
/** Validates input, requires a signed-in resident, then runs the change. */
function signedIn<S extends z.ZodType, T>(schema: S, input: z.input<S>, fn: (actor: Actor, input: z.output<S>) => Promise<T>): Promise<Result<T>> {
  return run(async () => {
    const actor = await getActor();
    if (!actor) throw new UserError("Please log in again.", "SIGNED_OUT");
    const data = parse(schema, input);
    setMailScheduler((job) => after(job));
    const result = await fn(actor, data);
    revalidatePath("/", "layout");
    return result;
  });
}
const done = async (work: Promise<unknown>) => void (await work);

// Accounts
export async function loginAction(input: { email: string; password: string }): Promise<Result> {
  return run(async () => {
    const data = parse(z.object({ email, password: z.string().min(1, "Please enter your password.").max(200) }), input);
    const session = await accounts.login(getDb(), data, await clientIp());
    await setSessionCookie(session.token, session.expiresAt);
    return undefined;
  });
}
export async function registerAction(input: { villa: number; name: string; email: string; mobile: string; password: string; emailNeeds: boolean }): Promise<Result<void>> {
  return run(async () => {
    const data = parse(z.object({ villa: villaNumber, name, email, mobile, password, emailNeeds: z.boolean() }), input);
    setMailScheduler((job) => after(job));
    await accounts.register(getDb(), data, await clientIp());
  });
}
export async function requestResetAction(input: string): Promise<Result<void>> {
  return run(async () => {
    const address = parse(email, input);
    setMailScheduler((job) => after(job));
    await accounts.requestReset(getDb(), address, await clientIp());
  });
}
export async function resetPasswordAction(input: { token: string; password: string }): Promise<Result<void>> {
  return run(async () => {
    const data = parse(z.object({ token: z.string().min(1, "This link is incomplete. Please open it again from your message.").max(100), password }), input);
    await accounts.resetPassword(getDb(), data, await clientIp());
    await clearSessionCookie();
  });
}
export async function logoutAction(): Promise<void> {
  const token = await sessionToken();
  if (token) await accounts.endSession(getDb(), token);
  await clearSessionCookie();
}
export async function updateProfileAction(input: { name: string; mobile: string }): Promise<Result<void>> {
  return signedIn(z.object({ name, mobile }), input, (a, d) => done(accounts.updateProfile(getDb(), a, d)));
}
export async function changePasswordAction(input: { current: string; next: string }): Promise<Result<void>> {
  return signedIn(z.object({ current: z.string().min(1).max(200), next: password }), input, async (a, d) => accounts.changePassword(getDb(), a, d, (await sessionToken()) ?? ""));
}
export async function emailNeedsAction(on: boolean): Promise<Result<void>> {
  return signedIn(z.boolean(), on, (a, d) => done(accounts.setEmailNeeds(getDb(), a, d)));
}
/** Leaves the page alone, unlike the other actions: nothing on screen depends on it. */
export async function tourSeenAction(): Promise<Result<void>> {
  return run(async () => {
    const actor = await getActor();
    if (actor) await accounts.setTourSeen(getDb(), actor);
  });
}

// Parking
const offerFields = { spaces, window, note: text(140) };
export async function createOfferAction(input: { spaces: number; window: parking.WindowInput; note: string }) {
  return signedIn(z.object(offerFields), input, (a, d) => parking.createOffer(getDb(), a, d));
}
export async function updateOfferAction(input: { id: string; spaces: number; window: parking.WindowInput; note: string }) {
  return signedIn(z.object({ id, ...offerFields }), input, (a, d) => parking.updateOffer(getDb(), a, d));
}
export async function withdrawOfferAction(input: { id: string; confirm: boolean }) {
  return signedIn(z.object({ id, confirm: z.boolean() }), input, (a, d) => parking.withdrawOffer(getDb(), a, d));
}
export async function requestSpacesAction(input: { items: { offerId: string; spaces: number }[]; window: parking.WindowInput; message: string }) {
  return signedIn(z.object({ items: z.array(z.object({ offerId: id, spaces })).min(1, "Choose at least one villa.").max(20), window, message: text(200) }), input, (a, d) => parking.requestSpaces(getDb(), a, d));
}
export async function decideRequestAction(input: { id: string; approve: boolean }) {
  return signedIn(z.object({ id, approve: z.boolean() }), input, (a, d) => parking.decideRequest(getDb(), a, d));
}
export async function cancelRequestAction(requestId: string) {
  return signedIn(id, requestId, (a, d) => parking.cancelRequest(getDb(), a, d));
}
export async function createNeedAction(input: { spaces: number; window: parking.WindowInput; note: string }) {
  return signedIn(z.object({ spaces: z.number().int().min(1).max(20, "You can ask for up to 20 spaces."), window, note: text(200) }), input, (a, d) => parking.createNeed(getDb(), a, d));
}
export async function askVillaAction(input: { villaId: number; spaces: number; window: parking.WindowInput; note: string }) {
  return signedIn(z.object({ villaId: z.number().int(), spaces, window, note: text(200) }), input, (a, d) => parking.askVilla(getDb(), a, d));
}
export async function answerAskAction(input: { id: string; accept: boolean }) {
  return signedIn(z.object({ id, accept: z.boolean() }), input, (a, d) => parking.answerAsk(getDb(), a, d));
}
export async function closeNeedAction(needId: string) {
  return signedIn(id, needId, (a, d) => parking.closeNeed(getDb(), a, d));
}
export async function createPledgeAction(input: { needId: string; spaces: number }) {
  return signedIn(z.object({ needId: id, spaces }), input, (a, d) => parking.createPledge(getDb(), a, d));
}
export async function withdrawPledgeAction(pledgeId: string) {
  return signedIn(id, pledgeId, (a, d) => parking.withdrawPledge(getDb(), a, d));
}
export async function decidePledgeAction(input: { id: string; accept: boolean }) {
  return signedIn(z.object({ id, accept: z.boolean() }), input, (a, d) => parking.decidePledge(getDb(), a, d));
}
export async function cancelBookingAction(input: { id: string; reason: string }) {
  return signedIn(z.object({ id, reason: text(200).min(3, "Please give a short reason so your neighbour understands.") }), input, (a, d) => parking.cancelBooking(getDb(), a, d));
}
export async function setPlatesAction(input: { bookingId: string; plates: string[] }) {
  const plate = z.string().trim().toUpperCase().regex(/^[A-Z0-9 -]{2,15}$/, "Number plates can use letters, numbers and spaces.");
  return signedIn(z.object({ bookingId: id, plates: z.array(plate).max(2) }), input, (a, d) => parking.setPlates(getDb(), a, d));
}
export async function guestLinkAction(input: { bookingId: string; on: boolean }) {
  return signedIn(z.object({ bookingId: id, on: z.boolean() }), input, (a, d) => parking.setGuestLink(getDb(), a, d));
}
export async function reportProblemAction(input: { bookingId: string; category: ReportCategory; details: string }) {
  const category = z.enum(REPORT_CATEGORIES);
  return signedIn(z.object({ bookingId: id, category, details: text(1000).min(5, "Please tell us a little about what happened.") }), input, (a, d) => parking.reportProblem(getDb(), a, d));
}
export async function markReadAction(notificationId: string | null) {
  return signedIn(id.nullable(), notificationId, (a, d) => done(queries.markRead(getDb(), a, d ?? undefined)));
}

// Admin (each function in admin.ts checks the role)
export async function decideSignupAction(input: { userId: string; approve: boolean }) {
  return signedIn(z.object({ userId: id, approve: z.boolean() }), input, (a, d) => admin.adminDecideSignup(getDb(), a, d));
}
export async function resetLinkAction(userId: string) {
  return signedIn(id, userId, (a, d) => admin.adminResetLink(getDb(), a, d));
}
export async function eraseUserAction(userId: string) {
  return signedIn(id, userId, (a, d) => admin.adminEraseUser(getDb(), a, d));
}
export async function setActiveAction(input: { userId: string; active: boolean }) {
  return signedIn(z.object({ userId: id, active: z.boolean() }), input, (a, d) => admin.adminSetActive(getDb(), a, d));
}
export async function updateVillaAction(input: { id: number; number: number; x: number; y: number; rotation: number; gate: "caya" | "caya2" | null }) {
  const schema = z.object({ id: z.number().int(), number: villaNumber, x: z.number().min(0).max(1230), y: z.number().min(0).max(1180), rotation: z.number().min(-360).max(360), gate: z.enum(["caya", "caya2"]).nullable() });
  return signedIn(schema, input, (a, d) => admin.adminUpdateVilla(getDb(), a, d));
}
export async function resolveReportAction(input: { id: string; note: string; resolved: boolean }) {
  return signedIn(z.object({ id, note: text(500), resolved: z.boolean() }), input, (a, d) => admin.adminResolveReport(getDb(), a, d));
}
