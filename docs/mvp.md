# Kainchi MVP draft

Status: draft, written before the salon visit. Items marked **OPEN** depend on what we learn there.

## Build status

Last updated 2026-12-31. Everything below runs on one device with no backend.

| Build step (section 9) | State |
|---|---|
| 1. Project setup, data model, salon setup flow | Done. The owner screens open with a device PIN. The owner's account is an email sign-in, used for sync. |
| 2. Counter flow | Done |
| 3. Offline and sync | Done. All data is local and syncs both ways to Supabase once the owner signs in (Settings, Online). |
| 4. Owner Today and corrections | Done |
| 5. Day closing | Done |
| 6. Reports and commission | Done |
| 7. Hindi, device enrolment, polish | Hindi is drafted and needs a native read. A second phone is added by signing in on it from the setup screen, which brings the salon down. There is no per-device enrol or revoke yet. |
| 8. Pilot | Not started |

### Services in the queue

A customer joining the queue can say which services they want. It is optional
and is only a hint: the bill is whatever staff enter. It does three things.

- Wait estimates count each customer for the time their services take, not a
  flat average. A customer who picked nothing counts for the usual time.
- Staff see the picked services in the queue.
- When staff take that customer, the bill opens with those services ticked.

Each service can have an owner-entered "minutes it takes". The app also times
real visits: when a customer is called from the queue and billed for exactly
one service, the time between is a sample for that service. After 5 samples
the middle value of the last 20 replaces the owner's figure. Visits under 3
minutes or over 3 hours are ignored, as are bills with several services.
The owner can switch a service to "Always use my minutes" to keep their own
figure. Timing carries on in the background and is shown beside the field.

Prices show on the customer link only if the owner turns that on in Settings.

A chair counts as busy only while a queue customer is being served in it, so
two things keep the wait honest for customers who never join the queue:

- **Walk-in.** A stylist taps "Start walk-in" on their entry screen (or anyone
  taps "Walk-in" beside their name on the Queue screen) when they seat someone
  who did not join. It needs no name, fills the chair, and the bill closes it.
- **Away.** A stylist on a break or a day off is marked "Away", by themselves
  or from the Queue screen. They stop counting as a chair and are not offered
  on the customer link. The mark is for one business day, and it also clears
  when they take a customer.
Customers who join and never turn up are handled in three ways:

- **Leave the queue.** A customer who joined from the link can take themselves
  off it from their ticket, with two taps. Their phone was given a code when
  they joined, and the server asks for it, so nobody else can remove them.
- **Not here.** When a customer is called and is not in the shop, staff tap
  "Not here" on the entry screen's "Next in queue" line or on the Queue screen.
  The customer keeps their token and moves to the end of the list, and can
  still be called when they arrive. Staff remove them if they never do.
- **No one waits behind a no-show.** A customer marked "Not here" is left out
  of every wait estimate until someone takes them.

Nothing is removed on a timer, because that would sometimes remove a customer
who is sitting in the shop.

The link never shows which services another customer picked.

## Admin and licences

Built after Phase 2. Whoever runs Kainchi registers each salon at `/admin`
(owner email, plan, end date), can put it on hold, and can make other people
admins. Owners sign in before setup, and the database refuses a salon without
a usable licence. Admins cannot read a salon's bills or income. Payments are
not built: the end date is set by hand when money is received.

## Phase 2 (queue)

| Feature | State |
|---|---|
| Live queue on the counter device | Done. Add walk-ins, call them to a chair, wait estimates, and the bill finishes the customer. |
| Customer screen with self check-in | Done, on a salon device turned toward customers. |
| Customer link and QR code | Done. `/q/<code>` shows the live queue from the server and lets a customer join. The QR code is in Settings, Online, and on the customer screen. |
| WhatsApp "your turn is next" message | Skipped for now because of the per-message cost. |

How the queue works:

- Tokens restart at 1 each business day. Queue rows are never deleted: a customer who walks out is marked as left.
- A staff member serves one queue customer at a time. Saving a bill finishes the customer they are serving, and undoing that bill puts the customer back in the chair.
- Wait estimates treat each working staff member as a chair. They use the salon's "usual minutes per customer" setting (default 20) until three customers have been timed that day, then the day's real average.
- Managing the queue needs no PIN, the same as the staff tiles.
- Queue order is arrival time. Tokens are labels: the counter gives 1 upward and the customer link gives 501 upward, so the two never clash while the counter phone is offline.
- The customer link shows first names, tokens and staff names only. It reads through two database functions and has no access to the tables.

How sync works:

- The device stays the source the app reads and writes. Every local write marks its row as changed, and sync pushes changed rows and pulls rows the server changed since the last pull.
- A row with unsent local changes is never overwritten by a pull. The local change is pushed and wins.
- Sync runs after each change, every 30 seconds while the app is open, and when the phone comes back online.
- Rows are never deleted on either side.
- The server schema is `supabase/schema.sql`. Each owner can read and write only their own salon, enforced by row-level security.
- Known limits: one salon per owner account is assumed. Business dates on the customer link assume Indian time. Bill lines are stored as JSON on the bill, not as a separate table.

Not yet built from this plan: the audit log table (cancellations and corrections are recorded on the bills themselves, but price and rate changes in Settings are not logged), reordering services, and sharing the commission report as an image.

## 1. Goal

Replace the paper register in a walk-in, low-ticket salon (about 4 staff, 40 customers a day).

The MVP does one thing: every service is entered as a bill tagged to a staff member, in about 10 seconds. From those entries the owner gets daily closing, income reports and commission per staff without any late-night calculation.

### How we know it works

- A bill entry takes 3 taps and under 10 seconds.
- Entry works with no network and syncs later without anyone noticing.
- After 2 weeks the pilot owner has stopped writing in the register.
- The owner trusts the commission figure enough to pay staff from it.

## 2. Scope

### In the MVP

- Bill entry tagged to staff, with cash or UPI
- Two entry modes as an owner setting: staff enter (default) or owner only
- Shared counter phone with a PIN per staff member
- Staff view of their own entries and earnings
- Owner view of today, live
- Day closing with a cash tally
- Weekly and monthly income, by staff and by service
- Commission report per staff for any date range
- Owner-only corrections, all logged
- Hindi and English, switchable per device
- Offline-first

### Not in the MVP

| Feature | When |
|---|---|
| Customer link, QR code, live queue | Phase 2 |
| WhatsApp "your turn is next" message | Phase 2 |
| Staff advances and salary payout | Phase 3 |
| Expenses and profit | Phase 3 |
| Packages, memberships, repeat-visit nudges | Phase 3 |
| GST invoices, printed receipts | Later, if asked for |
| Slot booking | Not planned for this segment |
| Online payment collection | Not planned. We record cash or UPI, we do not process it. |

The data model below leaves room for the Phase 2 and 3 items.

## 3. Roles and devices

| Role | Signs in with | Can do |
|---|---|---|
| Owner | Account login on their own phone | Everything |
| Staff | 4-digit PIN on an enrolled device | Add entries, see own entries and earnings |

- **Current state of the build:** there is no account login yet. The owner screens open with a 4-digit owner PIN chosen during setup, checked on the device. This is a stand-in until owner login and sync are built.
- A **device** is enrolled into a salon once, by the owner (scan a QR code or open a link from the owner's phone). After that it shows the counter screen.
- The shared counter phone and a staff member's own phone are the same thing to the system: an enrolled device where staff identify by PIN.
- In "owner only" mode, enrolled devices can view but not add.
- **An owner who also serves customers** turns on "I also serve customers" in setup, or adds themselves later in Settings, Staff. They get a staff row marked `is_owner` (at most one per salon), so their work is billed, queued and reported like anyone else's. Their name tile opens with the owner PIN, they earn no commission even on a service with its own rate, and they are left out of the commission share. An owner working alone needs no other staff.
- PINs are checked on the device so they work offline. This is light security, enough to stop staff entering under each other's names. It is not protection against a determined attacker.

## 4. Screens

### Staff and counter

1. **Who are you?** Large tiles with staff names and photos. Tap a name, enter the PIN.
2. **New entry.** A grid of service buttons with prices (8 to 12 services fit on one screen). Tap one or more services, tap Cash or UPI, and it saves. A running total shows at the bottom. Customer phone number is an optional field, collapsed by default.
3. **Saved.** A full-screen confirmation for 2 seconds with an Undo button, then back to screen 1 (shared device) or screen 2 (personal device).
4. **My day.** Count of customers, total billed, commission earned today, and the list of entries. Read-only.

### Owner

5. **Today.** Total income, cash and UPI split, a row per staff member (customers, amount, commission) and the live list of entries. Tapping an entry opens it for correction.
6. **Correct an entry.** Change staff, services, amount or payment mode, or cancel the entry, with a reason. The original is kept and marked as replaced.
7. **Close the day.** Shows expected cash. The owner types the cash actually counted, sees the difference and can add a note. Closing locks the day's entries.
8. **Reports.** This week and this month, with a bar per day, plus totals by staff and by service. Any custom date range.
9. **Commission.** Pick a date range and see, per staff member: customers served, amount billed, commission earned. Shareable as an image or text over WhatsApp.
10. **Settings.** Services and prices, staff and PINs, commission rates, entry mode, language, enrolled devices, day cutoff time.

### Setup (first run, target 10 minutes)

11. Owner signs in, enters the salon name and picks a language.
12. Picks services from a preset barbershop menu and adjusts prices.
13. Answers "How do you pay your staff?" by picking one of the commission types in section 5a. This becomes the salon default.
14. Adds staff with a name and PIN. Each one starts with the salon default and can be changed individually.
15. Enrols the counter phone.

## 5. Rules

- **Entries are never edited or deleted in place.** A correction cancels the old entry and creates a new one that points back to it. This gives a full audit trail and makes sync simple.
- **Staff can undo their own entry for 2 minutes.** After that only the owner can correct it.
- **Prices and commission rates are copied onto each entry when it is saved.** Changing a price or a rate later does not rewrite history.
- **Price override.** Staff may change the amount on an entry if the owner allows it in settings (for discounts and bargaining). Overridden entries are flagged on the owner's Today screen.
- **Business day, not calendar day.** A shop open past midnight still counts those entries in the same day. The cutoff time is a setting, default 4 am.
- **Closed days are locked.** The owner can reopen a day, and that is logged.
- **Money is stored as whole paise,** never as decimals.

## 5a. Commission types

The owner picks a type once during setup as the salon default. Each staff member can be given a different type or rate in Settings.

| Type | Meaning | Example |
|---|---|---|
| Percentage | A share of everything the staff member bills | 40% of each bill |
| Fixed per service | A set amount for each service done | Rs 30 per haircut |
| No commission | Fixed salary only. Entries are still tracked per staff. | Rs 12,000 a month |

Two additions apply on top of any type:

- **Monthly salary** can be recorded alongside any type, which covers "salary plus commission". In the MVP it is stored and shown on the commission report. It feeds the payout calculation in Phase 3.
- **Per-service override.** A service can carry its own rate or amount that replaces the staff member's default, for example a lower percentage on a facial where the salon pays for the products.

How it is applied:

- Commission is calculated per service line when the bill is saved, using the override if the service has one and the staff member's default otherwise.
- The type and rate used are copied onto the line. A change to the settings applies from that moment forward and never alters past bills.
- When the price is overridden on a bill, percentage commission follows the amount actually charged. Fixed per service is unaffected.

Not supported in the MVP:

- **Target-based incentives** ("10% extra on billing above Rs 50,000 in a month"). These cannot be calculated per bill, only at the end of the period, so they need a separate calculation. **OPEN:** add only if the pilot salon uses one.
- **Chair rent,** where the stylist pays the owner a fixed rent and keeps the income.

## 6. Data model

Every table carries `salon_id`. All IDs are UUIDs generated on the device, so records can be created offline.

```
salon
  id, name, language, day_cutoff_time, entry_mode (staff | owner_only),
  allow_price_override,
  default_commission_type (percent | fixed_per_service | none),
  default_commission_value  -- bps for percent, paise for fixed
  created_at

owner_account
  id, salon_id, auth_user_id, name, phone

staff
  id, salon_id, name, photo_url, pin_hash,
  commission_type (percent | fixed_per_service | none)
  commission_value          -- bps (hundredths of a percent) for percent, paise for fixed
  salary_paise              -- monthly, 0 if none
  active, created_at

service
  id, salon_id, name, name_hi, price_paise, sort_order, active
  commission_type_override  -- nullable (percent | fixed_per_service | none)
  commission_value_override -- nullable

device
  id, salon_id, label, enrolled_at, revoked_at

bill
  id, salon_id, staff_id, device_id,
  business_date             -- derived from created_at and the day cutoff
  created_at                -- device clock
  synced_at                 -- server clock
  payment_mode (cash | upi)
  total_paise
  commission_paise
  price_overridden (bool)
  customer_phone            -- nullable
  status (active | cancelled)
  replaces_bill_id          -- nullable, set on a correction
  cancelled_by, cancel_reason, cancelled_at

bill_item
  id, bill_id, salon_id, service_id,
  service_name              -- copied at save time
  price_paise               -- copied at save time
  commission_type           -- copied at save time
  commission_value          -- copied at save time
  commission_paise          -- calculated at save time

day_close
  id, salon_id, business_date,
  expected_cash_paise, counted_cash_paise, upi_total_paise,
  note, closed_by, closed_at, reopened_at

audit_log
  id, salon_id, actor (owner | staff_id | device_id), action, target_id,
  detail_json, created_at
```

Room left for later phases:

- **Queue (Phase 2):** a `queue_entry` table (name, phone, joined_at, status, staff preference) and a public slug on `salon`.
- **Advances (Phase 3):** a `staff_ledger` table of advances and payouts per staff member.
- **Expenses (Phase 3):** an `expense` table by business date.
- **Target-based incentive:** target and bonus fields on `staff`, calculated per period. **OPEN.**

## 7. Offline and sync

- The app shell is cached by a service worker, so it opens with no network.
- Settings data (staff, services, salon) is cached locally and refreshed when online.
- A new bill is written to local storage first and to an outbox. The screen confirms immediately.
- The outbox pushes to the server whenever there is a connection. Because bills are append-only and have device-generated IDs, pushing the same bill twice is harmless and there are no merge conflicts to resolve.
- The owner's Today screen shows "last synced" per device, so a phone that has been offline for hours is visible.
- Known limit: if the counter phone is lost or wiped before it syncs, its unsynced entries are gone. The app should warn when entries have been waiting more than a few hours.

## 8. Tech stack recommendation

| Layer | Choice | Why |
|---|---|---|
| Frontend | React, TypeScript, Vite | Common, fast builds, easy to hire for later |
| PWA | vite-plugin-pwa (Workbox) | Installable, caches the app shell |
| Styling | Tailwind CSS | Quick to build large touch targets consistently |
| Local storage | IndexedDB via Dexie | Holds cached settings and the outbox |
| Backend | Supabase (Postgres, auth, row-level security) | Relational data suits accounting and reports. Row-level security enforces the per-salon boundary in the database. |
| Translations | i18next with JSON files | Adding a language is adding a file |
| Hosting | Cloudflare Pages or Vercel | Free tier is enough for the pilot |

Two points worth knowing before committing:

- **Owner login.** Phone number with OTP is the right method for selling widely, but sending SMS in India requires DLT registration of the sender and templates, which takes time and paperwork. For the pilot I recommend Google sign-in for the owner (they have a Google account on their Android phone) and adding phone OTP before the wider launch. Staff never need OTP because they use PINs.
- **Alternative backend.** Firebase with Firestore has offline sync built in, which would remove the need to write our own outbox. I still prefer Postgres because income and commission reports are plain SQL there, and the outbox is small given append-only bills.

Running cost for the pilot should be zero on free tiers.

## 9. Build order

1. Project setup, data model, sign-in, salon setup flow
2. Counter flow: staff tiles, PIN, new entry, saved, undo (online only at first)
3. Offline: service worker, local cache, outbox sync
4. Owner Today screen and corrections
5. Day closing
6. Reports and commission
7. Hindi translation, device enrolment, polish on a low-end Android phone
8. Pilot in the salon, running alongside the paper register for the first week

Steps 1 to 3 are the part worth putting in the owner's hands as early as possible, even before reports exist.

## 10. Open questions for the salon visit

1. **Commission:** which of the types in section 5a does the salon use, and is there any monthly target or bonus on top? The three types are built in, so this only decides whether target-based incentives are needed.
2. **Money handling:** who takes the cash or shows the UPI QR code, the stylist or the owner? This decides the default entry mode.
3. **Advances:** do staff take them, how often, and how are they recorded today? If this is the owner's biggest headache it should move up from Phase 3.
4. **Menu:** how many services are there really, and how often is the price different from the listed one?
5. **Two stylists on one customer:** does it ever happen (for example a cut by one and a shave by another)? If yes, staff needs to be set per service line and not per bill.
6. **Devices:** is there a phone that can stay at the counter, and what model is it?
7. **Closing:** what does the owner actually calculate at night, and what do they do with the number?
8. **Language:** which language does the staff read most comfortably?
