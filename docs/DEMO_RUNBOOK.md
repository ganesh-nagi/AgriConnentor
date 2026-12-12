# Local MVP Demo Runbook

This runbook uses synthetic accounts and data on the developer's local PostgreSQL
instance. It does not include passwords or real payment/GPS credentials.

## Start the application

From `C:\Users\sunny\Downloads\AgriConnentor`, use two PowerShell windows:

```powershell
.\scripts\start-backend.ps1
```

```powershell
.\scripts\start-frontend.ps1
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). The frontend uses Vite's `/api`
proxy to reach the backend on port 8080. Check
[http://127.0.0.1:8080/actuator/health](http://127.0.0.1:8080/actuator/health) or
[http://127.0.0.1:5173/api/health](http://127.0.0.1:5173/api/health); both should return
`UP`. The health endpoint hides component details and no other actuator endpoint is
exposed.

After backend source changes, stop the old backend with Ctrl+C in its PowerShell window
and run `./scripts/start-backend.ps1` from the repository root. This loads the local
Spring profile and ignored `backend/application-local.yml`; it does not require a
password in the command. Restarting clears in-memory browser sessions, so sign in again
through the frontend after the health endpoint returns `UP`. The latest agreement/order
response fields and timeline UI require that restart to appear in a process that was
already running before those changes.

The 40 demo accounts already exist in the local application database. Their identifiers
are `seller01`–`seller10`, `buyer01`–`buyer10`, `both01`–`both10`, and
`transporter01`–`transporter10`, each suffixed with `@demo.agriconnentor.local`. Use the
current local demo password only in the login form or a script's hidden prompt. Never
place it in a command argument, tracked file, screenshot or chat message.

Tabs inside one Chrome profile share the same server-session cookie. The application
revalidates the authenticated identity when a tab regains focus and clears user-scoped
cached data after account changes. For simultaneous independent role previews, use
separate browser profiles (or separate browsers) and sign in to each there; opening
another tab in the same profile does not create another login session.

To safely refresh synthetic fixtures and verify all account logins without rotating
passwords, keep both servers running and execute:

```powershell
.\scripts\seed-and-verify-demo-logins.ps1
```

The script checks that it is connected to `agriconnentor` as `agriconnentor`, prompts
for the existing password without echo, and verifies each account's roles in an
independent session. It does not delete accounts or reset the database. To explicitly
rotate demo passwords, use `scripts/rotate-demo-password.ps1` and enter the password
only into its hidden prompt; then start `scripts/start-demo.ps1` with the same password
at its hidden prompt. Do not run rotation unless the current password is unavailable
or needs to be changed.

## Suggested guided demo (16 steps)

1. On the landing page, switch between English, Telugu and Hindi. Confirm the selection
   stays active after navigating.
2. Use a seller-only account (`seller01@demo.agriconnentor.local`) to log in and open
   the dashboard.
3. Review the seller profile and dashboard metrics; inspect the synthetic business
   profile and crop preferences.
4. Open Produce and review the seller's published listings, crop images and available
   inventory. Listing images/data are demonstration content.
5. Open Prices and inspect the labelled synthetic reference price and its observation
   date. Do not present synthetic values as government prices.
6. Open Alerts and Notifications to review current in-app items and read state.
7. Log out, then log in as `buyer01@demo.agriconnentor.local`.
8. Open Marketplace, filter listings and inspect a listing detail. The UI/API should
   not reveal private addresses or coordinates to unrelated users.
9. Review a synthetic listing's available quantity, unit, sale-by date and source-labelled
   price context.
10. Submit an offer on a demo listing, then log out and sign in as its seller to review
    the incoming offer. Use separate buyer accounts to demonstrate competing offers.
11. Shortlist an offer and demonstrate reservation/allocation, including the buyer
    approval required for a partial allocation.
12. Open the agreement, review negotiated terms, and confirm the same current version
    independently as buyer and seller. Check that the resulting order is listed once.
13. As the seller, open Transport and review transporters by operating area, capacity
    and availability.
14. Propose a transporter and vehicle for the order. Sign in as the transporter to
    accept the assignment and review its shipment.
15. Complete assignment, pickup and delivery OTP checkpoints using the application's
    local workflow. Demonstrate tracking only as `SIMULATED` unless the browser is on a
    secure origin and the transporter explicitly grants real location permission.
16. As the buyer, review delivery status, notifications and separate produce/freight
    obligations. Use the clearly-labelled simulated payment flow; no payment is sent.

The flows in steps 7–16 depend on the seeded fixture records and the relevant user role.
If a particular fixture has already advanced or closed, use another published synthetic
listing and a separate demo account. Do not alter the database manually to make a demo
flow appear successful.

## Andhra Pradesh/Telangana price data

Market Prices defaults to Andhra Pradesh and Telangana and supports state, district,
market, commodity and observation-date filters. Synthetic rows are labelled as
demonstration values; never present them as official data.

When an official regional CSV is provided, sign in with the locally provisioned
administrator and upload it from the protected market-data import section. Required
columns are:

```text
state,district,market,commodity,variety,grade,minPrice,maxPrice,modalPrice,unit,observationDate
```

CSV headers are case-insensitive; spaces and underscores are ignored. Use ISO dates
(`YYYY-MM-DD`) and a supported unit such as `QUINTAL` or `KG`. Andhra Pradesh/Telangana
aliases are normalized; other states are counted as skipped rows. The import response
reports imported, skipped, duplicate and invalid rows. Identical repeats are skipped;
corrected values are retained as revisions. The CSV is not currently bundled or
automatically fetched from a government API.

Transport search currently matches the seller's pickup state/district, available
transporter/vehicle, declared capacity and existing vehicle schedule. It does not infer
destination-area coverage or exact route distance; destination state/district is not
stored separately on an order. New regional synthetic service-area fixtures are
insert-only and should be applied by the safe demo-seeding script when the developer is
ready to refresh local demo fixtures. No live GPS route is implied.

## Local administrator

Public registration cannot create an administrator. To inspect protected admin import,
audit and system oversight screens, run `scripts/start-backend-with-local-admin.ps1`
and provide the administrator's details only in its local prompts. Stop the current
backend first. No administrator password is documented here.

## Stop and verification

Stop each foreground development server with Ctrl+C. Backend database tests use the
separate `agriconnentor_test` identity and are run with
`scripts/verify-test-database.ps1`; do not point automated destructive test cleanup at
the application database. See [FUNCTIONAL_ACCEPTANCE_MATRIX.md](FUNCTIONAL_ACCEPTANCE_MATRIX.md)
and [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the latest evidence and
remaining partial acceptance work.
