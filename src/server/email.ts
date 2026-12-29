import nodemailer from "nodemailer";

export interface Mail { to: string; bcc?: string[]; subject: string; text: string; link: string }
export interface Mailer { send(mail: Mail): Promise<void> }

/** Vercel supplies the production address itself, so links work even before APP_URL is set. */
const siteUrl = () => (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
/** In development, emails are printed to the console instead, which is just as useful. */
export const canEmail = () => Boolean(process.env.SMTP_HOST) || process.env.NODE_ENV !== "production";

const body = (m: Mail) => `${m.text}\n\nOpen Caya Parking: ${siteUrl()}${m.link}\n\nRun by residents. Not affiliated with the developer or community management.`;

const consoleMailer: Mailer = {
  async send(mail) {
    // Production logs should not collect residents' addresses.
    if (process.env.NODE_ENV === "production") return;
    console.log(`[email] to ${mail.bcc?.join(", ") ?? mail.to}: ${mail.subject}\n${body(mail)}\n`);
  },
};

let mailer: Mailer | undefined;
export function getMailer(): Mailer {
  if (mailer) return mailer;
  const host = process.env.SMTP_HOST;
  if (!host) return (mailer = consoleMailer);
  const port = Number(process.env.SMTP_PORT || 587);
  const transport = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  return (mailer = {
    async send(mail) {
      const from = process.env.MAIL_FROM || process.env.SMTP_USER;
      await transport.sendMail({ from, to: mail.to || from, bcc: mail.bcc, subject: mail.subject, text: body(mail) });
    },
  });
}
