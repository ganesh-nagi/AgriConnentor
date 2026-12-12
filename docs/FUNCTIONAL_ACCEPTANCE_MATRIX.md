# Functional Acceptance Matrix

Updated: 2026-12-12. This matrix records verified behavior from the current MVP
workspace. `PASS` means there is direct test or live HTTP evidence. `PARTIAL` means
some implementation and verification exist, with the stated acceptance work remaining.

| # | Acceptance flow | Result | Evidence / remaining work |
|---:|---|---|---|
| 1 | Separate application and test database identities | PASS | Application `agriconnentor` / `agriconnentor`; test `agriconnentor_test` / `agriconnentor_test`. The test verification script checks identity before Maven. |
| 2 | Flyway migrations and Hibernate schema validation | PASS | App history is V1–V8; PostgreSQL 18.1. V8 applied successfully after the Banana catalog fixture was added. `clean verify` validates the test schema. |
| 3 | Public direct and proxied health checks | PASS | Backend `/actuator/health`, Vite `/api/health`, and Vite `/api/health?utm_source=chatgpt.com` each return HTTP 200 and `UP`. Only the health actuator endpoint is exposed; its component details remain hidden. |
| 4 | Secure login, CSRF and session persistence | PASS | Backend auth HTTP/integration tests pass. Secure demo acceptance authenticated each of 40 existing accounts and read `/auth/me` in a distinct session. |
| 5 | Four seeded account types and role sets | PASS | Ten seller-only, ten buyer-only, ten buyer/seller dual-role, and ten transporter accounts passed (40/40, zero failures). No account passwords were rotated by the acceptance seeder. |
| 6 | Seeded profile and demonstration data | PASS | 20 detailed business profiles, 30 crop preferences, 5 transporter vehicles, 12 published synthetic listings and 73 recent synthetic price records were verified. Data is marked as synthetic. |
| 7 | Profile and role-aware dashboard views | PARTIAL | Authenticated `/auth/me` revalidation, cross-tab cache invalidation, server-backed seller/buyer/dual/transporter dashboard data, profile summary and role route gates are implemented. Transporter dashboard/profile/transport/payment views were inspected live at 390px; seller/buyer/dual independent browser previews and broader profile-field acceptance remain. |
| 8 | Market catalog, price history and farmer alerts | PARTIAL | State, district, market, commodity and observation-date filters; default Andhra Pradesh/Telangana scope; original/normalized prices, date/source/staleness labels and admin-only regional CSV import exist. No official CSV/feed was supplied or imported; DB-backed alert and official-feed acceptance remains. |
| 9 | Listing creation, management and crop imagery | PARTIAL | Listing forms, lifecycle and synthetic fixture listings exist. Image upload/storage and full DB-backed create/edit acceptance remain. |
| 10 | Marketplace filtering and private-field handling | PARTIAL | Authenticated listing/detail API and filters are implemented; private addresses/coordinates are concealed. Full authenticated browser authorization and pagination metadata acceptance remain. |
| 11 | Competing offers, reservation and allocation | PASS | PostgreSQL integration and live HTTP workflow cover multiple buyers, seller review, partial allocation, concurrency and inventory conservation. |
| 12 | Negotiation and order creation/lifecycle | PASS | Mutual confirmation, version checks, exactly-one order and participant-scoped lifecycle pass integration/HTTP acceptance. Agreement cards show the confirmation turn; order cards include crop illustration, parties, separate produce/freight totals and a timeline built from persisted order history. |
| 13 | Transporter discovery and freight assignment | PASS | Authenticated workflow and PostgreSQL tests cover vehicles, proposals, assignment, capacity and separate freight approval. Vehicle conflicts use the documented locked-row fallback because `btree_gist` is unavailable. |
| 14 | OTP checkpoints and delivery | PASS | Authenticated workflow reached `DELIVERED`; tests cover expiry, replay, wrong attempts, role authorization and state transitions. |
| 15 | Shipment location tracking | PARTIAL | Persisted demo tracking is explicitly labelled `SIMULATED`. Actual browser GPS permission and map tile rendering were not verified; no real location was claimed. |
| 16 | Notifications, administration and audit | PARTIAL | Persisted notifications, read/unread APIs and protected admin oversight are implemented. Admin provisioning/visual review and broader event/audit acceptance remain. |
| 17 | Financial summaries and payment demonstration | PASS | PostgreSQL finance integration test verifies obligation ownership, buyer-paid freight approval, acknowledgement, simulated payment, idempotency and audit/notification. No real payment provider is connected. |
| 18 | English, Telugu and Hindi | PARTIAL | Locale resources have matching keys and the dashboard language selector was visually checked in English, Telugu and Hindi. Landing, dashboard, marketplace, profile, notifications and finance have translated coverage; trade/transport and remaining UI copy are not fully localized. |
| 19 | Full engineering gates | PASS | Latest backend `clean verify`: 28 tests, 0 failures/errors/skips. Frontend lint, typecheck, 16 Vitest tests in 7 files and production build all exit 0. Production bundle reports a non-blocking chunk-size warning. |
| 20 | 40 concurrent-user/load and production qualification | PARTIAL | The acceptance script made 40 concurrent authenticated `/me` requests (40 unique sessions; p95 204 ms). This is not a sustained load/soak test; Playwright cross-browser and production deployment qualification remain. |
| 21 | Andhra Pradesh/Telangana market and transport relevance | PARTIAL | Market reads default to AP/Telangana and CSV imports normalize accepted aliases while skipping other states. Transport search enforces exact seller pickup state/district, vehicle availability and capacity; destination-area ranking and verifying newly added regional fixtures in the application DB remain. No distance or route-time estimate is fabricated. |

## Health-route correction

The original health rewrite matched only the exact `/api/health` path. A URL with a
query string therefore bypassed the rewrite and reached a protected API path, causing
`AUTHENTICATION_REQUIRED`. `rewriteApiHealthPath` now matches the endpoint before
either end-of-path or `?`, preserving query parameters. Spring Security permits only
the exact health endpoint; general `/actuator/**` access is not granted. Regression
tests cover the exact path, query-string path and unrelated API paths.

## Account identity and browser review

`ProfileController` and the role-owned APIs resolve the current authenticated principal;
the earlier Raghu identity mismatch was frontend state shared across tabs that also share
the browser's server-session cookie. The frontend now revalidates `/auth/me` on focus,
visibility and safe storage notifications, clears user-scoped React Query data on an
identity change, cancels old requests, rejects late responses from a previous session,
and guards seller, buyer, transporter and administrator routes by server roles. The
storage notification contains no credentials, session id or CSRF token.

Regression evidence: backend auth integration verifies seller/buyer profile isolation;
frontend tests cover a shared-session seller-to-buyer switch, late response rejection,
and a buyer being denied seller-list data. The prior secure acceptance run reported
40/40 distinct demo account sessions and role sets. Live browser review covered a
transporter's dashboard/profile/transport/payment views, a signed-in buyer marketplace,
and a signed-in seller produce list/dashboard. Buyer and seller pages rendered without
browser error-level logs. The seller dashboard displayed unavailable count metrics while
its produce list showed four published fixtures; both buyer and seller dashboards also
showed the raw `dashboard.paymentsDue` translation key. Dual-role and administrator
browser review remains outstanding.

## Regional price data and transporter matching

Market-price listing defaults to Andhra Pradesh and Telangana, and the UI supports
state, district, market, commodity and observation-date filters. The source name,
observation date, original unit/prices, normalized values and stale/synthetic label are
displayed. An administrator can upload a UTF-8 CSV (maximum 10 MB) with these required
columns (header capitalization, spaces and underscores are normalized):

```text
state,district,market,commodity,variety,grade,minPrice,maxPrice,modalPrice,unit,observationDate
```

Dates use ISO `YYYY-MM-DD`; `unit` must be a supported market unit such as `QUINTAL` or
`KG`. Only Andhra Pradesh/Telangana aliases are imported; other states count as
non-regional skipped rows, repeated identical rows count as duplicates, and corrections
are recorded as revisions. No official CSV was supplied or imported for this pass.

Transporter discovery currently requires an exact seller pickup state/district match,
an available transporter and vehicle, adequate capacity, and no conflicting assignment.
Destination state/district is not modeled separately on the order; destination-area
ranking cannot be asserted until that data exists. Demo seeder code adds service areas
without overwriting existing entries, but those new regions were not applied to the
application database in this pass. No GPS distance, route or travel-time claims are made.

## Demo account acceptance

`scripts/seed-and-verify-demo-logins.ps1` verified the application database identity,
seeded-data thresholds, and all 40 logins using a password entered at a hidden local
prompt. Each login used its own cookie jar and CSRF bootstrap, then verified expected
roles through `/api/v1/auth/me`. The run reported 40/40 passed, zero failures, and 40
distinct session cookies. Its parallel `/me` checks reported min 115 ms, median 175 ms,
p95 204 ms and max 208 ms. Passwords are deliberately omitted from this matrix.
