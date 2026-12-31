# Sign-in email setup: Resend and Supabase

Owners and admins sign in with a 6-digit code sent to their email. This guide
sets up the email sender, the email template and the rule for who may sign up.
It is done once per Supabase project.

Last checked against the Supabase and Resend docs on 1 January 2027. Menu
names in both dashboards change from time to time, so the wording on screen
may differ a little.

## Why this is needed

Supabase's built-in email sender is for testing only:

- It sends about 2 emails an hour for the whole project.
- It only delivers to addresses that are on the Supabase team. Anyone else
  gets "Email address not authorized".
- On newer free projects, email templates cannot be edited while it is in use.

So no salon owner can sign in until a real sender is connected. Do the parts
below in order.

The links use `_` in place of the project id. Supabase sends you to your own
project when you open them.

## Part 1: Resend account and domain

1. Sign up at <https://resend.com>.
2. Go to Domains and click Add Domain. Enter a subdomain of a domain you own,
   for example `mail.example.com`. Resend recommends a subdomain so sign-in
   emails do not affect the main domain's reputation.
3. Choose the region closest to your users.
4. Open the Records tab. Resend lists DNS records (TXT, MX and possibly CNAME,
   for SPF and DKIM). Copy each one exactly into the DNS provider for the
   domain.
   - On Cloudflare, set these records to "DNS only", not proxied.
5. Wait for the domain to show as verified. This is often within 15 minutes
   and can take up to 72 hours. After 72 hours, use Restart verification.
6. Optional: add a DMARC record afterwards. It helps emails stay out of spam.

## Part 2: Resend API key

1. In Resend, go to API Keys and create a key.
2. Choose "Sending access", not full access, and restrict it to the domain
   added in Part 1.
3. Copy the key at once. Resend shows it only one time.

The key goes into Supabase and nowhere else. Never put it in the repository,
in `.env.local`, or in a chat.

## Part 3: Supabase custom SMTP

1. In Supabase, open Authentication, then Email (under Notifications), then
   SMTP Settings: <https://supabase.com/dashboard/project/_/auth/smtp>
2. Enable custom SMTP and fill in:

   | Field        | Value                                                   |
   | ------------ | ------------------------------------------------------- |
   | Sender email | An address on the verified subdomain, such as `kainchi@mail.example.com` |
   | Sender name  | `Kainchi`                                               |
   | Host         | `smtp.resend.com`                                       |
   | Port         | `465`                                                   |
   | Username     | `resend`                                                |
   | Password     | The Resend API key                                      |

3. Save.

The sender email must be on the exact domain or subdomain verified in Resend.
If only `mail.example.com` is verified, `kainchi@example.com` is rejected.

## Part 4: Rate limit

With custom SMTP on, Supabase allows 30 emails an hour. That is enough to
start. To raise it, look for Rate Limits under Authentication.

Supabase also refuses a second email to the same address within a minute.
The sign-in screen's "Send a new code" button waits 60 seconds for this reason.

## Part 5: Email templates

1. Open the Email Templates page:
   <https://supabase.com/dashboard/project/_/auth/templates>
2. Edit the Magic Link template so the body shows the code, for example:

   ```
   Your Kainchi code is {{ .Token }}
   ```

3. Make the same edit to the Confirm Signup template. Supabase may use that
   one for a person's very first sign-in, and its docs do not say either way.

Without `{{ .Token }}` the email carries only a link, and the sign-in screen
asks for a code the person never received.

## Part 6: Limit who can sign up

The database has a function, `hook_allow_signup` (in `supabase/schema.sql`),
that lets only these emails sign in for the first time:

- an email registered for a salon on the admin page
- an email that has been made an admin

To switch it on:

1. Open Authentication, then Hooks:
   <https://supabase.com/dashboard/project/_/auth/hooks>
2. Add a hook and pick "Before User Created".
3. Choose the Postgres function type.
4. Select schema `public` and function `hook_allow_signup`.

Before switching it on, make sure your own email is an admin (the
`ADMIN_EMAIL` secret in the deploy workflow, see the README). Otherwise you
lock yourself out of a first sign-in.

## Part 7: Test

1. Open the admin page (`/admin` on the site) and ask for a code with the
   admin email.
2. The email should come from the Kainchi sender address and contain a
   6-digit code.
3. Try an email that is not registered. The screen should say the email is
   not registered, and no email should be sent.

## When something goes wrong

| What you see | Likely cause | What to do |
| --- | --- | --- |
| "Too many sign-in emails just now" | The hourly limit, or a second request inside a minute | Wait and retry. A code already received still works. Raise the limit in Part 4 if it keeps happening. |
| "Email address not authorized" | Custom SMTP is not on, so the built-in sender is in use | Finish Part 3. |
| No email arrives | DNS not verified, or the sender address is on the wrong domain | Check Resend's Emails page. It shows whether Supabase handed the email over and whether it was delivered. |
| Email has a link but no code | The template lacks `{{ .Token }}` | Redo Part 5 for both templates. |
| "This email is not registered" for a real owner | No salon was added for that exact email | Add the salon on the admin page, then ask the owner to try again. |
| The sign-in link opens the wrong page | The site address is missing in Supabase | Under Authentication, URL Configuration, set the Site URL and add the site address to Redirect URLs. |
