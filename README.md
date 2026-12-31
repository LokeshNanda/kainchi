# Kainchi

**No more waiting, no more registers.** Queue, billing and commission tracking
for Indian salons and barbershops, built to run on the phone that is already
at the counter.

[![Test and deploy](https://github.com/LokeshNanda/kainchi/actions/workflows/deploy.yml/badge.svg)](https://github.com/LokeshNanda/kainchi/actions/workflows/deploy.yml)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](LICENSE)

Kainchi (Hindi for scissors) replaces the paper register. Every service is
entered as a bill tagged to the person who did it, in about ten seconds. From
those entries the owner gets the day's closing, income reports and each staff
member's commission, with no late-night arithmetic. Customers see a live queue
with honest wait times and can join it from their own phone.

Live app: https://lokeshnanda.github.io/kainchi/ (a salon has to be registered
by an admin before its owner can sign in, see [Admin page](#admin-page)).

## Screenshots

Taken from a demo salon with made-up names and figures.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/counter.png" width="200" alt="Counter screen with a name tile for each person"><br><sub><b>Counter</b><br>One tile per person, opened with a PIN</sub></td>
    <td align="center"><img src="docs/screenshots/entry.png" width="200" alt="New entry screen with two services ticked"><br><sub><b>New entry</b><br>Tap the services, then Cash or UPI</sub></td>
    <td align="center"><img src="docs/screenshots/customer-screen.png" width="200" alt="Customer screen showing who is being served and who is waiting"><br><sub><b>Customer screen</b><br>The live queue, with wait times</sub></td>
    <td align="center"><img src="docs/screenshots/owner-today.png" width="200" alt="Owner's Today screen with income, cash and UPI"><br><sub><b>Owner, Today</b><br>Income, cash and UPI, per person</sub></td>
  </tr>
</table>

<table>
  <tr>
    <td align="center" valign="top"><img src="docs/screenshots/queue.png" width="230" alt="Queue screen with customers being served, waiting, and staff status"><br><sub><b>Queue</b><br>Walk-ins, no-shows and who is away</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/reports.png" width="230" alt="Reports screen with income and commission per staff member"><br><sub><b>Reports</b><br>Commission per person, shareable</sub></td>
    <td align="center" valign="top"><img src="docs/screenshots/setup.png" width="230" alt="Setup screen where the owner adds staff"><br><sub><b>Setup</b><br>About ten minutes, four steps</sub></td>
  </tr>
</table>

## Features

**Billing**

- A bill is a few taps: pick the services, then Cash or UPI. Staff can undo
  their own entry for 2 minutes.
- Entries are never edited in place. A correction by the owner cancels the old
  entry and adds a new one that points back to it, so there is a full trail.
- Optional price change on a bill (for discounts), flagged for the owner.
- Two entry modes: staff enter their own bills, or only the owner does.

**Commission**

- Percentage of the bill, a fixed amount per service, or salary only, set per
  staff member.
- A service can carry its own rate that replaces the staff member's.
- Rates and prices are copied onto each bill, so changing them later never
  rewrites history.
- An owner who also serves customers gets their own tile, opened with the
  owner PIN, and earns no commission.

**Queue**

- Walk-ins are added at the counter, or join by scanning a QR code. They can
  say which services they want and who should serve them.
- Wait times come from how long each service has really taken in this salon,
  measured from past visits.
- One tap seats a customer who never joined the queue, so a busy chair counts
  as busy.
- Staff on a break or a day off are marked away and stop counting as a chair.
- A customer who is called and is not there is passed over without holding up
  anyone behind them. Customers can also leave the queue from their own phone.

**For the owner**

- Today at a glance: income, cash and UPI split, and a row per person.
- Close the day by counting the cash. The app shows what was expected and the
  difference, then locks the day.
- Reports for the last 7 days, this month, last month or any dates, by day,
  by staff member and by service. Commission can be shared over WhatsApp.

**Built for a shop counter**

- Works with no internet. All data lives on the phone and syncs when a
  connection is there.
- Installs to the home screen like an app (PWA).
- English and Hindi, switchable from the counter screen.
- Money is stored as whole paise, never as decimals.

## How it works

Kainchi is offline first. The phone is the source of truth: every screen reads
and writes a local database (IndexedDB), so the counter keeps working when the
network does not.

```
 Counter phone (PWA)                         Supabase
+----------------------+                  +----------------------------+
| React screens        |   push changed   | Postgres with row-level    |
|   read and write     |   rows, pull     | security: an owner reaches |
| IndexedDB (Dexie)    | <--------------> | only their own salon       |
|   the source of truth|   newer rows     |                            |
+----------------------+                  | Functions for the customer |
                                          | link and the admin page    |
 Customer's phone  ---------------------> +----------------------------+
   /q/<code>, no sign-in, reads and joins today's queue only
```

- **Sync** is two-way and row based. A row changed on the phone is marked and
  pushed. Rows changed on the server are pulled by timestamp. A row with
  unsent local changes is never overwritten by a pull.
- **The customer link** never touches the salon's tables directly. It goes
  through a few database functions that expose first names, tokens and staff
  names for today's queue, and nothing else.
- **Licences** decide whether a salon may sync. The rule is mirrored in the
  app so it also holds offline.

The full plan, rules and data model are in [docs/mvp.md](docs/mvp.md).

## Tech stack

| Area | Choice |
|---|---|
| App | React 19, TypeScript, Vite |
| Styling | Tailwind CSS 4 |
| Local data | IndexedDB through Dexie |
| Server | Supabase (Postgres, Auth, row-level security) |
| Offline and install | vite-plugin-pwa (Workbox) |
| Languages | i18next (English, Hindi) |
| Tests | Vitest, Testing Library, fake-indexeddb |
| Hosting | GitHub Pages, deployed by GitHub Actions |

## Getting started

Requires Node 20 or newer.

```
git clone https://github.com/LokeshNanda/kainchi.git
cd kainchi
npm install
npm run dev
```

Open http://localhost:5173. With no server settings the app runs fully on the
device: it opens on the setup screen, and nothing leaves the browser. To start
again from setup, clear the site data for localhost in the browser.

| Command | What it does |
|---|---|
| `npm run dev` | Start the app at http://localhost:5173 |
| `npm test` | Run the tests once |
| `npm run typecheck` | Type-check without building |
| `npm run build` | Type-check and build for production into `dist` |
| `npm run preview` | Serve the production build locally |

## Project structure

```
src/
  App.tsx            which screen is showing, and the moves between them
  db.ts              local database: tables, types, change tracking
  screens/           one file per screen (counter, entry, queue, owner, admin)
  lib/               rules with no UI: bills, commission, queue, reports, sync
  i18n/              English and Hindi strings
supabase/schema.sql  server tables, security policies and functions
docs/                the MVP plan and the sign-in email setup
.github/workflows/   test, database update and deploy
```

## Testing

```
npm test
```

The suite has unit tests for the rules (commission, wait estimates, reports,
licences, sync) and flow tests that drive the whole app the way a person
would, from setup to a closed day. It runs against an in-memory database and
needs no server. The same tests run on every pull request and before every
deploy.

The SQL in `supabase/schema.sql` is not covered by these tests. After changing
it, try the affected screen against a real Supabase project.

## Online features (optional)

Owner sign-in, backup, using the salon on a second phone, and the customer
queue link all need a Supabase project.

1. Create `.env.local` in the project root (it is ignored by git):

   ```
   VITE_SUPABASE_URL=https://<project>.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
   ```

   Use the publishable key only. The secret key must never go in this file.
2. Create the tables from [supabase/schema.sql](supabase/schema.sql). The
   deploy workflow does this by itself once the `SUPABASE_DB_URL` secret is set
   (see [Deployment](#deployment)). Without it, paste the file into the
   Supabase SQL editor and run it, and again whenever the file changes. The
   file is written to be safe to run any number of times.
3. In Supabase, under Authentication, URL Configuration, add every address the
   app is opened from (for example `http://localhost:5173`) to Redirect URLs,
   so the sign-in email link can return to the app.
4. Restart `npm run dev`, then sign in with an email address that an admin has
   registered for a salon.

The customer link is `/q/<code>`, a path with no file behind it. The build
writes `404.html` as a copy of `index.html`, which is how GitHub Pages serves
the app for such paths. Other hosts need a rule that serves `index.html` for
unknown paths.

## Admin page

Salons are registered by an admin, at `/admin` on the site. Nobody can set up
a salon just by opening the app.

- **Add a salon**: enter the owner's email, the salon name, a plan (trial or
  paid) and the last valid day. The owner then signs in to the app with that
  email and goes through setup. One email runs one salon.
- **Plan end**: the owner sees a warning from 7 days before the end date. The
  salon keeps working for 3 days after it, then the app and the customer link
  stop until an admin extends the date. The rule holds offline as well.
- **On hold**: stops a salon at once. Nothing is ever deleted.
- **People**: make another email an admin, or remove that. The last admin
  cannot be removed.

Admins see each salon's name, owner email, plan and last-used date. They have
no access to bills, income, staff or customers.

To use the app yourself, add a salon for your own email first.

## Sign-in emails

Owners sign in with a code sent to their email. The full walkthrough, with
the Resend setup and a troubleshooting table, is in
[docs/email-setup.md](docs/email-setup.md). In short, three one-time settings
in Supabase, under Authentication:

1. **Email sender**: Supabase's built-in sender allows only a few emails an
   hour. Turn on custom SMTP with a service such as Resend, then raise the
   email limit under Rate Limits.
2. **Email template**: edit the Magic Link template so the email shows the
   code, for example `Your Kainchi code is {{ .Token }}`.
3. **Who may sign up**: under Hooks, enable "Before User Created", choose the
   Postgres type and the function `hook_allow_signup`. From then on only an
   email registered on the admin page, or made an admin, can sign in for the
   first time. Others are told the email is not registered and no email is sent.

## Deployment

Pushing to `main` runs the tests, updates the database, builds, and publishes
to GitHub Pages (`.github/workflows/deploy.yml`). One-time setup in the GitHub
repository:

1. Settings, Pages: set Source to "GitHub Actions".
2. Settings, Secrets and variables, Actions, Variables tab: add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository
   variables. They are variables and not secrets because both values are
   shipped to every visitor's browser anyway.
3. On the Secrets tab of the same page, add `ADMIN_EMAIL` with your own email.
   The deploy makes that email an admin. Without the database secret below,
   run `select public.bootstrap_admin('you@example.com');` in the Supabase SQL
   editor instead.
4. Optional, so database changes apply themselves: on the same Actions page,
   Secrets tab, add `SUPABASE_DB_URL`. In Supabase press Connect and copy the
   "Session pooler" connection string, with your database password filled in.
   The "Direct connection" string does not work from GitHub. This one is a
   real secret: it gives full access to the database.
5. In Supabase, add the site address (for example
   `https://<user>.github.io/kainchi/`) to Authentication, URL Configuration,
   Redirect URLs, and set it as the Site URL.

| Name | Kind | Needed for |
|---|---|---|
| `VITE_SUPABASE_URL` | Variable | Any deploy. The build stops without it. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Variable | Any deploy. The build stops without it. |
| `ADMIN_EMAIL` | Secret | Making the first admin during a deploy |
| `SUPABASE_DB_URL` | Secret | Applying `supabase/schema.sql` during a deploy |

The site is served from `/<repository name>/`. If you move to your own domain,
change `VITE_BASE` in the workflow to `/`.

## Security and privacy

- **Each owner reaches only their own salon.** This is enforced in the
  database with row-level security, not only in the app.
- **Writes stop when a licence is on hold or has expired.** The database
  refuses them, whatever the app sends.
- **The customer link shows little.** First names, token numbers and staff
  names for today's queue. No phone numbers, no bills, and not which services
  another customer picked.
- **Only the phone that joined can leave.** A customer leaves the queue with a
  code given to their phone when they joined.
- **Admins cannot see business data.** The admin page is served by functions
  that return who runs which salon and its plan, and nothing else.
- **PINs are light security.** Staff and owner PINs are stored as salted
  hashes and checked on the device, so they work offline. They stop staff
  entering under each other's names. They are not protection against someone
  determined who has the unlocked phone.
- **Rows are never deleted.** Bills, queue entries and salons are cancelled,
  marked or put on hold, so history stays intact.

## Known limits

- One salon per owner account.
- Business dates on the customer link assume Indian time.
- No appointment booking, inventory, staff advances or payouts yet. The plan
  for later phases is in [docs/mvp.md](docs/mvp.md).
- The Hindi text is a draft and needs a read-through by a native speaker.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run
`npm test` and `npm run typecheck`. Changes to behaviour should come with a
test, and changes to `supabase/schema.sql` must stay safe to run again on an
existing database (see the notes at the top of that file).

## License

[GNU General Public License v3.0](LICENSE)
