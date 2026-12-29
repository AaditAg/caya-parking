import nodemailer from "nodemailer";

export interface Mail { to: string; bcc?: string[]; subject: string; text: string; link: string }
export interface Mailer { send(mail: Mail): Promise<void> }

/** Vercel supplies the production address itself, so links work even before APP_URL is set. */
const siteUrl = () => (process.env.APP_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000")).replace(/\/$/, "");
/** In development, emails are printed to the console instead, which is just as useful. */
export const canEmail = () => Boolean(process.env.SMTP_HOST) || process.env.NODE_ENV !== "production";

const DISCLAIMER = "Run by residents. Not affiliated with the developer or community management.";
const BUTTONS: [prefix: string, label: string][] = [
  ["/reset", "Choose a new password"],
  ["/bookings/", "See the booking"],
  ["/parking", "Open My Parking"],
  ["/map?need=", "See the post"],
  ["/admin", "Review sign-ups"],
  ["/login", "Log in"],
  ["/register", "Sign up again"],
];
const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Email apps ignore most modern CSS, so this uses tables and inline styles, with no images or outside files.
 * Everything is escaped, because some of the text is written by residents.
 */
export function renderMail(m: Mail): { text: string; html: string } {
  const url = `${siteUrl()}${m.link}`;
  const label = BUTTONS.find(([prefix]) => m.link.startsWith(prefix))?.[1] ?? "Open Caya Parking";
  const font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const [first, ...rest] = m.text.split("\n\n").map(escape);
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light"><title>${escape(m.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5efe3">
<div style="display:none;max-height:0;overflow:hidden">${first}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5efe3"><tr><td align="center" style="padding:28px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px">
<tr><td style="padding:0 4px 16px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td width="32" height="32" align="center" style="${font};background:#1f5b42;border-radius:8px;color:#ffffff;font-size:18px;font-weight:700;line-height:32px">P</td>
<td style="${font};padding-left:10px;color:#26332b;font-size:17px;font-weight:700">Caya Parking</td></tr></table></td></tr>
<tr><td style="background:#fffdf8;border:1px solid #e0d6bf;border-radius:16px;padding:26px 24px">
<h1 style="${font};margin:0 0 12px;color:#26332b;font-size:22px;line-height:1.3;font-weight:700">${escape(m.subject)}</h1>
<p style="${font};margin:0;color:#3d4a41;font-size:16px;line-height:1.55">${first}</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr><td style="background:#1f5b42;border-radius:12px">
<a href="${escape(url)}" style="${font};display:inline-block;padding:13px 24px;color:#ffffff;font-size:16px;font-weight:700;text-decoration:none">${label}</a></td></tr></table>
${rest.map((p) => `<p style="${font};margin:22px 0 0;color:#5d6a60;font-size:14px;line-height:1.5">${p}</p>`).join("\n")}
</td></tr>
<tr><td align="center" style="${font};padding:18px 12px 0;color:#5d6a60;font-size:13px;line-height:1.5">${DISCLAIMER}</td></tr>
</table></td></tr></table></body></html>`;
  return { text: `${m.text}\n\n${label}: ${url}\n\n${DISCLAIMER}`, html };
}

const consoleMailer: Mailer = {
  async send(mail) {
    // Production logs should not collect residents' addresses.
    if (process.env.NODE_ENV === "production") return;
    console.log(`[email] to ${mail.bcc?.join(", ") ?? mail.to}: ${mail.subject}\n${renderMail(mail).text}\n`);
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
      await transport.sendMail({ from, to: mail.to || from, bcc: mail.bcc, subject: mail.subject, ...renderMail(mail) });
    },
  });
}
