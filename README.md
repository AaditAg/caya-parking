# Caya Parking

Neighbour-to-neighbour parking for residents of Caya and Caya II. Residents offer spare driveway spaces, ask for spaces when guests visit, and see it all on an illustrated map of the community.

Run by residents. Not affiliated with the developer or community management.

## Run it locally

Needs Node 20.9 or newer. No accounts or API keys.

```bash
npm install
npm run setup      # creates a local database in data/pg, loads 247 villas and demo data
npm run dev        # http://localhost:3000
```

No database server is needed: without `DATABASE_URL`, the app uses Postgres embedded in the app itself (PGlite). Only one process can use it at a time, so stop the app before running a database command.

To start again with fresh demo data, stop the app, delete the `data` folder and run `npm run setup`.

### Demo logins

The password for every demo account is `caya-demo-2026`.

| Who | Email | Villa |
| --- | --- | --- |
| Host with a need, a pending request and bookings | `host@demo.caya` | 27, Caya |
| Owner in the other phase | `owner@demo.caya` | 187, Caya II |
| Admin | `admin@demo.caya` | 1, Caya |
| 38 more residents | `villa35@demo.caya`, `villa163@demo.caya`, ... | same number |

Two people, at villas 7 and 120, are waiting for the admin to approve them.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` / `build` / `start` | Development server, production build, production server |
| `npm run db:migrate` | Applies database migrations |
| `npm run db:seed` | Adds any missing villas. Safe in production and safe to repeat: existing rows are never changed |
| `npm run db:demo` | Demo data. Refuses to run with `NODE_ENV=production`, a hosted database, or a database that already has accounts |
| `npm run admin:create` | Creates an admin. Asks questions, or reads `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_MOBILE`, `ADMIN_PASSWORD`, `ADMIN_VILLA` |
| `npm run email:connect -- name@gmail.com` | Checks a Gmail app password, sends a test email and stores the SMTP settings in Vercel. Redeploy afterwards |
| `npm run maintenance` | Deletes old number plates, sessions and notifications, and marks expired requests |
| `npm run lint` / `typecheck` / `test` | ESLint, TypeScript, Vitest |
| `npm run test:e2e` | Playwright, against a production build. Run `npm run build` first |
| `npm run check` | All of the above, in order |

End-to-end tests use the Google Chrome already on your computer. To run the tests against a throwaway Postgres server instead of the embedded one, set `TEST_DATABASE_URL` (unit) or `E2E_DATABASE_URL` (end-to-end, needs an empty database). Never point these at Supabase. To use Playwright's own browser: `npx playwright install chromium`, then `PW_CHANNEL=chromium npm run test:e2e`.

## Environment variables

Copy `.env.example` to `.env`. Everything is optional in development. No Supabase API keys are used, and nothing here may start with `NEXT_PUBLIC_`, because that would publish it to the browser.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Postgres connection string, for example from Supabase. Defaults to the embedded database in `./data/pg` |
| `APP_URL` | Public address, used in email links. On Vercel it defaults to the production address |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Turns on real email. Without `SMTP_HOST`, emails are printed to the console in development and skipped in production |

## Architecture

Next.js App Router, TypeScript strict, Tailwind CSS, Drizzle ORM with Postgres (Supabase in production, PGlite locally).

```
src/data      villas.ts (geometry), streets.ts, landmarks.ts, trees.ts
src/db        schema, client and write transactions, migrations and villa seed
src/lib       pure logic: capacity, Dubai time, geometry, walking graph, bay status
src/server    accounts, parking rules, admin, queries, email, server actions
src/components  map/ (SVG and camera), home/ (map screen), and the other pages
src/app       routes; everything inside (app) requires a login
```

- **Capacity.** `src/lib/capacity.ts` finds the busiest moment inside a window. Offers and live pledges reserve a villa's 2 spaces; bookings sit inside them and are never added again. Windows are half-open, so 7pm to 7pm is back to back.
- **No double booking.** Each change runs in one transaction that first takes a single advisory lock (`writeTx`), so the check and the write can never interleave with someone else's. The tests approve six requests at once. Database constraints also reject impossible rows, such as more than 2 spaces or a window over 48 hours.
- **Supabase.** All tables are in a separate `caya` schema that Supabase's public API does not expose, with row level security on and no policies. Only the server's own connection can read them. The app uses its own login rather than Supabase Auth, so no Supabase keys are needed.
- **Privacy.** `src/server/queries.ts` builds every response field by field. Contact details and plates come only from `getBooking`, which returns nothing unless the reader belongs to one of the two villas and the booking is confirmed. The map gets free time only, so a fully booked villa looks the same as one with nothing offered.
- **Guest links.** `/guest/<token>` is the one page that shows booking data without a login. The host turns it on per booking. `getGuestView` returns only the two villas, times, note and a numbered map with nothing about other villas' offers or residents, and the link ends 3 hours after the booking or when it is cancelled.
- **Tour.** `src/components/home/Tour.tsx` runs once per person on the map, and again from the Account page (`/map?tour=1`).
- **Live updates.** Open pages call `/api/pulse` every 4 seconds while visible (every 30 after 5 idle minutes). `writeTx` raises one version number with every change, and a page reloads its data only when that number moves. No browser connects to Supabase.
- **Access.** Every page, API route and action checks the session on the server. Admin functions check the role themselves. Sessions are random tokens stored as hashes and are deleted on deactivation. Passwords use Argon2id. New sign-ups can't log in until an admin approves them. Password reset links are stored as hashes, work once and last an hour.
- **Map.** One SVG with `viewBox="0 0 1230 1180"`. Pan and zoom set a transform directly, so React does not re-render while dragging. Below 0.78 pixels per map unit, villas simplify and free spaces are grouped into counts.
- **Walking routes.** `src/lib/graph.ts` joins streets and footpaths into a graph and runs Dijkstra from the resident's door. Gate suggestions use streets only.

### Where the map came from

Plot outlines, streets and parks were measured from two images of the community, then checked by drawing them back over both. The images belong to someone else, so they are kept out of this repository and the app does not use them.

Two things differed from the original brief:

- The supplied images have a different crop from the ones first measured, so "scale by width" does not line up. The transforms that fit are `X = 0.555x + 22.7, Y = 0.555y + 74.8` for Caya1.png and `X = 0.708x + 30.7, Y = 0.708y + 549.1` for Caya2.png, in image pixels.
- The suggested Caya II transform was refined from the circular lawn, sports court, amphitheatre and eastern circle to `X = 1.2186x + 3.2, Y = 1.2186y + 339.3`. That reduced the mismatch from as much as 9 units to under 4.

`x, y` is the centre of the plot, not the number on the roof, and plots taper on curved streets.

## Deployment

Any Node host works, including Vercel, with Supabase as the database.

### Connect Supabase

1. In the Supabase dashboard open **Connect**, choose **Transaction pooler**, and copy the address.
2. Run `npm run db:connect`. Paste the address when asked. It saves it in `.env` as `DATABASE_URL` and tests the connection. It asks for the password only if the address still says `[YOUR-PASSWORD]`. This file is ignored by git. Never commit it.
3. Run `npm run db:migrate`, then `npm run db:seed` (247 villas), then `npm run admin:create`.

Everything is created in the `caya` and `caya_migrations` schemas, so existing tables are left alone. Do not add `caya` to the exposed schemas in the API settings. While `DATABASE_URL` is in `.env`, `npm run dev` uses Supabase too. Remove it to go back to the local database.

### Vercel

Pushing to `main` deploys to production. Other branches get a preview address. Functions run in Dublin (`dub1`, set in `vercel.json`), next to the database in `eu-west-1`.

- Set `DATABASE_URL` as a sensitive variable for Production and Preview, plus the SMTP variables once you have an email provider. After changing a variable, redeploy.
- **Previews use the live database** unless Preview has its own `DATABASE_URL` from a separate Supabase project.
- Vercel only builds commits whose author is a GitHub account linked to the Vercel account. If a deployment says "blocked", check `git config user.email`.
- GitHub Actions runs lint, type check, unit tests and a build on every pull request and push to `main`. It does not hold up the Vercel deployment.

**Deploy an update:** make a branch, open a pull request, check it passes, then merge to `main`. If the change adds a file in `drizzle/`, run `npm run db:migrate` before merging.

**Roll back:** in Vercel open **Deployments**, find the last good one, and choose **Instant Rollback**, or run `vercel rollback`. New pushes stop going live until you promote a deployment again. Then undo the change with `git revert <commit>` and push. A rollback does not undo database migrations.

### Another host

Set `DATABASE_URL`, `APP_URL` and the SMTP variables, then run `npm run build` and `npm start` over HTTPS, behind a proxy that sets `X-Forwarded-For`. Rate limits use the last address in that header. Schedule `npm run maintenance` daily if you like. The app also does this itself while people are using it.

The connection to the database is encrypted, but the server's certificate is not checked against Supabase's own certificate authority.

## Backups

Check what your Supabase plan includes under **Database > Backups**. To take your own copy, use the direct or session address, not the transaction pooler:

`pg_dump "postgresql://..." --schema=caya --schema=caya_migrations --no-owner -f backup.sql`

Backups contain names, mobile numbers and possibly number plates. Encrypt them and delete them on a schedule.

## Assumptions

- Any resident of a villa can act for it, and all its residents get its notifications.
- A villa number is visible with a request or pledge. Names and mobile numbers are not.
- A request that starts "now" would expire instantly, so the owner gets 30 minutes to answer. All others expire at their start time. Needs work the same way.
- A pledge covers the need's whole time window. When a need is full, remaining pledges are released and those neighbours are told.
- "Stop looking" on a need releases unanswered pledges but keeps confirmed bookings.
- Editing an offer closes pending requests that no longer fit and tells those hosts.
- Cancelling a booking stops sharing contact details and deletes its plates straight away.
- If a villa's last resident is deactivated, its offers, needs and bookings are cancelled and neighbours told.
- Open posts appear in the app for everyone. They are emailed only to people who opted in, at sign-up or on the Notifications page. Requests to a villa are always emailed.
- One villa can be asked privately even if it has offered nothing. A yes books straight away, using a space already offered at that time if there is one and making that offer longer to fit. A villa can wait for up to 5 such answers at a time.
- Offer notes, need notes and request messages can be read before a booking. The forms ask people not to include personal details in offer notes.
- One guest plate per booked space.
- "Tonight" means 7pm. "This weekend" means Saturday at 7pm, or Sunday if it is already Sunday.
- Walking times assume about 0.5 metres per map unit and 75 metres a minute. Both are estimates.
- Changing a villa's number to one already in use swaps the two.
- Email addresses are not confirmed automatically. The admin checks who is signing up, and the mobile number is shown for that.
- A declined sign-up is deleted. An unanswered one is deleted after 30 days.
- Until SMTP is set up, admins can create a password link for a resident. Admins reset their own password by email.
