import "./env";
import { createInterface } from "node:readline/promises";
import { closeDb, openDb } from "@/db/client";
import { createAdmin } from "@/server/accounts";
import { UserError } from "@/server/core";

/** Interactive, or set ADMIN_NAME, ADMIN_EMAIL, ADMIN_MOBILE, ADMIN_PASSWORD and optionally ADMIN_VILLA. */
const rl = createInterface({ input: process.stdin, output: process.stdout });
const ask = async (env: string, question: string) => (process.env[env] ?? (await rl.question(question))).trim();
const name = await ask("ADMIN_NAME", "Name: ");
const email = (await ask("ADMIN_EMAIL", "Email: ")).toLowerCase();
const mobile = (await ask("ADMIN_MOBILE", "Mobile, with country code (+971...): ")).replace(/[\s()-]/g, "");
const villa = process.env.ADMIN_NAME ? (process.env.ADMIN_VILLA ?? "") : await ask("ADMIN_VILLA", "Villa number (leave empty for none): ");
const password = await ask("ADMIN_PASSWORD", "Password (at least 10 characters): ");
rl.close();
try {
  if (name.length < 2 || !/^\S+@\S+\.\S+$/.test(email) || !/^\+\d{8,15}$/.test(mobile) || password.length < 10 || (villa && !/^\d+$/.test(villa))) {
    throw new UserError("Please check the details: a valid email, a mobile starting with +, and a password of 10 or more characters are needed.");
  }
  const db = openDb();
  await createAdmin(db, { name, email, mobile, password, villaNumber: villa ? Number(villa) : undefined }).finally(() => closeDb(db));
  console.log(`Admin account created for ${email}.`);
} catch (error) {
  console.error(error instanceof UserError ? error.message : error);
  process.exitCode = 1;
}
