import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import nodemailer from "nodemailer";

/** Checks a Gmail app password, sends one test email, then stores the settings in Vercel. Nothing is saved on this computer. */
const address = (process.argv[2] ?? "").toLowerCase();
if (!/^[^\s@]+@gmail\.com$/.test(address)) {
  console.error("Add the Gmail address, for example: npm run email:connect -- name@gmail.com");
  process.exit(1);
}
function askHidden(question: string): Promise<string> {
  process.stdout.write(question);
  const muted = new Writable({ write: (_chunk, _encoding, done) => done() });
  const rl = createInterface({ input: process.stdin, output: muted, terminal: true });
  return new Promise((resolve) => {
    rl.on("SIGINT", () => process.exit(1));
    rl.question("", (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); });
  });
}
// Google shows app passwords in groups of four, but the spaces are not part of them.
const pass = (await askHidden(`App password for ${address} (hidden as you type): `)).replace(/\s/g, "");
if (!/^[a-z]{16}$/i.test(pass)) {
  console.error("Not saved. A Google app password has 16 letters. Your normal Gmail password won't work here.");
  process.exit(1);
}
const from = `Caya Parking <${address}>`;
const mail = nodemailer.createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user: address, pass }, connectionTimeout: 15_000 });
try {
  await mail.sendMail({ from, to: address, subject: "Caya Parking can send emails", text: "This is a test. Emails from Caya Parking will come from this address." });
} catch (error) {
  const { code, message } = error as { code?: string; message: string };
  console.error(code === "EAUTH" ? "Not saved. Google refused that app password. Check the address, or create a new app password." : `Not saved. ${message}`);
  process.exit(1);
}
console.log(`Google accepted it. A test email is on its way to ${address}. Saving to Vercel...`);

const settings: [string, string, boolean][] = [
  ["SMTP_PORT", "465", false],
  ["SMTP_USER", address, false],
  ["MAIL_FROM", from, false],
  ["SMTP_PASSWORD", pass, true],
  // Last, because this is what switches email on.
  ["SMTP_HOST", "smtp.gmail.com", false],
];
for (const [name, value, secret] of settings) {
  const result = spawnSync("vercel", ["env", "add", name, "--environment", "production", secret ? "--sensitive" : "--no-sensitive", "--force", "--yes"], { input: value, encoding: "utf8" });
  if (result.status !== 0) {
    console.error(`Could not save ${name} to Vercel. Run "vercel login", then try again.`);
    process.exit(1);
  }
}
console.log("Saved to Vercel. It takes effect with the next deployment.");
