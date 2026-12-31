# kainchi
Kainchi: no more waiting, no more registers. Booking, queue, billing and commission tracking for Indian salons.

## Development

Requires Node 20 or newer.

```
npm install
npm run dev        # start the app at http://localhost:5173
npm test           # run the tests
npm run build      # type-check and build for production
```

The plan and scope are in [docs/mvp.md](docs/mvp.md).

Data lives in the browser (IndexedDB) and the app works fully without a server.
To start again from the setup screen, clear the site data for localhost in the
browser.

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
   (see Deployment). Without it, paste the file into the Supabase SQL editor
   and run it, and again whenever the file changes.
3. In Supabase, under Authentication, URL Configuration, add every address the
   app is opened from (for example `http://localhost:5173`) to Redirect URLs,
   so the sign-in email link can return to the app.
4. Restart `npm run dev`, then in the app go to Owner, Settings, Online and
   sign in with an email address.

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

Pushing to `main` runs the tests, builds, and publishes to GitHub Pages
(`.github/workflows/deploy.yml`). One-time setup in the GitHub repository:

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

The site is served from `/<repository name>/`. If you move to your own domain,
change `VITE_BASE` in the workflow to `/`.
