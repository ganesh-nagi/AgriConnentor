# IMPLEMENTATION_STATUS.md — AgriConnentor

Status: **P00-R1 complete; M01–M02 and M08–M14, M17 verified; M03–M07, M15–M16, M18 partial**
Last updated: 2026-12-12

This is the single source of truth for module progress. Update it after every module with
commands actually run and their exit statuses. Never mark a module complete without
evidence.

---

## 1. Environment verification (P00)

Verified with real commands in `C:\Users\sunny\Downloads\AgriConnentor`:

| Check | Command | Result |
|---|---|---|
| Working directory | `Get-Location` | `C:\Users\sunny\Downloads\AgriConnentor` |
| Git repository | `git status --short` | Initial local checkpoint created after this functional audit; no push performed. |
| Remote | `git remote -v` | `origin https://github.com/ganesh-nagi/AgriConnentor.git` (fetch/push) |
| Java runtime | `java -version` | `25.0.2` LTS (HotSpot 64-bit, build 25.0.2+10-LTS-69) |
| Java compiler | `javac -version` | `25.0.2` |
| JAVA_HOME | `$env:JAVA_HOME` | **`C:\Program Files\Java\jdk-25.0.2`** (configured permanently; javac 25.0.2 verified through it) |
| Node.js | `node -v` | `v24.14.0` |
| npm | `npm --version` | `11.9.0` |
| PostgreSQL client | `psql --version` | `psql (PostgreSQL) 18.1` |
| PostgreSQL service | `Get-Service *postgres*` | `postgresql-x64-18` **Running** |
| Maven | `mvn --version` | **Not installed** (`CommandNotFoundException`) → Maven Wrapper required |
| Git | `git --version` | `2.53.0.windows.1` |
| IntelliJ project JDK | `.idea/misc.xml` | `openjdk-25`, language level `JDK_25` |
| OS | Environment | Windows (`win32`) |

Database connections (`agriconnentor`, `agriconnentor_test`) were verified by the
developer manually before P00. Passwords are never requested in chat or stored in
tracked files.

### Discrepancies and risks

1. **Maven not installed globally.** Resolved in M01 with Maven Wrapper 3.3.4 and
   Maven 3.10.3; `mvnw.cmd verify` passed.
2. **Java 25 compatibility.** Spring Boot 4.2.0, Hibernate 7.4.15.Final, Flyway
   12.11.0, springdoc 3.2.1 and PostgreSQL JDBC 42.7.14 passed Java 25.0.2 runtime
   startup, schema validation and full database-backed `clean verify` (latest: 28 tests, exit 0).
3. **No commit checkpoint existed at audit start.** This audit creates the first local
   checkpoint after recording verified results and the UI issues deferred to the next
   correction phase. No push is authorized.
4. **`.idea/` is currently untracked** and is ignored by the new `.gitignore`.

`JAVA_HOME` is now permanently configured, and both database connections
(`agriconnentor`, `agriconnentor_test`) are verified by the developer.

## 2. Module status

Status values: `BLOCKED`, `NOT_STARTED`, `IN_PROGRESS`, `PARTIAL`, `COMPLETE`, `VERIFIED`.

| Module | Title | Status | Evidence |
|---|---|---|---|
| P00 | Contracts and architecture preparation | COMPLETE (docs) | This document set; no build exists yet |
| P00-R1 | Targeted architecture correction | COMPLETE (docs) | DECISIONS D-01…D-19 accepted; contracts reconciled |
| M01 | Project foundation, environment, DB connectivity, FE/BE integration | VERIFIED | Application and test database identities independently verified; application Flyway V1–V8 and Hibernate validation pass; Spring Boot starts; direct/proxied health is UP; latest backend `clean verify` is 28/28. |
| M02 | Authentication, roles and demo accounts | VERIFIED | Corrected session/CSRF flow passes database-backed tests. All 40 existing accounts logged in over HTTP; each `/auth/me` role set matched in a distinct session, 40/40, zero failures. |
| M03 | User profiles and four dashboards | PARTIAL | Server-authenticated identity revalidation, per-role route gates, cross-tab/session cache invalidation, server-backed role dashboards and profile summary are implemented. Transporter dashboard/profile/transport/payment views were inspected in Chrome at mobile width; full independent browser views for seller, buyer and dual-role accounts remain. |
| M04 | Government market data ingestion and commodity catalog | PARTIAL | Catalog, source-labelled prices, exact unit conversion, AP/Telangana filters, regional CSV validation/revisions and opt-in demo prices are implemented. No official CSV was supplied/imported and government API access is not provisioned; automated API sync and import/staleness reporting remain. |
| M06 | Produce listings and harvest management | PARTIAL | Persisted draft creation/edit, publish/pause/close transitions, seller ownership checks, fixed precision, quantity conservation, date/unit/location validation, seller listing management and create/edit forms. Image storage/upload and DB-backed acceptance tests remain. |
| M05 | Dynamic price comparisons, history and farmer alerts | PARTIAL | Exact commodity/variety/grade/unit/state/district matching within the three-day window; source/date surfaced; reference history rows; modal-price guidance; manual asking-price revisions; normalized 365-day price-history chart; seller alerts, optional suggestion application, review actions and in-app read states. Government-feed staleness/reporting and DB-backed alert tests remain. |
| M07 | Marketplace discovery and filtering | PARTIAL | Authenticated marketplace listing/detail endpoints and UI; published/partially-sold eligibility, sale-by and available-stock filters, own-listing exclusion, bounded page size/offset, allowlisted sort, commodity/state/district/grade/price/quantity filters and private address/coordinate concealment. PageResponse metadata and authenticated browser authorization coverage remain. |
| M08 | Competitive buyer offers and comparison | VERIFIED | Multiple buyers, potential revenue, self-trading prevention, seller-only offer review, buyer withdrawal and offer lifecycle; test DB and live HTTP workflow pass. |
| M09 | Inventory reservation, allocation, concurrency | VERIFIED | Partial allocation approval/rejection, row-locked inventory, 70 kg concurrent contention, conservation, scheduled expiry and idempotent release tests pass on PostgreSQL 18.1. |
| M10 | Telephone negotiation, mutual confirmation and atomic order persistence | VERIFIED | Authorized contacts after reservation, versioned revisions, stale-version rejection, independent confirmations and exactly one atomic order pass integration and live HTTP checks. |
| M11 | Commercial order lifecycle management | VERIFIED | Participant-scoped order list/detail/history, immutable produce price, separate nullable transport charge, mutual pre-pickup cancellation and inventory return pass integration and live HTTP checks. Order list/detail includes crop illustration, participant names, separate totals and a timeline from persisted status history. |
| M12 | Transporter and vehicle directory | VERIFIED | PostgreSQL integration tests and earlier authenticated HTTP workflow pass. |
| M13 | Transportation agreements, assignments and vehicle reservation | VERIFIED | Separate freight approval and serialized vehicle assignment checks pass in tests and earlier live workflow. |
| M14 | OTP verification and delivery lifecycle (verified transport acceptance, all checkpoints) | VERIFIED | OTP replay, expiry, role and lifecycle regression cases pass; earlier persisted delivery workflow reached DELIVERED. |
| M15 | Live GPS tracking and simulated tracking | PARTIAL | SIMULATED tracking is persisted and labelled; real browser GPS permission and map tile rendering are not verified. |
| M16 | Notifications, administration and audit | PARTIAL | Persisted event notifications, read/unread APIs and admin oversight APIs/UI exist; no local admin is provisioned and admin UI is unverified. |
| M17 | Financial intelligence and simulated payments (obligation ownership) | VERIFIED | Distinct produce/freight obligations, payer authorization, acknowledgement, simulated payment, idempotency, audit and notification verified by PostgreSQL integration test. |
| M18 | Integration, security, concurrency, performance, deployment, demo | PARTIAL | Latest backend/frontend gates pass; prior secure demo verification reported 40 distinct authenticated `/me` sessions. This pass inspected the active transporter account at mobile width and found no console errors. Separate browser contexts for all role dashboards, real GPS, official-feed integration, sustained load and production qualification remain. |

Implementation order: **M01, M02, M03, M04, M06, M05, M07, M08, M09, M10, M11, M12,
M13, M14, M15, M16, M17, M18.**

## 3. Dependency graph

```mermaid
flowchart TD
  P00 --> M01
  M01 --> M02
  M02 --> M03
  M01 --> M04
  M02 --> M06
  M04 --> M06
  M03 --> M06
  M04 --> M05
  M06 --> M05
  M06 --> M07
  M07 --> M08
  M08 --> M09
  M09 --> M10
  M10 --> M11
  M02 --> M12
  M03 --> M12
  M11 --> M13
  M12 --> M13
  M13 --> M14
  M14 --> M15
  M02 --> M16
  M11 --> M16
  M14 --> M16
  M11 --> M17
  M13 --> M17
  M05 --> M18
  M15 --> M18
  M16 --> M18
  M17 --> M18
```

Notes:
- The approved build order is M04 → M06 → M05: comparisons need both market data and
  listings. M05's history/alert work may start right after M04.
- Notification and audit foundations (module `notifications`/`audit` packages) are
  introduced before the modules that emit those events; M16 adds admin views and
  completes the feature set.
- M10 includes atomic order persistence at final confirmation; M11 manages the order
  lifecycle afterwards.
- M14 implements the first transport OTP verification (acceptance) and all checkpoints;
  M13 proposes assignments and reserves eligible vehicle capacity.
- M17 owns financial obligations for existing orders and assignments; M10/M13 must not
  depend on payment services.
- M18 depends on every module; the graph shows the main edges.

Critical path: P00 → M01 → M02 → M06 → M07 → M08 → M09 → M10 → M11 → M13 → M14 → M15
→ M18. M03 (dashboards) depends only on M02 and shows only data available at that
point; M04/M05, M12 and M16–M17 progress in their approved order.

## 4. Milestones

| Milestone | Modules | Demo capability |
|---|---|---|
| Foundation | M01–M03 | Login as 4 account types, dashboards, DB connected |
| Intelligence | M04, M06, M05 | Government prices, history, comparability, farmer alert |
| Marketplace | M06–M09 | Listings, discovery, competing offers, reservations |
| Trading | M10–M11 | Mutual confirmation, exactly one order, order lifecycle |
| Logistics | M12–M15 | Transporter directory, assignment, OTP checkpoints, GPS map |
| Platform | M16–M17 | Notifications, admin/audit, financial summary, simulated payments |
| Hardening | M18 | Security/concurrency/performance/load tests, demo script |

## 5. Module acceptance criteria

Each module is accepted only when all criteria pass and are evidenced.

### M01 — Project foundation
- Maven Wrapper created and working (`mvnw.cmd -v` prints Maven+Java versions).
- Spring Boot version verified compatible with Java 25 (actual build).
- Backend connects to `agriconnentor` and Flyway baseline migration applies.
- Test profile connects to `agriconnentor_test`; Hibernate `validate` passes.
- Frontend scaffold (Vite React TS, Tailwind, Router, TanStack Query) builds.
- Vite proxy `/api` reaches a backend health endpoint; session cookie same-origin.
- Actuator health exposed; OpenAPI docs reachable in dev.
- `application-local.yml.example` and `.env.example` templates exist; no secrets tracked.
- `JAVA_HOME` handling documented.
- AGENTS.md and docs unchanged except status updates.

### M01 initial implementation report (2026-12-11)

This records the initial M01 run. The M01-R1 continuation below supersedes the
database, runtime, and full-stack status after application DB credentials were added.

| Workstream | Status | Evidence and remaining work |
|---|---|---|
| M01-A Backend foundation | PASS | Spring Boot 4.2.0 on Java 25.0.2; official Initializr Maven Wrapper 3.3.4 downloads Maven 3.10.3. `mvnw.cmd verify` compiles/packages the app and passes the backend test (1 passed). `dependency:tree` resolved Hibernate 7.4.15.Final, Flyway 12.11.0, PostgreSQL JDBC 42.7.14, springdoc 3.2.1. |
| M01-B Database integration | PARTIAL | Separate application and test configs, safe templates, local secret ignore rule, Hibernate `validate`, and a no-business-table Flyway baseline are in place. `psql -w` could not authenticate to either database because no password or local config is available in this agent environment; migrations were not run. Database health and startup remain unverified. |
| M01-C Frontend foundation | PASS | React 19.3.1, TypeScript 7.0.2, Vite 8.4.2, Tailwind 4.3.5, React Router 7.18.7, TanStack Query 5.108.7. `npm ci`, lint, typecheck, tests (4 passed) and production build all exited 0. Vite served `/` with HTTP 200. The UI reads `/api/health` through the Vite proxy and has real connected/unavailable states. |
| M01-D Full-stack verification | PARTIAL | Backend `verify` and frontend checks pass. Backend startup was not attempted because local DB credentials are unavailable. The Vite health proxy request returned 502 while no backend was running. Database identity, Flyway migration execution, backend health/OpenAPI endpoints and live frontend-to-backend communication remain unverified. |

Commands and exit evidence:

| Command | Exit | Result |
|---|---:|---|
| `backend\\mvnw.cmd -v` | 0 | Maven 3.10.3; Java 25.0.2. |
| `backend\\mvnw.cmd -B -Dstyle.color=never verify` | 1 | Initial PowerShell invocation split the unquoted `-D` argument; corrected invocation below passed. |
| `backend\\mvnw.cmd -B "-Dstyle.color=never" verify` | 0 | Build success; 1 test passed, 0 failed/errors/skipped. |
| `backend\\mvnw.cmd -B "-Dstyle.color=never" dependency:tree "-Dincludes=org.hibernate.orm:hibernate-core,org.postgresql:postgresql,org.flywaydb:flyway-core,org.flywaydb:flyway-database-postgresql,org.springdoc:springdoc-openapi-starter-webmvc-ui"` | 0 | Dependency versions listed above. |
| `frontend\\npm ci` | 0 | Lockfile install; 0 reported vulnerabilities. |
| `frontend\\npm run lint` | 0 | Oxlint clean. |
| `frontend\\npm run typecheck` | 0 | TypeScript clean. |
| `frontend\\npm test` | 0 | Final run: 4 tests passed. An earlier run exited 1 because the offline-state assertion timed out during the configured retry; after adjusting the test timeout, reruns passed. |
| `frontend\\npm run build` | 0 | Production build succeeded. |
| `npm run dev` | 1 | Server started; stopped with Ctrl+C after HTTP checks. |
| `Invoke-WebRequest http://127.0.0.1:5173/` | 0 | HTTP 200; page title is AgriConnentor. |
| `Invoke-WebRequest http://127.0.0.1:5173/api/health` | 0 | HTTP 502 caught and reported by the check; Vite rewrites to `/actuator/health`, then logged `ECONNREFUSED 127.0.0.1:8080`. |
| `psql -X -qAt -w -h localhost -p 5432 -U agriconnentor -d agriconnentor -v ON_ERROR_STOP=1 -c "SELECT current_database() || '|' || current_user;"` | 2 | Password required; no secret was requested or displayed. |
| `psql -X -qAt -w -h localhost -p 5432 -U agriconnentor_test -d agriconnentor_test -v ON_ERROR_STOP=1 -c "SELECT current_database() || '|' || current_user;"` | 2 | Password required; no secret was requested or displayed. |
| `git check-ignore -v backend/application-local.yml` | 0 | Confirms the local configuration is ignored; it does not exist yet. The `.example` template is not ignored. |

Manual action required: copy `backend/application-local.yml.example` to
`backend/application-local.yml` and replace its password placeholder locally. Before
starting migrations, use both `psql` identity commands in `README.md` and confirm each
reports the expected database and user. Set `$env:TEST_DB_PASSWORD` in the test
PowerShell session for any test-profile database run. Never send passwords in chat.
After configuration, rerun the app/test DB connection checks, migrations, backend
health/OpenAPI, and live frontend proxy check. M02 is not ready until M01-B and M01-D
are verified.

### M01-R1 continuation (2026-12-11)

Current workstream status:

| Workstream | Status | Evidence and remaining work |
|---|---|---|
| M01-A Backend foundation | PASS | Maven Wrapper 3.3.4 ran Maven 3.10.3 under Java 25.0.2. `mvnw test-compile` exited 0; isolated backend unit test passed (1/1). Selected stack build/runtime checked: Spring Boot 4.2.0, Hibernate 7.4.15.Final, Flyway 12.11.0, PostgreSQL JDBC 42.7.14, springdoc 3.2.1. |
| M01-B Database integration | PARTIAL | Application DB identity matched `agriconnentor|agriconnentor`; PostgreSQL reported 18.1. Flyway validated and applied V1 once, and `flyway_schema_history` recorded success. Hibernate `validate` completed during startup; M01 currently has no mapped entities. The test DB password was not available in this process, so its identity and migration remain unverified. |
| M01-C Frontend foundation | PASS | Previous `npm ci`, lint, typecheck, 4 Vitest tests and production build passed. The live page returned HTTP 200 and showed “Backend connected” from the actual health response. Browser console showed no warning/error entries. |
| M01-D Full-stack verification | PARTIAL | Backend and Vite both ran on their configured ports; direct backend health, OpenAPI, Swagger UI, and the Vite `/api/health` proxy each returned HTTP 200. PostgreSQL integration test compiled but was not run; full `clean verify` awaits test DB identity/password verification. |

Runtime evidence:

| Command/check | Result |
|---|---|
| `psql` app identity preflight using the ignored local config | Exit 0; `agriconnentor|agriconnentor`. No password was printed or passed as an argument. |
| `scripts\\start-backend.ps1` | Started successfully on port 8080 with active profile `local`; stopped after checks with Ctrl+C (process exit 1). |
| Backend startup logs | PostgreSQL 18.1; Flyway validated 1 migration and successfully applied V1; Hibernate 7.4.15.Final initialized with `ddl-auto=validate`; Tomcat started on 8080. No credentials appeared in logs. |
| `GET http://127.0.0.1:8080/actuator/health` | HTTP 200; `{"groups":["liveness","readiness"],"status":"UP"}`. |
| `GET http://127.0.0.1:8080/v3/api-docs` and `/swagger-ui/index.html` | HTTP 200 for both in the local profile. |
| `psql` app migration-history query | Exit 0; `agriconnentor|agriconnentor|1|true`. |
| `scripts\\start-frontend.ps1` | Vite 8.4.2 started on port 5173; stopped after checks with Ctrl+C (process exit 1). |
| `GET http://127.0.0.1:5173/` | HTTP 200; AgriConnentor page title. |
| `GET http://127.0.0.1:5173/api/health` | HTTP 200; Vite rewrote to Actuator and returned status `UP`. No 502. |
| `PostgreSqlFoundationIntegrationTest` compile | `mvnw test-compile` exit 0. The database-backed test itself was not run. |
| `TestDatabaseConfigurationTest` | `mvnw -Dtest=TestDatabaseConfigurationTest test` exit 0; 1 passed, 0 failed/errors/skipped. |
| `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | Each exit 0; 4 frontend tests passed. |
| `git check-ignore -q backend/application-local.yml` | Exit 0; secret config is ignored and exists at the path loaded by the local profile. |
| PowerShell startup and database-verification scripts | Parser validation exit 0 for all three scripts. |
| `help:evaluate -Dexpression=spring-security.version` | Exit 0; Spring Boot 4.2.0 manages Spring Security 7.2.0. |

Test DB handoff: this Codex process does not have `TEST_DB_PASSWORD`; the variable is
not inherited from a separate IntelliJ terminal. Run
`..\\scripts\\verify-test-database.ps1` from `backend`, or
`.\\scripts\\verify-test-database.ps1` from the repo root. The script securely
prompts for the test password, verifies the live identity is exactly
`agriconnentor_test|agriconnentor_test` before Maven starts, then runs
`mvnw.cmd clean verify` in the same process environment. Its integration test applies
Flyway to the test DB, checks migration history and identity, and requires Hibernate
validation to complete. It does not clean or modify the application DB. Do not report
the full backend suite as passed until that script exits 0.

Framework rationale: Boot 4.2.0 was selected at M01 version resolution because the
architecture deferred exact versions until the Java 25 compatibility checkpoint;
Boot 4.2 supports Java 25 and managed a coherent Spring 7/Hibernate 7.4/Flyway 12/JDBC
stack that passed actual Java 25 build and PostgreSQL 18.1 runtime checks. This is a
verified compatible choice, not a claim that Boot 3.5 is incompatible. Boot's BOM
manages Spring Security 7.2.0. M02 should use the Boot-managed security starter and
keep the approved session authentication and CSRF requirements; no Security dependency
or authentication code was added in M01.

### M02 — Authentication, roles, authorization, demo accounts
- Register/login/logout/me endpoints; BCrypt hashing; session cookie.
- CSRF enforced for state-changing requests (verified by a test).
- Role matrix enforced (seller/buyer/both/transporter/admin).
- 40 demo users seeded idempotently (10/10/10/10) + admin; no hardcoded max.
- Dual-role self-trading blocked at the authorization layer (test).
- Security tests: anonymous denied, wrong role denied, ownership denied.
- No endpoint `permitAll` beyond approved public ones.

### M03 — Profiles and dashboards
- Profile CRUD validated; address/coordinates rules.
- Four dashboard endpoints and UI views (seller, buyer, both, transporter).
- Role-aware navigation; unauthorized dashboard returns 403.
- Admin dashboard shell only if admin account exists.

### M04 — Market data ingestion and catalog
- Commodity catalog; market price records with original and normalized values, revision history and all required fields.
- CSV import with per-row validation, identical-duplicate skipping, correction revisions, import report.
- Scheduled government API sync when configured (official CSV as fallback); pagination, retries, failure isolation.
- Synthetic demo data clearly labelled; can never supersede government records.
- Stale indicator with observation date, import date and source shown independently.
- No credentials required to start the app.

### M06 — Produce listings and harvest management
- Listing CRUD with images (configurable local storage, controlled access); inventory components tracked.
- Conservation constraint (INV-01) enforced by DB; negative inventory impossible (test).
- Derived listing status (PUBLISHED/PARTIALLY_SOLD/SOLD_OUT) recalculated after inventory changes; temporarily fully reserved ≠ sold out (test).
- Urgency indicator based on sale-by date / harvest age.
- Seller can publish/pause/close; only owner can edit; asking-price revisions recorded.

### M05 — Price comparison, history, alerts
- Strict normalized comparability (commodity/variety/grade/unit/market context); no silent substitution; stale/unavailable labelled (D-09).
- Market reference stored per listing with comparison context.
- Comparison returns reference price + suggested asking price; below-market is a warning only (D-01).
- History charts (Recharts) per commodity/region.
- Alert when reference modal price changes; farmer applies the suggestion manually.
- Confirmed order prices never modified by price updates (test).

### M07 — Marketplace discovery
- Filters and pagination; PUBLISHED and PARTIALLY_SOLD listings appear when inventory allows.
- PAUSED listings excluded from offer/reservation entry points.
- Seller's own listings excluded for buying view.
- Authenticated browsing only (D-12); detail hides inventory internals.
- Query performance acceptable on seeded data (index check).

### M08 — Competitive offers
- Multiple buyers offer on one listing; one active offer per buyer per listing; no reservation on submit (test).
- Offer expiry default 72h (configurable); expiry job marks EXPIRED.
- Offer comparison metrics (price, quantity, revenue, distance, delivery).
- Deterministic recommendation endpoint provides a suggestion only.
- Buyer can withdraw before reservation.
- Farmer shortlist always creates a real reservation (delivered with M09 in the approved order; no non-reserving shortlist state exists).

### M09 — Inventory reservation and concurrency
- Shortlist reserves stock; available ≥ requested under lock; min purchase quantity enforced.
- Reservation expiry = min(24h max, offer expiry, sale-by) (D-02).
- Concurrent shortlist requests never oversell (parallel integration test).
- Release/expiry restores quantities exactly once (idempotent test) and recalculates availability.
- Partial allocation requires buyer approval (D-03).
- One ACTIVE reservation per offer (DB constraint).

### M10 — Negotiation and mutual confirmation (with atomic order persistence)
- Agreement revisions retained per version (full terms), not just confirmation numbers.
- Edit invalidates old confirmations (test).
- Confirmation requires: authorized party, identical current version (request field), active unexpired reservation (checked against DB clock), valid allocated quantity, appropriate listing/offer states, both independent confirmations.
- Agreement confirmation, inventory commitment and order creation are one atomic transaction with the documented lock order.
- Expired reservation can never produce an order, even if the expiry job has not run (test).
- Concurrent agreement confirmation and reservation expiry produce a consistent outcome (test).
- Both parties confirm same version → exactly one order (parallel-confirm concurrency test).
- Agreement reject/cancel/expiry releases reservation.
- No telephony integration needed; UI records negotiated terms.

### M11 — Order lifecycle management
- Order immutable in quantity/price; status transitions only per state machine.
- Order history recorded; pre-pickup cancel requires mutual consent or admin exception (D-05).
- Buyer/seller views; no arbitrary status endpoint.
- Exactly-one-order invariant verified at DB level.

### M12 — Transporter directory
- Transporter profile and vehicles CRUD; registration normalized/unique.
- Normalized operating areas (state/district), capacity, availability, handling capabilities.
- Sellers can search by area/capacity/availability.
- Transporter-only authorization enforced.

### M13 — Transportation agreement and assignment (vehicle reservation)
- Seller records terms (transporter, owned vehicle, cargo, addresses + coordinates, times, charge, payer).
- Vehicle ownership, normalized capacity compatibility and scheduling validated under lock.
- Overlapping active vehicle windows rejected, including delayed earlier deliveries (exclusion constraint if btree_gist verified; otherwise locked conflict check, D-15).
- Multiple assignment attempts per order with at most one active; rejected/cancelled history preserved; reassignment only before pickup.
- The transporter acceptance step requires the assignment OTP and is therefore completed and verified in M14; M13 delivers the proposal, vehicle reservation and terms.
- Buyer-paid freight requires explicit buyer approval before the obligation.
- No dependency on payment services.

### M14 — OTP verification and delivery lifecycle
- CSPRNG codes; HMAC storage with stored nonce; no plaintext anywhere (column, logs, audit, idempotency cache; tested).
- Expiry, attempt limits, single-use, stage binding, replay prevention, rate-limited issuance (tests).
- Wrong-code attempts persisted despite error responses (test).
- Issuer/verifier pairs per D-06: seller issues assignment and pickup OTPs, buyer issues delivery OTP, assigned transporter enters each.
- First checkpoint verifies transport acceptance; then pickup and delivery checkpoints drive shipment states.
- Unauthorized issuer/verifier denied (test); one stage cannot verify another (test).
- Delivery confirmation ends tracking.

### M15 — GPS tracking
- Persisted REAL/SIMULATED source; simulation only in explicitly enabled demo mode.
- Only the assigned transporter submits real pings; only shipment participants read locations.
- Leaflet map with tile attribution; stale warning; duplicate/out-of-order handling; permission-denied and connection-error handling.
- Tracking authorized only after verified pickup; stops after delivery/cancellation (D-14).
- Pickup and destination coordinates available on shipment contracts to participants.
- Non-participants cannot read locations (403/404 test); no private addresses/phones exposed to unrelated users.

### M16 — Notifications, admin, audit
- Notification and audit foundations available to earlier modules; this module completes them.
- Notifications for price alerts, offer/reservation, allocation approval, agreement, order, shipment events.
- Admin import reports, audit event viewer, health summary.
- Audit records for critical actions; admin-only access enforced.
- No sensitive data (password hashes, OTP codes) in audit details.

### M17 — Financial intelligence and simulated payments
- Owns financial obligation creation and reconciliation for existing orders and transport assignments.
- Produce and freight obligations separated; buyer-paid freight only after buyer approval.
- Simulated payment clearly labelled (`is_simulated = true`), no real credentials collected or processed.
- Farmer proceeds / buyer expenditure / transport cost views (Recharts optional).
- Provisional payment/cancellation policy (D-05) documented; no real provider integrated or refunds processed.
- Developer informed about future provider prerequisites; no integration without approval.

### M18 — Integration, hardening, demonstration
- Full Flyway migration from empty DB; schema validate passes.
- Full backend test suite green against `agriconnentor_test`.
- Frontend typecheck, lint, Vitest, Playwright E2E green.
- Security review checklist (CSRF, authz, OTP, uploads, headers, rate limit).
- Concurrency suite (shortlist, confirm-vs-expiry, vehicle, OTP) green.
- Isolation test: destructive cleanup refuses to run against the application database.
- 40 **simultaneous active users** verified (load/soak scenario), not merely 40 seeded accounts.
- HTTP load test on key read/write endpoints with documented tool and thresholds.
- Deployment/demo instructions; demo script covering all 4 roles and 40 accounts.
- No Docker introduced.

## 6. Blockers and open items

| Item | Impact | Owner |
|---|---|---|
| Maven not installed globally | Maven Wrapper 3.10.3 verified with Java 25.0.2 | Resolved in M01 |
| Spring Boot/Java 25 compatibility | Spring Boot 4.2.0 actual backend build passed on Java 25.0.2 | Resolved in M01 |
| No commit exists in repo | P00/P00-R1 files untracked | Developer approval |
| Government market feed and official CSV not supplied | Official-data freshness/import behavior cannot be accepted; synthetic prices remain labelled | Await an authorized official CSV or feed configuration |
| Seller/buyer/dual-role browser screenshots not independently captured in this shared Chrome session | Current interactive session is authenticated as the transporter; account credentials are not available to this process | Review each role in an independent browser profile using the developer's local password |
| Real GPS and map tile rendering | Requires HTTPS/secure origin, browser location permission and map provider setup | Deferred; simulated tracking remains clearly labelled |

`JAVA_HOME` remains configured. The latest `scripts/verify-test-database.ps1` run verified
`agriconnentor_test|agriconnentor_test` before Maven and completed 28 tests successfully.
The application database was verified in the prior secure demo acceptance; no application
database cleanup was run for this verification. All D-01…D-19 decisions remain accepted.

## 7. Change log

| Date | Change |
|---|---|
| 2026-12-11 | M01: Spring Boot/Maven Wrapper backend and React/Vite frontend foundation added; backend verify and frontend lint/typecheck/tests/build passed. M01 is PARTIAL because local DB credentials were unavailable: no migrations, DB health, backend startup or live FE/BE check claimed. No M02 work. |
| 2026-12-11 | P00: repository inspected, environment verified, contracts created. No application code. |
| 2026-12-11 | P00-R1: JAVA_HOME resolved; D-01…D-19 accepted; module order revised; inventory, agreement confirmation, transport retry, OTP, market data, GPS/privacy, auth and API contracts corrected. No application code. |
| 2026-12-11 | M01-R1: application DB preflight, Flyway V1, Hibernate validation, backend health/OpenAPI and live Vite proxy verified. Added test-profile integration check and secure prompt script; full test DB verification/clean verify remains pending test password input. No M02 work. |
| 2026-12-12 | Final role/session and regional-data correction pass: server-authoritative role routing, cross-tab revalidation/cache isolation, per-role dashboards, market CSV region filters and safer transporter-area editing; backend 28/28 and frontend 16/16 pass. Live transporter/profile/transport/payment mobile views inspected; no browser console errors. |

## 8. Batch 2 implementation record (2026-12-11)

This is the current status and supersedes the historical M01-R1 PARTIAL note above.
P00-R1 contracts and accepted decisions D-01 through D-19 remain unchanged. No M08 or
later work was started.

### Module outcomes

| Module | Status | Implemented and verified | Remaining acceptance work |
|---|---|---|---|
| M01 | PASS | The developer's secure `clean verify` result is present in Surefire reports: `PostgreSqlFoundationIntegrationTest` 1/1 and `TestDatabaseConfigurationTest` 1/1, 0 failures/errors/skips. The integration test asserts `current_database()` and `current_user` are both `agriconnentor_test`. The app database identity is `agriconnentor|agriconnentor`; Flyway V1 and V2 each report success. PostgreSQL 18.1, Hibernate `validate`, app startup, health and Vite proxy were verified. | None for the M01 acceptance gates. The new Batch 2 integration suite still needs the secure final test run below. |
| M02 | PARTIAL | Session auth now uses Spring Security session strategy, authenticated context persistence, CSRF lifecycle and explicit role/ownership checks; public registration remains limited to four types; opt-in local admin and 40-account demo seeding remain. 6 backend unit/config tests pass. | Corrected authentication integration suite (7 tests) compiles but is not rerun against PostgreSQL after the repair; all four-account full HTTP/browser flow remains pending that run. |
| M03 | PARTIAL | Own profile GET/PATCH, seller/buyer/dual/transporter dashboard endpoints and role-gated workspace switching. Dashboards use available database data and honest empty states. | Transporter-specific profile editing/operating-area management and broader profile field/dashboard tests remain. |
| M04 | PARTIAL | Commodity catalog; paginated bounded market-price reads; normalized unit conversion preserving original values; admin-only CSV import with quoted fields, row errors, duplicate skipping, correction revisions, source separation and synthetic price loading. 2 CSV parser tests and 1 unit conversion test pass. No government data is presented as synthetic. | Official API sync/scheduling, dedicated import/staleness/report endpoints and DB integration tests are not implemented. CSV upload has not been run against the test database. |
| M06 | PARTIAL | Persisted draft creation/edit, publish/pause/close transitions, seller ownership checks, fixed precision, quantity conservation, date/unit/location validation, seller listing management and create/edit forms. | Image storage/upload, status derivation after future inventory mutations and test-database verification remain. |
| M05 | PARTIAL | Exact commodity/variety/grade/unit/state/district matching within the three-day window; source/date surfaced; reference history rows; modal-price guidance; manual asking-price revisions; normalized 365-day price-history chart; seller alerts, optional suggestion application, review actions and in-app read states. | Official stale-reference/report behavior and DB-backed rising/falling alert and price-update tests remain. |
| M07 | PARTIAL | Authenticated marketplace listing/detail endpoints and UI; published/partially-sold eligibility, sale-by and available-stock filters, own-listing exclusion, bounded page size/offset, allowlisted sort, commodity/state/district/grade/price/quantity filters and private address/coordinate concealment. | Full PageResponse metadata, additional eligibility tests and authenticated browser journey with seeded users remain. |

### Database, tests and runtime evidence

- Application database preflight: `current_database() || '|' || current_user` returned
  `agriconnentor|agriconnentor` (exit 0). Flyway history returned `1|true` and `2|true`
  (exit 0). Startup logs identify PostgreSQL 18.1 and successful Hibernate initialization
  with `ddl-auto=validate`. No database was dropped or cleaned.
- Test database identity: the original foundation test asserted `agriconnentor_test|agriconnentor_test` before checking migration history. In the developer-provided pre-repair Batch 2 run, V2 was applied successfully and 9 tests ran (8 passed, 1 auth failure, 0 errors/skips). The corrected auth/feature suite has not been rerun against that database. No destructive test cleanup is performed.
- Backend compilation and focused command `.\mvnw.cmd -B "-Dstyle.color=never" "-Dtest=TestDatabaseConfigurationTest,AuthPolicyTest,MarketUnitsTest,MarketCsvTest" test` exited 0: 6 tests, 0 failures/errors/skips. Auth integration tests compiled but were not executed.
- `TEST_DB_PASSWORD` is absent from the current process. `scripts/verify-test-database.ps1` securely prompts for it, verifies the dedicated database/user identity before Maven, then runs `clean verify` in the same process. Batch 2 database-backed clean verify remains pending the developer running that script.
- Frontend rerun after the latest marketplace, edit form, chart and alert UI changes: `npm run lint`, `npm run typecheck`, `npm test -- --run` (2 files, 6 tests), and `npm run build` all exited 0.
- PowerShell scripts (`start-backend`, `start-frontend`, `start-demo`,
  `start-backend-with-local-admin`, `verify-test-database`) passed parser validation.
- Latest backend restart from current compiled sources on the `local` profile identified PostgreSQL 18.1, validated both Flyway migrations and confirmed schema version 2 is current; Hibernate 7.4.15.Final initialized with `ddl-auto=validate`. `http://127.0.0.1:8080/actuator/health` returned HTTP 200 and status `UP` (database included in aggregate health).
- Backend CSRF bootstrap returned HTTP 200; anonymous `/api/v1/auth/me` and `/api/v1/marketplace` returned HTTP 401; registration without CSRF returned HTTP 403. A request with a valid CSRF cookie/token and intentionally empty payload reached validation and returned HTTP 400.
- Frontend `http://127.0.0.1:5173`: `/` and proxied `/api/health` returned HTTP 200; `/api/v1/auth/csrf` returned HTTP 200 and anonymous proxied `/api/v1/marketplace` returned HTTP 401 (no 502). Browser previously showed the real “Backend connected” state, four public registration choices, protected marketplace redirect to login and no console warnings/errors.
- Full authenticated user journeys (registration → login → profile → publish → buyer
  discovery), CSRF after login/logout in a real browser, and database-backed CSV/alert
  workflows remain unverified. No demo users/listing were seeded into the application DB.

### Demo, official data and next gate

- Demo accounts/listing are seeded only with `scripts/start-demo.ps1`, which activates
  the explicit `local,demo` profiles, enables the seed property and prompts for a local
  password. The 40 accounts are 10 sellers, 10 buyers, 10 dual-role users and 10
  transporters; a hypothetical Eluru tomato listing and synthetic market record are
  labelled demonstration data. The script has not been run in this session.
- The official AGMARKNET/data.gov.in resource is resource ID
  `9ef84268-d588-465a-a308-a864a43d0070`. The portal's API details page currently says
  that an API for this resource does not exist and offers “Request API”. The developer
  must register at `https://data.gov.in/user/register`, request/enable API access at
  `https://www.data.gov.in/apis/9ef84268-d588-465a-a308-a864a43d0070`, and generate a
  data.gov.in API key. The intended secret names are `DATA_GOV_IN_API_KEY` and
  `DATA_GOV_IN_RESOURCE_ID`; keep them only in ignored
  `backend/application-local.yml`. This build does not yet consume those settings, so
  API sync remains blocked on implementation and portal access. Use authorized CSV or
  explicitly labelled demo records meanwhile.
- Selected runtime remains Spring Boot 4.2.0 / managed Spring Security 7.2.0,
  Hibernate 7.4.15.Final, Flyway 12.11.0, PostgreSQL JDBC 42.7.14 and springdoc 3.2.1.
  M01 selected Boot 4.2.0 after deferring version selection to the Java 25 checkpoint;
  it passed actual Java 25/PostgreSQL 18 runtime checks and provides a coherent
  Boot-managed Spring Security 7 session/CSRF stack. There is no demonstrated reason to
  downgrade to Boot 3.5.x.
- Run `..\scripts\verify-test-database.ps1` from `backend` or
  `.\scripts\verify-test-database.ps1` from the repository root for the final
  database-backed `clean verify`. It securely prompts for the test password, checks the
  live database/user identity before Maven starts, and runs in that same process. No
  password should be sent in chat.
- Historical note: this section predates the Batch 2-R1 and M08–M11 implementation below.

## 10. Accelerated recovery and M08–M11 verification (2026-12-12)

This update supersedes earlier statements that the repaired auth suite and M08–M11
database-backed verification were pending. No M12 work was started.

### Current status

| Workstream | Status | Verified result / remaining work |
|---|---|---|
| M01-A backend foundation | PASS | Java 25.0.2; Spring Boot 4.2.0; full Maven `clean verify` exit 0. |
| M01-B database integration | PASS | Local application configuration and separate test configuration are retained. The app DB identity was previously verified as `agriconnentor|agriconnentor`; the latest test script verified `agriconnentor_test|agriconnentor_test` before Maven. PostgreSQL 18.1. Flyway V1–V3 validated/current in the test profile; Hibernate validation initialized. |
| M01-C frontend foundation | PASS | `npm run typecheck`, `npm run lint`, `npm test -- --run` (7/7), and `npm run build` all exited 0. |
| M01-D full-stack integration | PASS (runtime) | Authenticated seller-to-buyer market workflow and backend/proxy health were verified over HTTP in the recovery session. Latest runtime preview checks await the developer's secure demo startup. |
| M02 authentication | PARTIAL | Database-backed auth integration (6), real servlet-container cookie/session integration (1), and auth policy tests (2) pass as part of the full suite. Four account-role configurations are covered. Secure demo accounts and authenticated visual review remain pending developer startup. |
| M03 profiles and dashboards | PARTIAL | Role-gated dashboard endpoints and UI exist. Authenticated visual review and transporter-specific profile management remain. |
| M04 market data | PARTIAL | Source-labelled prices and demo support exist; there is no provisioned official feed/API sync. Live comparison had no comparable rows because no market observation was present in the application database. |
| M05 price comparisons/history/alerts | PARTIAL | Implemented matching and history/alert features; remaining DB-backed alert and official feed freshness work is unchanged. |
| M06 produce listings | PARTIAL | Seller create/publish works over HTTP and persists. Image storage and broader DB-backed acceptance coverage remain. |
| M07 marketplace discovery | PARTIAL | Separate buyer discovered seller's published listing over HTTP. Remaining pagination/eligibility and authenticated browser coverage is unchanged. |
| M08 offers | VERIFIED | Integration tests and seller/buyer HTTP acceptance passed; self-trade and participant authorization checks are covered. |
| M09 reservations | VERIFIED | Partial allocation, concurrency control, expiry and exactly-once inventory restoration pass PostgreSQL tests. |
| M10 negotiation/confirmation | VERIFIED | Versioned revisions, stale-version rejection, independent confirmations, authorized contacts and atomic exactly-once order creation pass tests and HTTP acceptance. |
| M11 order lifecycle | VERIFIED | Participant order history/details, immutable produce price, separate transport charge, mutual cancellation and inventory conservation pass tests and HTTP acceptance. |
| M12–M18 | NOT_STARTED | No transportation or later modules were implemented. |

### Actual verification evidence

- ` .\scripts\verify-test-database.ps1 -MavenArguments @('clean','verify','-Dsurefire.useFile=true')` — exit **0**; preflight confirmed `agriconnentor_test|agriconnentor_test`; Maven reported **18 tests, 0 failures, 0 errors, 0 skipped**, `BUILD SUCCESS`. Test suites include auth HTTP integration (1), auth integration (6), policy (2), PostgreSQL foundation (1), test DB configuration (1), trading concurrency (1), and trading integration (3), plus market/unit tests.
- Test startup reports PostgreSQL **18.1**, Flyway validated three migrations and schema version 3 was current; Hibernate 7.4.15.Final initialized with the test datasource.
- Frontend `npm run typecheck` — exit **0**; `npm run lint` — exit **0**; `npm test -- --run` — exit **0**, **7 tests passed across 3 files**; `npm run build` — exit **0**.
- Live API acceptance (local app DB): seller registration/login, produce creation/publication, separate buyer registration/login, discovery/detail, price comparison, offer, partial reservation, buyer approval, agreement edits, stale version rejection (HTTP 409), independent confirmations, order detail/history, mutual cancellation. The workflow passed; price comparison returned **no comparable rows** because the app DB has no market-price observation. The workflow created synthetic recovery accounts/listing/order records and cancelled the test order through the supported API; no database was dropped or reset.
- App database identity was separately observed as `agriconnentor|agriconnentor`; the latest automated integration run was guarded to the dedicated test identity. No destructive test was directed at the application database.
- Authentication root cause: login previously attempted session-ID rotation before a session existed, mapping the servlet exception to 400. Login now creates a session after successful authentication, applies the configured session fixation strategy, saves the security context, and rotates existing valid sessions. The old CSRF test expected a cookie although production uses JSON bootstrap plus session repository; client and tests now use that single mechanism, with refreshed tokens after login/logout. Real Tomcat/HTTP cookie testing verifies session ID rotation and persistence.
- Dependency decision retained: Spring Boot 4.2.0 was chosen for the Java 25 generation at M01, and this machine verified its managed Spring Security 7.2.0 / Hibernate 7.4.15.Final integration with PostgreSQL 18.1. Flyway 12.11.0, PostgreSQL JDBC 42.7.14, and springdoc 3.2.1 remain the selected compatible dependencies. The working Java 25/PostgreSQL 18 stack provides no verified reason to downgrade to 3.5.x. Future authentication work must use the Spring Security 7-compatible configuration/API generation.

### Runtime preview and next gate

- Frontend URL: [http://127.0.0.1:5173](http://127.0.0.1:5173). Backend URL: [http://127.0.0.1:8080](http://127.0.0.1:8080); health endpoint: [http://127.0.0.1:8080/actuator/health](http://127.0.0.1:8080/actuator/health). Earlier live checks returned HTTP 200 / `UP` with database health, and the Vite proxy returned HTTP 200 without 502 while backend was running.
- Current read-only probe after the developer initiated the secure demo step: frontend `/` returned HTTP 200; backend actuator and the frontend `/api/health` proxy were unavailable at probe time. Authenticated preview remains gated on the developer completing `scripts/start-demo.ps1`; recheck both endpoints after they reply ready.
- The developer has been asked to start ` .\scripts\start-demo.ps1` locally and choose a demo password only in its secure prompt. The script seeds 40 labelled synthetic accounts under the explicit demo profile and keeps the password process-scoped. Authenticated screenshots and demo account readiness are **not claimed until the developer reports that the server is ready**. Never put that password in chat or tracked files.
- Official government market feed/API access remains unprovisioned; demo market observations are synthetic and labelled.
- M08–M11 are ready. Do not begin M12 until the requested preview/demo gate is completed and remaining M02/M03 requirements are reviewed.

## 9. Batch 2-R1 authentication repair (2026-12-11)

- The developer's pre-repair database-backed `clean verify` ran 9 tests: 8 passed,
  1 failed, 0 errors/skips. The failing registration request returned 201; login should
  have returned 200 but returned 400. Source inspection confirmed `AuthController.login`
  authenticated credentials and then unconditionally called `request.changeSessionId()`
  before ensuring any session existed. The reported "The request does not have a session"
  exception was caught by the generic `IllegalArgumentException` handler and mapped to
  400 `VALIDATION_FAILED`. This is a production defect; the original test correctly used
  a login request without a pre-existing session.
- Fixed login to authenticate first, create a session only after authentication succeeds,
  apply Spring Security's `ChangeSessionIdAuthenticationStrategy`, set the authenticated
  context, and save it through the same `HttpSessionSecurityContextRepository` configured
  on the security filter chain. Existing-session IDs are rotated; invalid credentials do
  not create a session. CSRF cookie clearing and re-bootstrap behavior on login/logout
  remain enabled. No JWT, security bypass, dependency change, or migration edit was made.
- Changed files: `backend/src/main/java/com/agriconnentor/security/AuthController.java`,
  `backend/src/main/java/com/agriconnentor/security/SecurityConfiguration.java`,
  `backend/src/main/java/com/agriconnentor/api/ApiExceptionHandler.java`,
  `backend/src/test/java/com/agriconnentor/AuthenticationIntegrationTest.java`, and
  this status document.
- 5 regression cases were added alongside the original no-session login test: existing
  session ID rotation, invalid credentials/no session, invalid CSRF, all four supported
  account types/role sets, and CSRF refresh/logout. Existing assertions retain current-user
  persistence, password-hash omission, role denial and logout invalidation. The unauthorized
  error code is now `AUTHENTICATION_REQUIRED` per the API contract.
- Verification after repair: Maven production and test compilation passed (`test-compile`,
  exit 0); focused backend unit/config tests passed (6/6, exit 0); frontend lint, typecheck,
  tests (6/6) and build passed (all exit 0, from the current implementation state). The
  corrected 7-case auth integration class was compiled but not run. The supplied earlier
  9-test failure remains the last database-backed execution; do not treat it as a pass.
- Safe live checks against the application DB: backend started on Java 25.0.2 with the
  `local` profile; Flyway validated V1/V2 and schema V2 was current; Hibernate validation
  initialized; `/actuator/health` and proxied Vite `/api/health` were UP; CSRF bootstrap
  returned 200; an invalid login returned 401 `AUTHENTICATION_REQUIRED` and issued no
  authenticated-session cookie. No account/listing was created in the application DB.
- **Module status:** M01 PASS. M02 PARTIAL pending the corrected test DB suite and full
  authenticated workflows. M03 PARTIAL (profile/dashboard coverage and transporter edits
  remain). M04 PARTIAL (no provisioned government API sync; synthetic data stays labelled).
  M06 PARTIAL (image storage/upload and DB-backed tests remain). M05 PARTIAL (DB-backed
  alert/price-change coverage and stale-reference reporting remain). M07 PARTIAL
  (PageResponse metadata, full authenticated browser discovery and authorization tests
  remain). No M08 work started; readiness for M08-M11 is NO.
- Government data: no live government feed is configured or consumed; market-price
  records remain source-labelled and synthetic demo data is explicitly marked. No official
  import is claimed.
- Demo seeder source check: it is restricted to the `demo` profile plus the explicit seed-enabled property, requires a process-provided `AGRI_DEMO_PASSWORD`, and loops over exactly 10 users for each of seller, buyer, dual-role and transporter. It was not run; no demo users/listing were added to the application DB in this pass.
- The test password was not available in this Codex process, and no retry was attempted.
  Developer action: run `.\scripts\verify-test-database.ps1` at the repository root. The script securely prompts,
  verifies the dedicated database and user before Maven, then runs the full `clean verify` in
  that same process. All 7 authentication integration tests must pass before M02 is verified
  and before M08 begins.

## 11. Batch 4 - M12-M15 transportation implementation (2026-12-12)

### Status

| Module | Status | Verified scope and remaining work |
|---|---|---|
| M12 transporter directory | PASS | Transporter profile and service areas, vehicle ownership and capacity, availability search, and seller discovery passed PostgreSQL integration tests and live authenticated HTTP. The transporter UI profile and vehicle persisted after reload. |
| M13 proposals and assignments | PASS | Live two-buyer offer flow declined one offer, shortlisted the other, confirmed the order, proposed an area/capacity-matched transporter, and obtained buyer approval for separate freight. PostgreSQL concurrency tests passed; rejected/cancelled assignment handling and serialized vehicle conflict checks are covered. |
| M14 OTP and shipment lifecycle | PASS | Live assignment, pickup and delivery OTPs completed; the persisted timeline reached DELIVERED. PostgreSQL tests cover expiry, incorrect attempts, replay, authorization and invalid transitions. |
| M15 GPS shipment tracking | PARTIAL | The explicitly enabled demo simulation was stored as SIMULATED and visible to both seller and buyer during an active shipment. Actual browser GPS permission and OSM tile rendering were not verified in this run. |

### Verification evidence

- Developer reported that secure demo password rotation and scripts/start-demo.ps1 completed. After correcting a reported stale/incomplete Maven output failure, both scripts clean before spring-boot:run. PowerShell parsing passed for the rotation and startup scripts; mvnw clean compile exited 0 and produced ShipmentController$OtpVerification.class.
- Application database preflight/read-only queries returned agriconnentor|agriconnentor|18.1. Flyway V1-V5 all have successful history in the application database. The dedicated test database was verified as agriconnentor_test|agriconnentor_test.
- scripts/verify-test-database.ps1 ran Maven Wrapper clean verify: exit 0; 25 tests, 0 failures, 0 errors, 0 skipped. The transportation integration class passed 6/6, including concurrent vehicle scheduling and tracking/OTP lifecycle checks. Hibernate schema validation initialized.
- Frontend npm run lint, npm run typecheck, npm test -- --run (8 tests) and npm run build all exited 0. The build has a non-blocking minified bundle size warning from map dependencies.
- Authenticated HTTP workflow exited 0 against the application database using generated synthetic credentials and OTPs held in process memory. It created two competing tomato offers, declined one and shortlisted one, negotiated and mutually confirmed the other, then completed transporter selection, separately recorded buyer freight approval, verified all three OTP stages, started tracking, and delivered the order. Order 3 and shipment 2 are DELIVERED; assignment 2 is COMPLETED; transport charge is 350.00, separate from produce value. Shipment history includes PENDING, ASSIGNED, PICKED_UP, IN_TRANSIT and DELIVERED.
- Both seller and buyer fetched the same active shipment movement; its database source is SIMULATED. A matching price comparison returned SYNTHETIC_DEMO; no government data is claimed. The app database retains 40 explicitly seeded @demo.agriconnentor.local accounts, separate from 12 synthetic acceptance/UI accounts added during verification. Seed login identifiers are seller01-seller10, buyer01-buyer10, both01-both10, and transporter01-transporter10 at @demo.agriconnentor.local; no passwords are stored here.
- Synthetic seller, buyer, dual-role and transporter dashboard endpoints returned HTTP 200. The browser UI authenticated a synthetic transporter, saved its profile and vehicle, and displayed the persisted vehicle after reload. Browser console error/warning collection was empty.
- Final live probes: frontend / HTTP 200; backend /actuator/health HTTP 200 with UP; Vite /api/health HTTP 200 with UP. No 502 remained after backend startup. The home page health indicator displayed Backend connected.
- btree_gist is unavailable in the application PostgreSQL instance. The documented D-15 fallback locks the vehicle row and checks active, overlapping and overdue assignments within the proposal transaction; concurrent integration tests verify serialized outcomes. No extension or applied migration was changed.
- The failed initial comparison assertion was in the verification script: it looked for source at the wrong response level. The API response nests it under reference.source; a read-only persisted-reference query and the successful full workflow confirmed the synthetic comparison.
- Synthetic acceptance records remain in the application database; no application records were deleted. The device's real location permission was not requested, and simulated coordinates are not actual GPS observations.
- Frontend URL: http://127.0.0.1:5173. Backend URL: http://127.0.0.1:8080. Health URL: http://127.0.0.1:8080/actuator/health.
- M16-M18 have not started. Readiness for M16-M18: NO until the real browser geolocation path and map tile availability are reviewed with explicit location permission.

## 12. Final MVP acceptance and handoff (2026-12-12)

This section is authoritative over earlier historical notes in sections 8–11. It records
the final verification pass after M16–M18 work and the developer's successful secure
demo-account acceptance. P00-R1 and accepted decisions D-01 through D-19 remain intact.

### Current module outcome

| Module | Result | Current evidence and remaining work |
|---|---|---|
| M01-A backend foundation | PASS | Java 25.0.2, Maven Wrapper and selected Spring/JDBC stack compile and run. |
| M01-B database integration | PASS | Application and test DB identities are independent and verified; Flyway V1–V8 and Hibernate validation pass. |
| M01-C frontend foundation | PASS | React/Vite lint, typecheck, tests and production build pass. |
| M01-D runtime integration | PASS | Backend startup, direct health, Vite proxy and query-string health return HTTP 200/UP. |
| M02 authentication and seeded roles | PASS | All 40 existing seeded accounts passed secure HTTP login/session/role acceptance, 40/40 and zero failures. |
| M03 profiles and dashboards | PARTIAL | Dashboard identity revalidates against `/auth/me` on focus/visibility and storage events; account changes cancel requests and clear per-user cache/CSRF state; role routes are gated. Seller, buyer, dual-role and transporter views use role-authorized API data. Agreements identify which party must confirm; orders show crop art, participant names, separate totals and persisted status history. Live Chrome showed the transporter dashboard, profile, transport workspace and simulated payments at 390px; independent browser views for the other three roles remain. |
| M04 market data and catalog | PARTIAL | AP/Telangana default scope, state/district/market/commodity/date filters, source/observation/staleness labels, and admin-only regional CSV upload are implemented. Official CSV/API data was not supplied or imported; the database remains unchanged by this pass. |
| M05 price comparison and alerts | PARTIAL | Matching, history and alert workflows exist; official freshness and additional DB-backed alert acceptance remain. |
| M06 listings | PARTIAL | Listing lifecycle/forms and demo images exist; image upload/storage and full DB-backed acceptance remain. |
| M07 marketplace | PARTIAL | Authenticated discovery/filter/detail exists; complete pagination and browser authorization acceptance remains. |
| M08–M14 trading and transport | PASS | Backend integration tests and the prior authenticated HTTP workflow cover offers through delivered shipments and OTP checkpoints. Transporter service-area editing now preloads saved areas and submits parsed state/district entries rather than a hardcoded default. |
| M15 tracking | PARTIAL | Simulated tracking is persisted and labelled; real browser GPS permission and map tiles were not verified. |
| M16 notifications, admin and audit | PARTIAL | Notification APIs/UI and protected admin oversight are implemented; admin provisioning and wider event/browser acceptance remain. |
| M17 finance | PASS | Database integration covers obligation ownership, freight approval, acknowledgement, simulated payment, idempotency, audit and notifications. |
| M18 integration and hardening | PARTIAL | Latest code/test gates pass; prior secure account acceptance reports 40/40 distinct authenticated sessions. Browser inspected the current transporter account on dashboard/profile/transport/payments in the 390px viewport; browser error log was empty. Four-role independent visual acceptance, sustained load/soak and production qualification remain. |

Readiness for M02 demo login: **PASS**. Readiness to declare the complete MVP finished or
to claim M18 production qualification: **NO**; the partial items above remain. The
developer asked to stop at M01 in an earlier M01-R1 task; that earlier stop condition is
superseded by the later final-MVP instructions. No M19 or post-MVP implementation was
started.

### Database, migrations and configuration

- Application database identity verified as `agriconnentor|agriconnentor`; PostgreSQL
  reports 18.1. Test identity verified as
  `agriconnentor_test|agriconnentor_test` before `clean verify`.
- The ignored local secret file is `backend/application-local.yml`, and
  `git check-ignore -v backend/application-local.yml` confirms it is excluded. The
  `local` Spring profile imports this file with `optional:file:./application-local.yml`
  from the backend working directory. The test datasource is separately pinned in
  `backend/src/test/resources/application-test.yml` and the test verification script
  refuses to continue unless the live DB/user identity is the dedicated test identity.
- Application Flyway history validated through V8. V8 adds the missing Banana catalog
  fixture idempotently; the successful seed verification then recorded 12 published
  fixture listings and 73 recent synthetic prices.
- V6 had been edited after it was applied. Following the developer's explicit
  authorization, Flyway repair changed the V6 checksum metadata only; it did not drop
  the application database or delete/clean application data. New schema changes were
  added as later migrations. This exception is recorded here; applied migrations should
  remain immutable going forward.
- No password, token, local config content or database connection secret is included in
  this report or the tracked runbook.

### Actual verification commands and results

| Command/check | Result |
|---|---|
| `scripts/verify-test-database.ps1` | Exit 0; dedicated test DB identity preflight passed (`agriconnentor_test|agriconnentor_test`); Maven Wrapper `clean verify` passed: 28 tests, 0 failures, 0 errors, 0 skipped. |
| `npm run lint` | Exit 0. |
| `npm run typecheck` | Exit 0. |
| `npm test -- --reporter=dot` | Exit 0; 16 tests in 7 files passed. |
| `npm run build` | Exit 0; Vite production build succeeded. A non-blocking warning notes a minified JS chunk above 500 kB (latest 675.45 kB). |
| `scripts/seed-and-verify-demo-logins.ps1` (developer-run, secure hidden password prompt) | Reported successful seed/identity checks and 40/40 authenticated demo sessions, 0 failures. No password rotation occurred. |
| 40 concurrent authenticated `/api/v1/auth/me` requests | 40 distinct session cookies; min 115 ms, median 175 ms, p95 204 ms, max 208 ms. This is a concurrency probe, not a sustained load test. |
| Direct backend `GET /actuator/health` | HTTP 200, `UP` (rechecked this pass). Health component details remain hidden by configuration. |
| Vite `GET /api/health` | HTTP 200, `UP` (rechecked this pass). |
| Vite `GET /api/health?utm_source=chatgpt.com` | HTTP 200, `UP` (rechecked this pass). |
| `git check-ignore -v backend/application-local.yml` | Exit 0; local config excluded. |
| `git remote -v` | `origin` points to `https://github.com/ganesh-nagi/AgriConnentor.git` for fetch and push. No push or commit was performed. |

The earlier HTTP 401 on `/api/health?utm_source=chatgpt.com` came from a proxy rewrite
that matched only the bare path. The rewrite now preserves query parameters while
mapping the health path to `/actuator/health`; Spring Security permits only that exact
health route. The general actuator surface remains unavailable. Login was separately
fixed to create a session after successful authentication, rotate the session ID, save
the security context and use the session-backed CSRF lifecycle. The final 40-account
HTTP acceptance proves the current seeded accounts work with the entered local password.

### Dependency choice, UI and remaining limitations

Spring Boot 4.2.0 was selected at the Java 25 compatibility checkpoint when exact
framework versions were deferred. The actual compatible stack verified here is managed
Spring Security 7.2.0, Hibernate 7.4.15.Final, Flyway 12.11.0, PostgreSQL JDBC 42.7.14
and springdoc 3.2.1. Java 25.0.2, PostgreSQL 18.1 runtime/schema checks and the complete
database-backed backend suite pass with this stack; there is no evidence-based reason
to downgrade a working selection to Boot 3.5.x. Future authentication changes must use
the Boot-managed Spring Security 7 generation.

English, Telugu and Hindi resources have matching keys, and language selection
persistence/login switching tests pass. Landing, dashboard, marketplace, profile,
notification and finance copy have translated coverage, but trade/transport and other
remaining UI strings are not fully localized. Crop images and farmer-oriented responsive
layouts are present; complete image-upload, device-size/browser visual review is still
open. Notifications and simulated payments are available; no real payments are made.
Real GPS requires a secure browser origin and explicit location permission. Government
market API access is not configured; synthetic prices are labelled and must not be
represented as official market prices.

The acceptance matrix is in [FUNCTIONAL_ACCEPTANCE_MATRIX.md](FUNCTIONAL_ACCEPTANCE_MATRIX.md);
the 16-step local presentation and secure account instructions are in
[DEMO_RUNBOOK.md](DEMO_RUNBOOK.md). The demo seeder verified 20 seller-role accounts,
20 buyer-role accounts, 10 transporter-role accounts, 20 detailed business profiles,
30 crop preferences, five vehicles, 12 synthetic listings and 73 recent synthetic price
records. The account types are ten seller-only, ten buyer-only, ten dual-role and ten
transporter accounts. The seeder preserved their existing passwords.

## 13. Final account, UI and regional correction pass (2026-12-12)

This section supersedes older test counts and UI acceptance notes above. No migration,
application database cleanup, account reset, password rotation, commit or push was run
for this pass.

### Identity and role-specific UI

The account mismatch was a frontend session-state problem: tabs in the same browser
profile share the backend session cookie, while cached React state could retain the prior
account or role after another tab logged in. Backend profile resolution is principal
based (`ProfileController` uses `Authentication.getName()`), and the database-backed
auth integration checks seller/buyer profile isolation. The frontend revalidates
`/auth/me` when tabs regain focus or visibility and on safe cross-tab storage events;
login/logout/account changes cancel in-flight requests, advance the session generation,
clear user-specific React Query and CSRF state, and reject late responses from the prior
session. Seller, buyer, transporter and admin-only routes are role-gated; dual-role users
can switch only between authorized buying/selling workspaces. The event contains no
credentials, cookies, session IDs or CSRF tokens.

Actual Chrome review was performed with the already authenticated transporter account
at 390px width. The dashboard showed the authenticated name/email and server-backed
vehicle, availability, assignment, delivery and freight counts; profile, transport and
simulated payment pages also rendered. English, Telugu and Hindi dashboard labels were
visually checked; the error-level browser log was empty. The current shared browser
session did not include independent seller, buyer or dual-role contexts, so no screenshots
or visual pass for those roles are claimed. Existing component/API tests cover seller,
buyer and shared-session role changes. The browser was returned to the English dashboard.

### Regional data and transport

Market-price reads default to Andhra Pradesh/Telangana and expose state, district,
market, commodity and observation-date filters while retaining source, observation,
stale/synthetic and original/normalized unit context. The admin-only upload requires
`state,district,market,commodity,variety,grade,minPrice,maxPrice,modalPrice,unit,observationDate`
columns (case, whitespace and underscores are normalized). ISO dates and recognized
units are required. Imports normalize AP/Telangana aliases, skip other states, skip
duplicates, and append corrected observations as revisions. No official CSV was supplied
or imported; no application price rows were changed this pass.

Transporter discovery remains intentionally bounded by known data: exact seller pickup
state/district match, available transporter and vehicle, capacity, and schedule conflict
checks. Orders do not separately store destination state/district, so destination-area
ranking and route coverage cannot be asserted. Demo fixture code can add AP/Telangana
areas idempotently without updating existing service-area rows; this pass did not run
the fixture seeder against the application database. The UI preloads persisted service
areas before an explicit edit, avoiding hardcoded default areas overwriting the form.
No distance or travel-time estimate is fabricated.

### Verification performed in this pass

| Command/check | Result |
|---|---|
| `scripts/verify-test-database.ps1` | Exit 0; preflight returned `agriconnentor_test|agriconnentor_test`; Maven Wrapper `clean verify`: 28 tests, 0 failures, 0 errors, 0 skipped. |
| `npm test -- --reporter=dot` (from `frontend/`) | Exit 0; 16 tests in 7 files passed. |
| `npm run typecheck` (from `frontend/`) | Exit 0. |
| `npm run lint` (from `frontend/`) | Exit 0. |
| `npm run build` (from `frontend/`) | Exit 0; build succeeded; non-blocking 675.45 kB minified JS chunk warning remains. |
| Direct backend `/actuator/health` | HTTP 200, status `UP`. |
| Vite `/api/health` and `/api/health?utm_source=chatgpt.com` | Both HTTP 200, status `UP`. |
| Browser error log | No error-level entries on the reviewed buyer and seller sessions. |
| Buyer browser review | Signed-in buyer `buyer02` opened `/marketplace`; produce cards and filters rendered. |
| Seller browser review | Signed-in seller `seller01` opened `/listings`; four published fixture listings and management actions rendered. Seller dashboard metrics displayed unavailable em dashes despite those listings. |
| Dashboard translation | Buyer and seller dashboards rendered the raw untranslated key `dashboard.paymentsDue`; the key is absent from locale resources. |
| Backend source versus running process | Latest Java sources pass the database-backed `clean verify`; the long-running backend process was left in place to preserve the active browser session. It must be restarted before the new agreement/order metadata fields are available through live HTTP. |
| Prior secure demo acceptance (developer-run) | 40/40 accounts authenticated in distinct sessions with expected role sets; no password rotation. This is prior evidence, not rerun in this pass. |
| Git checkpoint | Initial local commit created after audit; no push. Local secrets/build output remain excluded by `.gitignore`. |

The application URL remains `http://127.0.0.1:5173`; the backend URL is
`http://127.0.0.1:8080`. Readiness for M02 demonstration login remains PASS based on
the prior 40/40 secure acceptance. The current end-to-end browser audit is PARTIAL: a
seller dashboard count issue and an untranslated payment metric label were observed;
the label's locale key is missing, while the exact cause of the unavailable count query
was not isolated. These application issues are intentionally recorded for the next
correction phase. Overall M18 and the full MVP remain PARTIAL: official data import,
destination-aware transporter ranking, real GPS/maps, broader UI localization, dual-role
and admin browser review, sustained load and production deployment checks remain
outstanding. No application code was changed during this audit.
