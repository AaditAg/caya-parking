import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { sessionActor } from "./accounts";

const COOKIE = "caya_session";

export const sessionToken = async () => (await cookies()).get(COOKIE)?.value;
export const getActor = cache(async () => {
  // Read the cookie first: visitors who aren't logged in, and builds, never open the database.
  const token = await sessionToken();
  return token ? sessionActor(getDb(), token) : null;
});

export async function requireActor() {
  return (await getActor()) ?? redirect("/login");
}
export async function requireAdmin() {
  const actor = await requireActor();
  if (actor.role !== "admin") redirect("/map");
  return actor;
}
export async function setSessionCookie(token: string, expiresAt: number) {
  (await cookies()).set(COOKIE, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires: new Date(expiresAt) });
}
export const clearSessionCookie = async () => (await cookies()).delete(COOKIE);

/** The last forwarded address is the one added by our own proxy; earlier ones can be made up by the caller. */
export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",").pop()?.trim() || h.get("x-real-ip") || "local";
}
