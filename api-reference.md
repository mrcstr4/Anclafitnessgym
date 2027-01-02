# ANCLA Fitness Gym API Reference

This reference describes the API routes currently mounted by the Express server. It is based on the implementation in `server/src`; routes suggested by the master specification but not implemented are called out separately below.

## Conventions

- Base path: `/api/v1`
- Content type: JSON (`application/json`) unless an upload is specified.
- Authentication: server-side session cookie named `ancla.sid`; no bearer token or local-storage token.
- Session lifetime: eight hours. The cookie is HTTP-only, SameSite Strict, and Secure in production.
- Roles: `member` and `admin`. Admin endpoints require an active authenticated admin session; member endpoints require an active authenticated member session.
- Browser clients should use the frontend's same-origin `/api` proxy with credentials. Direct state-changing requests must include an `Origin` matching `CLIENT_ORIGIN`.
- Request JSON body limit: 20 KB. Upload endpoints use multipart form data and have their own limits.
- Money: most API monetary values are integer PHP centavos (`amountCents`, `priceCents`). Membership-plan admin input uniquely accepts a peso string (`pricePesos`).
- Business dates: date-only inputs use `YYYY-MM-DD`; reporting and accounting boundaries use Asia/Manila.
- Errors generally use `{ "error": { "code": "ERROR_CODE", "message": "Explanation" } }`. Unknown routes return `404 NOT_FOUND`; unhandled server errors return `500 INTERNAL_ERROR`.

## Health

| Method and path | Access | Purpose |
|---|---|---|
| `GET /api/v1/health` | Public | Returns `{ "status": "ok" }`. This confirms the API responds; it does not check SMTP delivery. |

## Authentication and onboarding

| Method and path | Access | Purpose |
|---|---|---|
| `POST /api/v1/auth/register` | Public | Create a pending member and send a verification email. Requires `fullName`, `email`, and `password`; password is 12+ characters and at most 72 UTF-8 bytes. Creates no session. |
| `POST /api/v1/auth/email-verification/resend` | Public | Request another verification email; body `{ "email": "..." }`. Response is generic when delivery succeeds. |
| `POST /api/v1/auth/email-verification/confirm` | Public | Confirm a one-time email token; body `{ "token": "64 hex characters" }`. A successful confirmation does not sign in the user. |
| `POST /api/v1/auth/invitations/accept` | Public, legacy compatibility | Accepts a previously issued invitation link; body `{ "token": "64 hex characters", "password": "..." }`. Creates the account and consumes the invitation; does not sign in the user. New admin invitations can no longer be created. |
| `POST /api/v1/auth/login` | Public | Body `{ "email": "...", "password": "..." }`. On success returns `{ "user": { "id", "fullName", "email", "role" } }` and sets the session cookie. |
| `POST /api/v1/auth/logout` | Public/session-aware | Destroys the current session and returns `204 No Content`. |
| `GET /api/v1/auth/me` | Authenticated | Returns the signed-in user's public profile in `{ "user": ... }`. |
| `PATCH /api/v1/auth/me` | Authenticated | Body `{ "fullName": "..." }`; updates only the current user's display name. |
| `PATCH /api/v1/auth/password` | Authenticated | Body `{ "currentPassword": "...", "newPassword": "..." }`; validates the current password and invalidates older sessions. |
| `GET /api/v1/auth/admin-check` | Admin | Returns `{ "ok": true }` when the current session has admin access. |
| `POST /api/v1/auth/google/login` | Public | Google Sign-In. Body `{ "idToken": "Google ID token from Google Identity Services" }`. The server verifies the token signature/issuer/audience against Google JWKS (jose), then links or creates the account: an existing email account is linked to the Google ID (409 `GOOGLE_ACCOUNT_MISMATCH` if it already has a different Google ID), a new account is created as a verified member. Returns `{ "user": ... }` and sets the session cookie. Errors: 503 `GOOGLE_NOT_CONFIGURED`, 401 `INVALID_GOOGLE_TOKEN`, 403 `ACCOUNT_DISABLED`, 403 `EMAIL_NOT_VERIFIED`. Requires `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` on the server and `VITE_GOOGLE_CLIENT_ID` on the client. |
| `POST /api/v1/auth/reset-password/request` | Public | Body `{ "email": "..." }`. Always responds generically when delivery succeeds; sends a reset link (`/reset-password#token`) with a one-time hashed 64-hex token valid for 1 hour. |
| `POST /api/v1/auth/reset-password/confirm` | Public | Body `{ "token": "64 hex characters", "newPassword": "..." }` (12+ characters). Consumes the token, updates the password, and invalidates older sessions. |
| `POST /api/v1/auth/email-change/request` | Authenticated | Body `{ "newEmail": "..." }`. Sends a confirmation link (`/confirm-email-change#token`) to the current address; the hashed token is valid for 24 hours. |
| `POST /api/v1/auth/email-change/confirm` | Authenticated | Body `{ "token": "64 hex characters" }`. Requires an authenticated session (the link must be opened while signed in); consumes the token and changes the email. |

Registration names are trimmed (1–100 characters); emails are normalized to lowercase. Public registration always assigns the member role. Verification, password-reset, and email-change tokens are placed in URL fragments. Verification tokens expire after 24 hours, password-reset tokens after 1 hour, and email-change tokens after 24 hours; all are one-time use and stored as SHA-256 hashes. Previously issued invitation tokens are also one-time use and retain their original 48-hour expiry. Public registration/resend/confirmation share a 10-request-per-15-minute IP limit. Login, password changes, and legacy invitation acceptance share a separate authentication limit. Google login allows 10 requests per 15 minutes per IP; password-reset and email-change routes allow 5 requests per 15 minutes each.

Detailed SMTP variables and end-to-end onboarding steps: [email-onboarding-api.md](email-onboarding-api.md).

## Membership plans and members

| Method and path | Access | Purpose / input |
|---|---|---|
| `GET /api/v1/membership-plans` | Public | Lists active plans with configured prices. |
| `GET /api/v1/admin/membership-plans` | Admin | Lists all plans, including drafts/inactive plans. |
| `POST /api/v1/admin/membership-plans` | Admin | Creates a plan. Fields: `name`, `type` (`daily`, `weekly`, `monthly`, `yearly`), `durationCount`, optional `description`, `pricePesos`, and `status` (`draft`, `active`, `inactive`). |
| `PATCH /api/v1/admin/membership-plans/:planId` | Admin | Partially updates supported plan fields. Active plans need a configured price. |
| `GET /api/v1/admin/members?search=<text>` | Admin | Searches active, verified member accounts by name/email. Search length: 2–100 characters; returns up to 10 results. |

Plan responses include `id`, `name`, `description`, `type`, `durationCount`, `priceCents`, `status`, `createdAt`, and `updatedAt`. Purchased subscriptions preserve a snapshot of the plan.

## Subscriptions, payment methods, and payments

### Member routes

| Method and path | Access | Purpose / input |
|---|---|---|
| `GET /api/v1/subscriptions/mine` | Member | Returns the member's subscription and payment history. |
| `POST /api/v1/subscriptions` | Member | Requests a membership. Multipart fields: `planId`, `paymentMethodId`, and optional `proofImage`. Proof image: JPEG/PNG/WebP, up to 5 MB; payment-method configuration determines whether proof is required. |
| `GET /api/v1/payment-methods` | Member | Lists active payment methods and their payment instructions. |

### Admin routes

| Method and path | Access | Purpose / input |
|---|---|---|
| `GET /api/v1/admin/payment-methods` | Admin | Lists all payment methods. |
| `POST /api/v1/admin/payment-methods` | Admin | Creates a method. Fields: `name`, optional `instructions`, `requiresProofImage`, and `isActive`. |
| `PATCH /api/v1/admin/payment-methods/:methodId` | Admin | Updates supported method fields. |
| `GET /api/v1/admin/payments?status=<status>` | Admin | Lists payments; default status is `pending_verification`. Allowed filters: `pending_verification`, `paid`, `rejected`, `failed`, `refunded`, `voided`. |
| `GET /api/v1/admin/payments/:paymentId/proof` | Admin | Streams the private proof image with its stored content type. |
| `PATCH /api/v1/admin/payments/:paymentId/decision` | Admin | Body `{ "decision": "approve" \| "reject", "note": "optional, max 500 chars" }`. Approval activates the subscription and posts the configured accounting entry. |
| `GET /api/v1/admin/subscriptions?status=<status>&page=1&limit=25` | Admin | Lists subscriptions with member, plan snapshot, latest payment, and pagination. Status: `active` (default), `scheduled`, `pending_verification`, `expired`, `suspended`, `cancelled`, or `all`; limit 1–100. |
| `POST /api/v1/admin/subscriptions/activate` | Admin | Records a verified membership sale. Body: `memberId`, `planId`, `paymentMethodId`, optional `transactionReference`. The server uses the plan price; this route is for a payment already received and verified. |

Payment request bodies do not accept client-supplied amounts or payment status. Payment proofs are private and only served through the admin-protected proof route. Duplicate transaction references are rejected where applicable.

## Walk-in / daily-pass sales

| Method and path | Access | Purpose / input |
|---|---|---|
| `GET /api/v1/admin/daily-passes?limit=50` | Admin | Lists recent sales; limit 1–100. |
| `POST /api/v1/admin/daily-passes` | Admin | Body fields: `memberId` or `walkInName` (exactly one), `guestCount` (1–50, defaults to 1), `amountCents` (positive integer), `paymentMethodId`, optional `transactionReference`. Records the sale and its accounting entry. |

The optional `memberId` must refer to an existing member. `walkInName` is required when no member is linked.

## QR attendance

| Method and path | Access | Purpose / input |
|---|---|---|
| `GET /api/v1/attendance/member-qr` | Member | Returns a short-lived personal QR token, expiry duration, and current membership status. |
| `GET /api/v1/attendance/mine` | Member | Returns up to the member's 50 most recent successful check-ins. |
| `POST /api/v1/attendance/check-in` | Member | Scans gym QR; JSON body `{ "token": "..." }`. Success returns `201` with attendance/member/membership details. Inactive membership returns `403 ACTIVE_MEMBERSHIP_REQUIRED` and records a denied attempt. |
| `GET /api/v1/admin/attendance/gym-qr` | Admin | Creates a short-lived gym QR token for display. |
| `POST /api/v1/admin/attendance/check-in` | Admin | Scans a personal member QR; JSON body `{ "token": "..." }`. Active members are checked in immediately; an inactive member returns a denied result and attempt ID. |
| `GET /api/v1/admin/attendance?limit=50` | Admin | Lists recent successful check-ins; limit 1–100. |
| `GET /api/v1/admin/attendance/attempts?limit=50` | Admin | Lists recorded denied membership attempts; limit 1–100. |

Tokens are purpose-bound and expire after 10 minutes (the master specification suggested an initial 30–60 seconds). A personal QR can be displayed without an active membership, but it does not grant entry. One successful check-in per member per Manila business day is enforced by a shared backend rule on both scan paths; same-day repeats return `checkedIn: false` and are logged as `duplicate_check_in` attempts in the admin monitoring view. Admin scans return a member/membership preview with `requiresConfirmation: true` and record entry only after an explicit `POST /api/v1/admin/attendance/check-in/confirm` call. QR tokens still expire after 10 minutes.

## Accounting: chart of accounts, finance, and journal entries

All endpoints below require an admin session and are under `/api/v1/admin/accounting`.

| Method and path | Purpose / input |
|---|---|
| `GET /accounts?dataset=operational` | Lists accounts. `dataset` can be `operational` or (outside production) `demo`. |
| `POST /accounts` | Creates an operational account. Fields: `code`, `name`, `type` (`asset`, `liability`, `equity`, `revenue`, `expense`), optional `description`. |
| `PATCH /accounts/:accountId` | Changes only `{ "isActive": true \| false }`; required/core accounts or accounts in unresolved workflows cannot be deactivated. |
| `GET /finance/overview` | Returns operational asset, cash, fixed-asset, liability, and equity account balances and totals. |
| `GET /finance/fixed-assets` | Lists fixed assets. |
| `GET /finance/journal-entries?limit=<n>` | Lists finance entries; limit validation is enforced by the service. |
| `POST /finance/capital-contributions` | Fields: `entryDate`, `description`, `amountCents`, `assetAccountId`; creates a draft contribution entry. |
| `POST /finance/fixed-assets` | Fields: `purchaseDate`, `name`, optional `description`, `costCents`, `assetAccountId`, `creditAccountId`; creates a draft purchase entry. |
| `POST /finance/liabilities` | Fields: `entryDate`, `transactionType` (`proceeds` or `repayment`), `description`, `amountCents`, `liabilityAccountId`, `assetAccountId`; creates a draft entry. |
| `POST /finance/opening-balances` | Fields: `entryDate`, `lines`; lines use `accountId`, optional `description`, `debitCents`, and `creditCents`. Lines must balance; initial opening balances are one-time. |
| `DELETE /finance/journal-entries/:entryId/draft` | Cancels a finance draft. Returns `204`. |
| `GET /journal-entries?dataset=operational&limit=<n>` | Lists journal entries; limit 1–100, default 50. |
| `POST /journal-entries` | Creates a manual draft: `entryDate`, `memo`, and 2–100 `lines` with `accountId`, optional `description`, `debitCents`, `creditCents`. Debits and credits must balance before posting. |
| `POST /journal-entries/:entryId/post` | Posts an eligible draft; no request fields. |
| `POST /journal-entries/:entryId/reverse` | Creates a reversal with body `{ "reason": "..." }`. Reversal is posted in an open period; the original is unchanged. |
| `GET /periods?limit=60` | Lists accounting periods. |
| `POST /periods/close` | Body `{ "month": "YYYY-MM" }`; permanently closes the period after unresolved drafts are cleared. |

Entry and expense dates use `YYYY-MM-DD` interpreted in Asia/Manila. Monetary inputs are positive integer centavos. Accounting uses MongoDB transactions; configure MongoDB as a replica set.

## Accounting: expenses and recurring schedules

All endpoints below require an admin session and are under `/api/v1/admin/accounting`.

| Method and path | Purpose / input |
|---|---|
| `GET /expenses/options` | Returns active expense categories and permitted credit accounts. |
| `POST /expenses/categories` | Body `{ "name": "...", "description": "optional" }`; creates an expense account/category. |
| `GET /expenses?from=YYYY-MM-DD&to=YYYY-MM-DD&limit=100` | Lists expenses for an optional date range; limit 1–200. |
| `POST /expenses` | Multipart text fields: `expenseDate`, `description`, `amountCents`, `expenseAccountId`, `creditAccountId`, optional `vendor`; optional `receipt` file. Creates an expense and journal draft. |
| `POST /expenses/:expenseId/post` | Posts the linked expense draft; no request fields. |
| `DELETE /expenses/:expenseId/draft` | Cancels an expense draft; returns `204`. |
| `POST /expenses/:expenseId/receipt` | Multipart field `receipt`; replaces/adds a PDF/JPEG/PNG/WebP receipt up to 5 MB. |
| `GET /expenses/:expenseId/receipt` | Streams the private receipt to an admin. |
| `GET /recurring-expenses` | Lists recurring schedules. |
| `POST /recurring-expenses` | Fields: `description`, optional `vendor`, `amountCents`, `expenseAccountId`, `creditAccountId`, `startMonth` (`YYYY-MM`), and `dayOfMonth` (1–28). |
| `PATCH /recurring-expenses/:scheduleId` | Body `{ "isActive": true \| false }` to activate/pause a schedule. |
| `POST /recurring-expenses/generate-drafts` | Body `{ "month": "YYYY-MM" }`; manually generates drafts for that month; it does not post them. |

Expense receipts are private. Uploads are signature-checked; invalid media returns `400`, and files larger than 5 MB return `413`.

## Financial reports

All routes require an admin session and are under `/api/v1/admin/accounting/reports`. Reports are read-only and use posted operational ledger entries.

| Method and path | Query |
|---|---|
| `GET /general-ledger` | Required `accountId`; optional `from`, `to` (`YYYY-MM-DD`). |
| `GET /trial-balance` | Optional `asOf` (`YYYY-MM-DD`); defaults to today in the reporting timezone. |
| `GET /income-statement` | Optional `from`, `to` (`YYYY-MM-DD`). |
| `GET /balance-sheet` | Optional `asOf` (`YYYY-MM-DD`); defaults to today in the reporting timezone. |
| `GET /cash-flow` | Optional `from`, `to` (`YYYY-MM-DD`). |

Ranges use Manila day boundaries and are limited to 36 calendar months. `dataset=demo` is not accepted. The JSON endpoints return `{ "report": ... }`; the current CSV/XLSX and print-to-PDF controls are generated by the client from report data, not separate server export routes.

## Admin analytics

All analytics routes require an admin session and are under `/api/v1/admin/analytics`.

| Method and path | Query | Returns |
|---|---|---|
| `GET /financial` | `dataset=operational\|demo`, optional `from`, `to` (`YYYY-MM-DD`). Dataset defaults to operational. | `{ "analytics": ... }` with ledger-based financial analytics, collections, and monthly summaries. |
| `GET /activity` | Optional `from`, `to`; dataset must be operational if provided. | `{ "activity": ... }` with operational membership/attendance activity. |

Date ranges default to the recent Manila reporting period and cannot exceed 36 calendar months. Demo data is disabled in production. The admin page currently provides date presets/custom ranges, optional equal-length previous-period comparison, charts, CSV download, and browser print layouts.

The master specification proposes separate `/overview`, `/revenue`, `/expenses`, `/memberships`, `/attendance`, `/payments`, and `/reports` endpoints; those paths are not currently mounted. Do not call them as if they exist.

## Current progress against the master specification

| Master-spec phase | Current state |
|---|---|
| Project setup and core architecture | Implemented: React/Vite, Express, Mongoose/MongoDB, JavaScript, secure server-side sessions, two roles, and replica-set transaction support. |
| Authentication | Core email/password, admin bootstrap, public email verification, profile name changes, and password changes are implemented. Google Sign-In (server-side ID-token verification via jose + Google JWKS), self-service password reset, and verified email changes are implemented (2026-12-21; 88 server tests passing). Admin invitation creation was removed; legacy acceptance remains temporarily for already-issued links. End-to-end Google Sign-In still needs real Google OAuth credentials. |
| Public website | Home and configurable membership plans are present. About, Facilities, Contact, Location/Maps, FAQ, and announcement management remain. Business content/media must be owner-confirmed. |
| Member management | Member plans, subscription requests/history, payment status, profile, attendance history, and QR flows exist. Member notifications, comprehensive admin member editing/deactivation, and payment receipts remain. |
| Manual payments | Member payment requests with protected proof upload, admin approval/rejection, configurable methods, admin-recorded membership sales, and named daily-pass sales are implemented. Automated gateways are intentionally out of initial scope. |
| QR attendance | Member-scanned gym QR and admin-scanned member QR work with backend eligibility checks, short-lived purpose-specific tokens, one-check-in-per-Manila-business-day duplicate prevention, and an admin scan-preview/confirm flow. |
| Accounting and analytics | Chart of accounts, journal drafts/posting/reversal, periods, expenses, recurring drafts, capital, assets/liabilities, opening balances, reports, analytics, CSV/XLSX report exports, and print layouts are substantially implemented. Fixed-asset depreciation is not implemented. Full separate analytics API coverage and export validation remain. |
| Testing and release | Unit/API tests exist, but controlled-inbox E2E, full role/security/responsive regression, export reconciliation with realistic data, deployment, and backup/recovery readiness remain. |

At the last recorded validation (2026-12-21), 88 server tests passed, including Google Sign-In route/config, password-reset, and email-change coverage; the client production build also succeeded. SMTP delivery and successful token acceptance have not been tested with a real controlled inbox.

## Recommended next milestone

**Milestone: MVP acceptance and attendance correctness.** This closes end-to-end gaps before adding more optional features:

1. Configure SMTP and test public registration/verification/resend using a controlled inbox. If a previously issued invitation is still within its expiry, verify that it can be accepted.
2. Verify member-specific plan visibility and walk-in account/name validation without recording fictitious business transactions.
3. DONE: One successful check-in per member per Manila business day is enforced on both scan paths, and admin scans require an explicit confirm action (`POST /api/v1/admin/attendance/check-in/confirm`). Covered by `attendance.duplicate.test.js` and `attendanceDay.test.js`.
4. Validate CSV/XLSX/print report totals against known ledger records and date boundaries.
5. After acceptance, continue the remaining roadmap: payment receipts/expiry notifications, public content and announcements, then production deployment and backup/recovery. (Google Sign-In, password reset, and verified email changes are implemented as of 2026-12-21; Google still needs real OAuth credentials for end-to-end use.)

Do not run live payment, legacy invitation, or financial-entry tests against the production database. Use controlled accounts, a test inbox, and a replica-set test database.
