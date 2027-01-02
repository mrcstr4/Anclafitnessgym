# ANCLA Fitness

Initial JavaScript monorepo for the ANCLA Fitness Gym platform.

Use [milestone.md](milestone.md) as the current progress tracker and starting point for the next development step.

## Project folders

- `client/` — React and Vite frontend.
- `server/` — Express and Mongoose backend API.

Both apps are managed from the repository root with npm workspaces.

## Requirements

- Node.js 20.19+ (or 22.12+)
- npm
- MongoDB

## Local setup

1. Create a project-root `.env` file with `NODE_ENV`, `PORT`, `CLIENT_ORIGIN`, `MONGODB_URI`, and a random `SESSION_SECRET` of at least 32 characters.
   To show ROI, also set `ROI_INVESTED_CAPITAL_PHP` to the gym's total invested capital in PHP, without commas (for example, `ROI_INVESTED_CAPITAL_PHP=500000.00`). This value is optional; leave it unset until you know the correct basis.
2. Set `MONGODB_URI` to a MongoDB instance you control. Membership and payment operations use multi-document transactions, so use Atlas or a local MongoDB replica set.
3. Install dependencies with `npm install`.
4. Start the API with `npm run dev:server`.
5. In another terminal, start the client with `npm run dev:client`.
6. Open the Vite URL printed in the client terminal.

The client proxies `/api` requests to the local API, so browser sessions remain cookie-based. The API requires the browser `Origin` to match `CLIENT_ORIGIN` for state-changing requests. The server development watcher only watches `server/src`, so dependency-file updates do not restart it.

If MongoDB Atlas SRV lookups fail specifically in Node.js while working in Windows, add `DNS_SERVERS=1.1.1.1,8.8.8.8` to `.env`, save the file, and restart the API. This changes DNS resolution for the API process only; omit it if the machine's configured resolver works.

To send public registration-verification emails, optionally configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `EMAIL_FROM` in `.env`. `SMTP_SECURE` may be set to `true` or `false`; it defaults to `true` on port 465. Keep SMTP credentials in `.env`, never in source control. The API starts without these settings, but registration and verification-resend requests return a clear configuration error until they are provided. See the [whole-system API reference](docs/api-reference.md) and [email verification/SMTP guide](docs/email-onboarding-api.md).

## How the system works

- The React app in `client/` renders role-aware pages and calls the versioned Express API under `/api/v1`.
- The Express app in `server/` applies session authentication and role checks, validates request data, then calls feature services and Mongoose models. MongoDB is the source of truth; the browser is not trusted to decide membership eligibility, payment status, or financial totals.
- Authentication uses a server-side session with an HTTP-only cookie. Public routes do not receive member records. The `/plans` page requests a member's own subscription status only when a member is signed in.
- New public member registrations require a one-time email verification link before login or account access. Verification links expire after 24 hours; existing accounts are not locked out by this requirement.
- Public onboarding APIs are `POST /api/v1/auth/register`, `POST /api/v1/auth/email-verification/resend`, and `POST /api/v1/auth/email-verification/confirm`.
- Members and admins can update their own display name and change their password at `/account/profile` or `/admin/profile`. `PATCH /api/v1/auth/me` accepts only `fullName`; `PATCH /api/v1/auth/password` requires the current password and signs out other sessions. Verified email changes are available: `POST /api/v1/auth/email-change/request` sends a confirmation link to the current address, and `POST /api/v1/auth/email-change/confirm` completes the change when opened while signed in.
- New members use public self-registration and email verification. Admin invitation creation has been removed; any previously issued invitation links remain valid only until their original 48-hour expiry.
- Current sign-in uses email and password. Google member sign-in is implemented with OAuth 2.0/OpenID Connect: the client sends the Google Identity Services ID token to `POST /api/v1/auth/google/login`, and the backend verifies it server-side (jose + Google JWKS), links or creates the member account, and starts the secure session cookie. Google sign-in never grants admin privileges. It requires `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the server `.env` and `VITE_GOOGLE_CLIENT_ID` in the client environment.
- Money is stored as integer centavos. Membership periods and report dates use Asia/Manila for business-facing calculations and display.

### Member workflow

1. A visitor creates a member account, verifies their email using the one-time link, signs in, and browses active plans at `/plans`.
2. A signed-in member sees their active, scheduled, expired, suspended, or cancelled membership periods that overlap this month and next month. Pending payment verification is shown separately as not active.
3. The member requests a plan at `/subscribe/:planId`, selects an enabled payment method, and submits proof when required.
4. An admin reviews the received payment at `/admin/payments`. Approval activates the subscription; rejection records the reviewer and optional note.
5. Members can check subscription history and rejected-payment status at `/account/memberships` or `/plans`, see in-app reminders during the final 7 Manila calendar days of an active membership, and print/save receipts for paid membership payments. Receipts are informational, not official tax receipts. Members can also update their display name at `/account/profile` and scan/view QR codes and check-in history at `/account/attendance`.

### Admin workflow

- Manage plans, payment methods, subscriptions, payments, and QR attendance from the `/admin` pages.
- At `/admin/subscriptions`, grant 1–365 bonus calendar days to a current or upcoming approved membership. A reason is required; the adjustment history records the administrator, date, and old/new expiry. Approved early renewals shift by the added days, and future renewals use the updated expiry.
- Search existing members when recording walk-in sales; new members use public self-registration.
- At `/admin/walk-in`, find an existing member by name or email to record a confirmed membership payment, or record a daily-pass sale. A daily-pass sale must be linked to a member account or have a manual walk-in name. One name is saved per sale; guest count can include multiple admissions.
- Cash and Gcash are configured as active payment methods in the current development database. The walk-in page can add or enable Cash in another environment; other active payment methods are recorded as electronic collections.
- The dedicated `/admin/analytics` page shows either clearly separated demo examples or operational results. In local development it defaults to demo; select “Actual accounting records” to see real records.
- Admins manage announcements, promotions, and closure notices at `/admin/announcements`. Published notices appear on `/announcements` and in the home-page banner only during their configured display window. Drafts and archived notices remain private.
- Announcement APIs: `GET /api/v1/announcements` is public and returns current published notices; `GET/POST /api/v1/admin/announcements` and `PATCH /api/v1/admin/announcements/:announcementId` require an admin session.

### Payment and accounting data flow

- A payment request is not revenue. Only an admin-confirmed, paid membership payment contributes to confirmed collections and posts membership revenue.
- A confirmed daily-pass sale records the received amount, payment method, admission count, optional member link or walk-in name, and a balanced daily-pass revenue journal entry in one transaction.
- Operational financial results come from posted journal entries. Cash collections are calculated separately from confirmed membership payments and daily-pass sales, so collections and recognized revenue are not treated as interchangeable.
- Membership revenue currently follows the owner's selected policy: recognize the full plan price when the payment is confirmed and the membership is activated. Do not silently change this to deferred recognition.
- Member check-ins come from successful attendance records; walk-in admission counts come from daily-pass sales. Rejected QR attempts are not successful attendance.
- Demo accounting records use `dataset: "demo"` and are never mixed with operational records or enabled in production.

## Membership plans

- Public plan list: `/plans` (also available from the public home page).
- Admin plan management: `/admin/memberships`.
- Admin API: `GET/POST /api/v1/admin/membership-plans` and `PATCH /api/v1/admin/membership-plans/:planId`.
- Public API: `GET /api/v1/membership-plans` returns only active plans with a configured price.

Plan prices are entered as PHP pesos in the admin form and stored as integer centavos. A plan can remain a draft without a price; it cannot be published without one.

## Membership requests and manual payment review

- Members start a request from a published plan at `/subscribe/:planId`.
- Admins configure payment methods at `/admin/payment-methods`; only enabled methods are shown to members, and each method can require a transaction screenshot.
- A request stores a server-created plan snapshot and remains pending until an admin reviews payment at `/admin/payments`.
- Approval marks the payment paid and activates the subscription. Active renewals extend from the current expiry using Manila calendar dates; new or expired memberships start at approval time. Rejection marks the request inactive and shows the rejection status and optional admin note to the member.
- Members can view request and payment status at `/account/memberships`.
- Members can open a printable informational receipt for each paid membership payment from their membership history. Expiry notices appear in-app on `/plans` and `/account/memberships`; scheduled email reminders are not configured.
- Signed-in members see their own active, scheduled, expired, suspended, or cancelled membership periods for the current and next Manila month on `/plans`. Pending verification requests are shown separately and are clearly marked as not active; account data is never requested for visitors or admins.
- Admins can view approved/current and historical subscription records at `/admin/subscriptions`, and switch `/admin/payments` between pending and rejected records. Rejected records show the submitting member, reviewer, review time, and admin note.
- Member subscription status refreshes on page focus, every 15 seconds while visible, and through a manual refresh button. Approved active and upcoming memberships display a prominent confirmation notice on the member history page.
- APIs: `GET/POST /api/v1/subscriptions`, `GET /api/v1/subscriptions/mine`, `GET /api/v1/payment-methods`, `GET/POST /api/v1/admin/payment-methods`, `PATCH /api/v1/admin/payment-methods/:methodId`, `GET /api/v1/admin/payments`, `GET /api/v1/admin/payments/:paymentId/proof`, and `PATCH /api/v1/admin/payments/:paymentId/decision`.
- Admin subscription list: `GET /api/v1/admin/subscriptions?status=active&page=1&limit=25`, with filters for scheduled, pending verification, expired, suspended, cancelled, and all. Grant bonus days with `POST /api/v1/admin/subscriptions/:subscriptionId/bonus-days` using `{ "days": 1, "reason": "..." }`.
- Members can upload a JPEG, PNG, or WebP transaction screenshot (up to 5 MB); files are stored with the payment record in MongoDB and served only through an admin-protected route. Admins must verify payments outside the application before approving.

## QR attendance

- Members use `/account/attendance` to display a personal QR for admin scanning or scan the gym’s current QR themselves.
- Members can view their 50 most recent check-ins on the same page; history refreshes after a successful scan, on page focus, and every 15 seconds.
- Admins use `/admin/attendance` to display the gym QR, scan member QRs, and review recent check-ins.
- QR tokens are signed using the session secret, expire after 10 minutes, and refresh every 10 minutes. Both scan paths verify an active membership at check-in time; members may check in multiple times per day.
- Members without an active subscription may still show their QR, but the admin sees that they are inactive and no attendance is recorded. Failed gym-QR scan attempts are logged separately for the admin.
- Attendance APIs are `GET /api/v1/attendance/member-qr`, `GET /api/v1/attendance/mine`, `POST /api/v1/attendance/check-in`, `GET /api/v1/admin/attendance/gym-qr`, `POST /api/v1/admin/attendance/check-in`, `GET /api/v1/admin/attendance`, and `GET /api/v1/admin/attendance/attempts`.

## Accounting, payments, and analytics

- Admins can view `/admin/analytics` for posted revenue and expenses, net income, margin, ledger accounts, confirmed collections by payment method, and operational member and visit activity.
- Analytics are calculated by the backend from posted journal-entry lines and chart-of-account types. Draft records are excluded; the UI does not calculate authoritative totals.
- Admins can manage capital, fixed assets, liabilities, and initial balances at `/admin/finance`. Owner contributions debit the receiving cash/bank account and credit Owner Capital. Fixed-asset purchases track name, date, and purchase cost as assets rather than operating expenses; depreciation is not calculated. Loan proceeds and repayments update the selected liability account.
- Admins can manage operational accounts at `/admin/chart-of-accounts`, including creating accounts and activating or deactivating custom accounts. Core accounts required by finance, expense, and revenue-posting workflows are protected. Accounts with unresolved drafts or active recurring schedules cannot be deactivated; inactive accounts remain in historical reports.
- Account codes affect cash-flow classification: cash/bank assets use a `10xx` code, fixed assets use `15xx`, and Accounts Payable uses `2010`. Other liability and equity movements are classified as financing.
- Financial forms create drafts first. Review and post each draft before it affects posted account balances. Opening balances are a one-time, balanced journal entry using confirmed amounts and an effective date; the page allows only asset, liability, and equity accounts. Loading the page idempotently creates its default chart-account definitions, but does not create financial transactions.
- The finance overview shows posted operational balances by account, not a complete balance sheet. Until confirmed opening balances are entered, these totals may not represent the gym's full financial position. Do not invent or estimate opening balances.
- Admins record one-time bills and expenses or set up monthly recurring schedules at `/admin/expenses`. The page includes categories for utilities, caretaker salary, maintenance, rent, supplies, internet/phone, cleaning, and other expenses; admins can also add custom expense categories. Receipts (PDF, JPEG, PNG, or WebP up to 5 MB) are optional and served only to admins.
- New one-time expenses and generated monthly schedule occurrences create balanced operational journal drafts. Recurring schedules create drafts only when an admin selects a month and generates them; they are never automatically posted. Review a draft and post it to include it in analytics. Expenses debit the selected expense category and credit the selected cash/bank or liability account. Posted expenses are immutable and can be corrected through a reversal.
- Admin accounting APIs are protected at `/api/v1/admin/accounting`: `GET/POST /accounts`, `PATCH /accounts/:accountId` (status only), `GET/POST /journal-entries`, `POST /journal-entries/:entryId/post`, `POST /journal-entries/:entryId/reverse`, `GET /expenses/options`, `POST /expenses/categories`, `GET/POST /expenses`, `POST /expenses/:expenseId/post`, `DELETE /expenses/:expenseId/draft`, `POST/GET /expenses/:expenseId/receipt`, `GET/POST /recurring-expenses`, `PATCH /recurring-expenses/:scheduleId`, `POST /recurring-expenses/generate-drafts`, `GET /periods`, and `POST /periods/close`. Draft journal entries can be posted only when their debit and credit totals balance and their Manila month is open.
- Admins can view the read-only operational general ledger, trial balance, income statement, balance sheet, and cash-flow statement at `/admin/reports`. The report API is admin-protected at `/api/v1/admin/accounting/reports`: `GET /general-ledger?accountId=…&from=YYYY-MM-DD&to=YYYY-MM-DD`, `GET /trial-balance?asOf=YYYY-MM-DD`, `GET /income-statement?from=YYYY-MM-DD&to=YYYY-MM-DD`, `GET /balance-sheet?asOf=YYYY-MM-DD`, and `GET /cash-flow?from=YYYY-MM-DD&to=YYYY-MM-DD`. Reports include posted operational entries only, exclude drafts and demo data, use Asia/Manila date boundaries, and support ranges up to 36 calendar months. Each report can be downloaded as a CSV using the selected date range and account filter; exporting does not modify ledger data.
- Trial balance and balance sheet are cumulative through their “as of” date. Income statement and cash flow use the selected date range. Balance sheet current earnings include unclosed posted revenue and expenses; cash-flow sections classify cash movements by account type and chart-of-account code and show whether the result reconciles to the change in cash accounts.
- Admin accounting safeguards are available at `/admin/accounting`. Reverse a posted operational entry by entering a reason; the system writes a posted entry with debit and credit lines swapped in the current open month. The original stays unchanged, and each original can have at most one reversal. Reversal entries cannot themselves be reversed.
- Close a completed month from `/admin/accounting`. Period closure is permanent: there is no reopen operation, future postings into that month are blocked, and drafts in the selected month must be resolved before closure. Make corrections in a currently open month. Period checks and journal writes use MongoDB transactions.
- `GET /api/v1/admin/analytics/financial?dataset=demo&from=YYYY-MM-DD&to=YYYY-MM-DD` returns the monthly financial summary. `dataset=operational` uses actual records. Reports use Asia/Manila date boundaries and support ranges up to 36 months.
- The analytics page defaults to demo examples in local development and to actual accounting records in production. Switch between them using the Data source selector. Demo analytics are explicitly labeled and disabled in production.
- Operating margin is calculated as `(posted revenue - posted expenses) / posted revenue × 100` for the selected date range. ROI is `selected-period net income / ROI_INVESTED_CAPITAL_PHP × 100`; the optional environment value is interpreted as PHP and converted to centavos. The ROI card displays the configured capital and the selected-period net income used in the calculation. ROI is not used for demo analytics. Restart the API after changing `.env`.
- Cash collections are summed from confirmed payment and daily-pass sale records, separately from the journal ledger. A journal reversal changes posted revenue/expenses but does not alter those source records, so the collections KPI may differ from posted revenue until the underlying sale/payment is corrected or refunded.
- Paid membership requests post the full confirmed plan price to membership revenue in the month they are approved. Admins can find a member and record a confirmed cash or e-payment sale at `/admin/walk-in`; the active plan price is read from the database, and early renewals extend the existing expiry. Do not use this flow until payment has been received and verified by the admin.
- Admins can record daily-pass and walk-in sales at `/admin/walk-in`, including amount received, payment method, number of admissions, and either a linked member account (search by name or email) or a manual walk-in name. A manual name is required when no account is linked. One name is stored per sale; guest count can still include multiple admissions. Each sale posts daily-pass revenue and is included in payment collection and gym admission analytics.
- The walk-in page lists active payment methods and can add or enable its `Cash` option directly. Cash can also be managed at `/admin/payment-methods`; other active methods are treated as electronic collections.
- Operational analytics include successful member check-ins and daily-pass admissions. Walk-ins without member accounts count toward admissions but not unique account members. Financial reporting and operational activity have separate data loads, so either can still render if the other report fails.
- Existing paid membership payments can be added to the operational ledger with `npm --workspace server run backfill:paid-memberships -- --confirm-existing-payments`. This idempotent command is restricted to `NODE_ENV=development` or `test`; confirm `.env` points to the intended development database before running it.

To insert illustrative accounting examples into the configured development database, run:

```sh
npm --workspace server run seed:demo-accounting -- --confirm-demo-data
```

The seed command refuses to run unless `NODE_ENV` is `development` or `test` and the confirmation flag is supplied. It is idempotent and adds six `dataset: "demo"` chart accounts plus 22 balanced, posted sample journal entries across six Manila months. These are fictional examples, not ANCLA's actual financials, and they remain separate from operational records. Confirm that `.env` points to your intended development database before running it.

The current membership revenue policy recognizes the full plan price when the payment is confirmed and the membership is activated. Opening balances and ROI basis are not configured; the page labels unavailable metrics instead of inventing values.

## Environment Configuration

Create a `.env` file in the project root (loaded by both client and server tooling) or set them in your deployment environment:

### Required Variables
```ini
NODE_ENV=development
PORT=4000
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/ancla?retryWrites=true&w=majority
SESSION_SECRET=a_very_long_cryptographically_secure_random_string_32_chars_min
```

### Optional Email / SMTP (Required for email verification, password reset, and email change links)
```ini
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-password
SMTP_SECURE=false
EMAIL_FROM="ANCLA Fitness <noreply@anclafitness.com>"
```

### Optional Google Sign-In (OAuth 2.0 / OpenID Connect)
```ini
# Server (.env)
GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=your-google-client-secret

# Client (client/.env or prefixed with VITE_ in root .env)
VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
```

### Optional Accounting / Finance
```ini
ROI_INVESTED_CAPITAL_PHP=500000.00
DNS_SERVERS=1.1.1.1,8.8.8.8
```

### Initial Admin Bootstrap (One-time use)
```ini
INITIAL_ADMIN_NAME=Ancla Admin
INITIAL_ADMIN_EMAIL=admin@example.com
INITIAL_ADMIN_PASSWORD=your_strong_password_min_12_chars
```

## First administrator

Public registration always creates a member account. Put `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, and a strong `INITIAL_ADMIN_PASSWORD` in `.env`, then run:

```sh
npm --workspace server run create-admin
```

The command refuses to run once an admin account exists. Remove the bootstrap credentials from the environment after use.

## Current milestone

Implemented: React/Vite app shell, Express API, MongoDB connection, secure server-side sessions, member registration, login/logout, role-protected routes, controlled first-admin bootstrap, public membership plans and member-specific month status, admin plan and payment-method management, member subscription requests with protected proof-image upload and status refresh, admin manual-payment verification and walk-in membership sales, admin subscription history, two-way QR gym attendance, chart-of-account management with safe account deactivation, journal-entry foundations, balanced-entry posting, immutable monthly accounting periods, posted-entry reversals, categorized one-time and recurring expense drafts with private receipt uploads, owner capital and liability workflows, fixed-asset purchase-cost tracking without depreciation, one-time opening-balance drafts, a development-only demo ledger seed, confirmed membership and daily-pass revenue posting, named walk-in sales, ledger-backed financial and operational analytics (Manila-based period presets, equal-length prior-period comparisons, monthly membership trends, confirmed membership purchases by plan, subscription end-date analysis, and expense-account breakdowns), read-only ledger-based general ledger, trial balance, income statement, balance sheet, and cash-flow reports with CSV and Excel (.xlsx) exports plus print-to-PDF layouts, analytics CSV exports compatible with Excel plus browser print layouts for saving as PDF, and a public FAQ page covering registration, membership requests, payments, renewal, expiration, and gym check-in.

Self-service profile settings update the signed-in user's display name and allow a password change after current-password verification. Public signups remain open, but newly registered accounts cannot log in until email verification succeeds. Admin invitation creation has been removed; previously issued links can still be accepted until expiry.

Auth 2.0 is implemented (2026-12-21): Google member sign-in with server-side ID-token verification, self-service password reset (one-time tokens valid for 1 hour, links at `/forgot-password` and `/reset-password#token`), and verified email changes (one-time tokens valid for 24 hours; the confirmation link must be opened while signed in). The server suite passes 88 tests and the client production build passes.

## Next development milestones

Follow this order so that new financial workflows build on reliable accounting records:

1. **Finish current feature checks:** verify member-specific plan status with a member session, test walk-in account lookup/name validation without creating fictitious operational sales, and test public registration/verification with a controlled inbox after SMTP setup.
2. **Complete analytics and exports:** validate CSV, Excel workbook, and print-to-PDF outputs with realistic ledger data and larger reports.
3. **Member/admin features:** add payment receipts and expiration notifications. (Verified email changes, password reset, and Google member sign-in are implemented as of 2026-12-21.)
4. **Public site completion:** FAQ, announcement management, and responsive route checks are implemented. Collect owner-approved About/location content.
5. **Production readiness:** complete security, permission, accounting, responsive, backup/recovery, and deployment checks.

Do not invent gym hours, contact details, mission statements, facilities, opening balances, or invested capital. Ask the owner for confirmed values where required. Payment gateways are not part of the initial manual-verification workflow.
