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

## Deployment

Pushing to `main` runs the tests, builds, and publishes to GitHub Pages
(`.github/workflows/deploy.yml`). One-time setup in the GitHub repository:

1. Settings, Pages: set Source to "GitHub Actions".
2. Settings, Secrets and variables, Actions, Variables tab: add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository
   variables. They are variables and not secrets because both values are
   shipped to every visitor's browser anyway.
3. Optional, so database changes apply themselves: on the same Actions page,
   Secrets tab, add `SUPABASE_DB_URL`. In Supabase press Connect and copy the
   "Session pooler" connection string, with your database password filled in.
   The "Direct connection" string does not work from GitHub. This one is a
   real secret: it gives full access to the database.
4. In Supabase, add the site address (for example
   `https://<user>.github.io/kainchi/`) to Authentication, URL Configuration,
   Redirect URLs, and set it as the Site URL.

The site is served from `/<repository name>/`. If you move to your own domain,
change `VITE_BASE` in the workflow to `/`.
