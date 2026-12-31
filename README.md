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
2. Run [supabase/schema.sql](supabase/schema.sql) once in the Supabase SQL
   editor. It is safe to run again after pulling changes to that file.
3. In Supabase, under Authentication, URL Configuration, add every address the
   app is opened from (for example `http://localhost:5173`) to Redirect URLs,
   so the sign-in email link can return to the app.
4. Restart `npm run dev`, then in the app go to Owner, Settings, Online and
   sign in with an email address.

The host must serve `index.html` for unknown paths, because the customer link
is `/q/<code>`.
