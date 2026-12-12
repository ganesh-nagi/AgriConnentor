# TEST_PLAN.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

---

## 1. Test environments

| Environment | Database | Purpose |
|---|---|---|
| Unit | none | Pure domain logic, validators, state machines |
| Backend integration | `agriconnentor_test` (local PostgreSQL 18, user `agriconnentor_test`) | Services, repositories, security, Flyway migrations |
| Frontend unit | none | Vitest component/logic tests |
| E2E | `agriconnentor_test` + built frontend served | Playwright user journeys |
| Load | `agriconnentor_test` or a disposable copy | HTTP load testing incl. 40 simultaneous active users (M18) |

**Prohibited:** running destructive tests against `agriconnentor` (application DB).
Test configuration must be explicit (`application-test.yml` + test profile); no silent
fallback to the application database. Destructive test setup verifies the actual
connected database name **and** user (querying the connection metadata) before any
cleanup and aborts otherwise. No Testcontainers, no Docker.

## 2. Tooling

- Backend: JUnit, Spring Boot Test (`@SpringBootTest` with `RANDOM_PORT` or MockMvc),
  Spring Security Test (`@WithMockUser`, MockMvc CSRF helpers), AssertJ, real PostgreSQL.
- Frontend: Vitest, React Testing Library, Playwright.
- Load: one of `k6` (if installed/approved), Apache JMeter (Java-based, no install beyond download), or `wrk` on Windows via WSL **not allowed** (no WSL requirement); decision in M18. Prefer JMeter or k6 without containers.

## 3. Test data strategy

- Flyway structural migrations run against `agriconnentor_test`.
- Demo/seed data strategy (D-07, accepted): explicit demo-profile idempotent seeder;
  tests use deterministic fixtures instead so they can choose exact data.
- Each integration test runs in a transaction rolled back, or truncates whitelisted
  tables in `@BeforeEach` with `agriconnentor_test` verified at startup.
- Test passwords/OTP secrets come from test-only properties in `src/test/resources`,
  which are not real secrets.
- No real customer/personal data is ever used.

## 4. Test categories and coverage targets

### 4.0 P00-R1 required regression scenarios

These scenarios are mandatory additions and must remain part of the suite:

- New offers accepted on `PARTIALLY_SOLD` listings; rejected on `PAUSED`.
- Fully reserved stock becomes available again after reservation expiry, and the listing is not left `SOLD_OUT`.
- Concurrent reservation expiry and agreement confirmation: consistent outcome, never an order from an expired reservation.
- Rejected/cancelled transport assignment followed by successful reassignment; history preserved.
- An active delivery exceeding its expected vehicle window: new overlapping assignment rejected until the window is extended.
- Incorrect OTP attempts remain persisted after error responses.
- OTP replay and unauthorized issuance/verification are rejected.
- Government data corrections create revisions; identical duplicates are skipped; synthetic records never supersede government records.
- Simulated GPS source is separated from real GPS and only accepted in demo mode.
- Buyer rejects an unauthorized freight charge: no buyer freight obligation exists.
- Invalid role combinations (including ADMIN) are rejected at registration.
- Application/test database isolation: destructive test setup refuses to run against `agriconnentor`.
- 40 **simultaneous active users** exercise the demo accounts in a load/soak scenario (not merely 40 seeded rows).

### 4.1 Unit tests (domain)
- Inventory arithmetic and invariants (INV-01/02).
- Agreement versioning and confirmation validity.
- OTP HMAC generation/verification, expiry, attempt counting.
- Price comparability rules.
- Unit conversion/normalization.
- State machine guards for every aggregate.
- Money/quantity formatting and scale.

Target: every domain rule stated in `STATE_MACHINES.md` and `VALIDATION_RULES.md` has at
least one unit test.

### 4.2 Controller/security slice tests
- Every endpoint: anonymous → 401; wrong role → 403; foreign resource → 403/404;
  owner → 200.
- Registration accepts only the four account configurations; ADMIN assignment is
  rejected.
- CSRF: state-changing request without token → 403; with token → success.
- Session: login rotates the session id; logout invalidates it.
- Validation errors → 400 with `fieldErrors`.
- No entity serialization leakage (response fields match DTO).
- Admin endpoints deny non-admin.

### 4.3 Integration tests (real PostgreSQL)
- Flyway migrates empty DB; Hibernate validate passes.
- Repository locking queries under concurrent transactions.
- Cross-module flows: listing → offer → shortlist → agreement → order.
- Market data CSV import with duplicates/invalid rows; API sync mocked at HTTP boundary
  (WireMock at the Java level is allowed, not a container; or a `MockRestServiceServer`).
- Reservation expiry job; offer expiry job.
- Transport assignment exclusion constraint (overlap rejected).
- OTP lifecycle persisted states.

### 4.4 Concurrency tests
Use `ExecutorService` with N parallel transactions against `agriconnentor_test`:
- Parallel shortlists on the same listing never oversell (final available ≥ 0 and
  conserved).
- Parallel confirms of the same agreement create exactly one order.
- Reservation expiry racing agreement confirmation: either the order is created from a
  still-valid reservation or not at all; never from an expired one.
- Parallel vehicle assignments to overlapping windows: exactly one wins.
- Parallel OTP verifies: only one succeeds.
- Parallel payment simulations: one obligation transitions once.

### 4.5 Frontend tests (Vitest)
- Form validation schemas.
- Price formatting (INR), unit formatting, date/timezone display (Asia/Kolkata).
- Role-aware route guards.
- Query hooks error/loading states.
- Leaflet tracking component with mocked geolocation/polling.
- Source labels for market data ("Government data" vs "Demonstration data").

### 4.6 E2E tests (Playwright)
- J1 seller journey, J2 buyer journey, J4 transporter journey, J3 dual-role self-trade
  rejection, J5 admin views.
- Session/login/CSRF through the real frontend.
- Simulated payment labels visible.
- Simulated tracking path (no real GPS in CI).

### 4.7 Load tests (M18)
- Scenarios: marketplace list/filter, listing detail, offers list, agreement confirm,
  location ping/poll.
- Thresholds: p95 < 500 ms for reads on seeded data, p95 < 1 s for critical writes,
  zero overselling under load. Exact thresholds confirmed in M18.

## 5. Security test checklist

- Authentication required on all non-approved endpoints.
- Authorization and ownership on every resource (IDOR tests per module).
- CSRF on all state-changing endpoints.
- Password hashing verified (not plaintext, not reversible).
- OTP: no plaintext in DB, logs, audit events or idempotency caches; replay blocked;
  expiry; attempt lockout persisted; stage binding; unauthorized issuer/verifier denied.
- Session fixation prevention on login.
- Logout invalidates session.
- Upload validation (content type, size, filename).
- SQL injection attempts via filters/sort fields rejected.
- XSS payloads rendered escaped in React.
- Rate limiting on login and OTP endpoints.
- Secrets absent from repo (`git grep` check for password/token patterns) and logs.
- Error responses never expose stack traces.

## 6. Data integrity test checklist

- Inventory conservation before/after each workflow.
- Exactly one order per agreement under concurrency.
- One active reservation per offer.
- Vehicle overlap exclusion.
- OTP attempt cap.
- Market price duplicate prevention.
- Order price immutability after market price changes.
- No negative money or quantity anywhere (constraint tests).

## 7. Regression policy

- Every fixed defect gets a regression test.
- No module is complete with failing tests; no test is deleted to pass a build.
- Flaky tests are quarantined with a tracked reason, not silently skipped (except
  documented environment-dependent E2E skips).

## 8. Manual/demo verification

- Demo script walks all roles with the 40 seeded accounts.
- Real GPS demo requires HTTPS + a physical/simulated geolocation device; simulated
  tracking is used otherwise.
- Government API demo only if credentials are available; CSV and synthetic data
  otherwise.

## 9. Evidence requirements

Test results are reported as commands + exit statuses (e.g.
`.\mvnw.cmd test` → exit 0, `npm test` → exit 0, `npx playwright test` → exit 0).
Never claim a test passed without running it.
