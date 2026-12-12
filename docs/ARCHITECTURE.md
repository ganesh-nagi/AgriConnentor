# ARCHITECTURE.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

---

## 1. Architectural drivers

1. **Connected business system** — listings → offers → reservations → agreements →
   orders → transport → OTP → tracking → financials must be one coherent flow.
2. **Correctness under concurrency** — no overselling, no double reservations, exactly
   one confirmed order, no conflicting vehicle assignments.
3. **Hackathon speed with production-grade contracts** — modular monolith, one database,
   clear package boundaries, incremental modules.
4. **No containers** — native Windows PostgreSQL, Maven Wrapper, npm.
5. **Optional external dependencies** — government API keys optional, no payment
   gateway, no SMS.

## 2. Recommended stack and version policy

Exact versions are **deliberately deferred to M01**, where they will be resolved from
official release notes and verified with a real build. No version is claimed as verified
in P00.

### 2.1 Backend

| Concern | Selection | Notes |
|---|---|---|
| Language | Java 25 (LTS, installed 25.0.2) | `java`/`javac` on PATH. |
| Framework | Spring Boot (latest stable release verified Java 25 compatible in M01) | Do not pin a version in P00. |
| Web | Spring Web (MVC, servlet) | REST JSON APIs. |
| Security | Spring Security | Session authentication, CSRF, role+ownership. |
| Persistence | Spring Data JPA + Hibernate | `ddl-auto: validate` only. |
| Validation | Jakarta Validation | DTO-level. |
| Database driver | PostgreSQL JDBC | Version compatible with PostgreSQL 18 verified in M01. |
| Migrations | Flyway Core + Flyway PostgreSQL support | Versioned SQL migrations. |
| Observability | Spring Boot Actuator | Health, metrics; endpoints restricted. |
| API docs | OpenAPI-compatible (`springdoc-openapi` verified compatible in M01, or hand-maintained OpenAPI) | No incompatible combination. |
| Build | Maven Wrapper | Maven not installed globally. |
| Testing | JUnit, Spring Boot Test, Spring Security Test | Against local `agriconnentor_test`. |

**M01 compatibility checkpoint:** Java 25 ↔ Spring Boot release ↔ Hibernate ↔ JDBC ↔
Flyway must be verified together with an actual build and test run before versions are
frozen in `pom.xml`. If the ecosystem does not fully support Java 25, the developer is
informed and a Java version decision is requested (no silent downgrade).

### 2.2 Frontend

| Concern | Selection |
|---|---|
| Framework | React + TypeScript |
| Build | Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| Server state | TanStack Query |
| Forms | React Hook Form + Zod |
| Charts | Recharts |
| Maps | Leaflet (+ React Leaflet wrapper if compatible) |
| Unit tests | Vitest |
| E2E | Playwright |

`package-lock.json` is committed; `node_modules/` is not.

### 2.3 Explicitly excluded

Docker, Docker Compose, Kubernetes, Testcontainers, any container-dependent
infrastructure, WebSockets (MVP), real payment gateways, SMS/WhatsApp APIs.

## 3. System context

```mermaid
flowchart LR
  subgraph Clients
    SB[Seller browser]
    BB[Buyer browser]
    TB[Transporter smartphone]
    AB[Admin browser]
  end

  subgraph "Vite dev server (dev) / static hosting (prod)"
    FE[React SPA<br/>React Router, TanStack Query, Leaflet]
  end

  subgraph "Spring Boot modular monolith"
    API[REST API /api/v1<br/>Spring Security session + CSRF]
    SVC[Application services<br/>transactions, domain rules]
    SCH[Schedulers<br/>market sync, expiry jobs]
  end

  DB[(PostgreSQL 18<br/>single database)]

  subgraph "External boundaries (optional)"
    GOV[Government market-price API]
    CSV[Official CSV files]
    TILES[Map tile provider]
  end

  SB & BB & TB & AB --> FE
  FE -- "same-origin /api (Vite proxy in dev)" --> API
  API --> SVC --> DB
  SCH --> GOV
  SCH --> CSV
  SVC --> DB
  FE --> TILES
```

## 4. Backend architecture

### 4.1 Modular monolith

One deployable Spring Boot application, one relational database, organized by business
functionality (package-by-feature). No microservices, no message broker.

```
com.agriconnentor
├── AgriConnentorApplication.java          (M01)
├── common/            shared errors, pagination, time, money, audit base types
│   ├── api/           ApiError, GlobalExceptionHandler, PageResponse
│   ├── config/        SecurityConfig, JacksonConfig, ClockConfig, WebConfig
│   └── domain/        BaseEntity, Money, QuantityUnit, enums
├── auth/              M02
├── users/             M02+M03 (accounts, profiles, dashboards)
├── marketdata/        M04+M05 (ingestion, catalog, comparison, alerts)
├── produce/           M06+M07 (listings, harvest, discovery)
├── offers/            M08+M09 (offers, reservations, allocation)
├── agreements/        M10 (negotiation, mutual confirmation)
├── orders/            M11 (order lifecycle)
├── transport/         M12+M13 (transporters, vehicles, assignments)
├── delivery/          M14+M15 (OTP, shipments, tracking)
├── notifications/     M16
├── admin/             M16
├── audit/             M16
└── finance/           M17 (obligations, simulated payments, summaries)
```

Package rules:
- Each module: `controller/`, `service/`, `repository/`, `entity/`, `dto/`, `enums/`,
  `validation/`, tests under `src/test/java/.../<module>/`.
- Cross-module access goes through the other module's **service** (or a small facade),
  never directly into its repositories.
- Entities never leave the backend boundary; controllers only accept/return DTOs.
- Shared code lives in `common/` only when at least two modules need it.
- Build order: M01, M02, M03, M04, M06, M05, M07, M08, M09, M10, M11, M12, M13, M14,
  M15, M16, M17, M18. Notification/audit foundations are introduced before the modules
  that emit those events; M10 owns atomic order persistence at final confirmation; M17
  owns financial obligations for existing orders/assignments.

### 4.2 Layering

```
Controller (HTTP, DTO validation, authorization annotations)
  → Service (transaction boundary, business rules, domain events)
    → Repository (JPA, locking queries)
      → Entity (state machine guards, invariants)
```

- Controllers never contain business rules.
- Services own transaction boundaries (see §9).
- Entities enforce invariants (quantity arithmetic, status transitions).

### 4.3 API conventions

- Base path `/api/v1`; JSON only; camelCase fields; ISO‑8601 UTC timestamps.
- Errors use RFC 7807-style problem details with a stable application error code
  (`docs/API_CONTRACTS.md §3`).
- Pagination with `page`, `size`, `sort` and a `PageResponse` envelope.
- Mutating endpoints are idempotent where duplicates are harmful via an
  `Idempotency-Key` header or natural uniqueness constraints.

## 5. Frontend architecture

Feature-based organization:

```
frontend/src/
├── app/               routing, providers, layouts
├── features/
│   ├── auth/
│   ├── profile/
│   ├── market-prices/
│   ├── listings/
│   ├── marketplace/
│   ├── offers/
│   ├── agreements/
│   ├── orders/
│   ├── transport/
│   ├── tracking/
│   └── finance/
├── components/        shared UI primitives
├── lib/               api client, query keys, formatters (INR, dates, units)
└── types/             generated/hand-written API types
```

- TanStack Query owns server state; local UI state stays in components.
- Zod schemas mirror backend validation for immediate feedback; the backend remains
  authoritative.
- Role-aware routing uses server-provided permissions, never client-side guessing.
- Leaflet maps render shipment positions polled from the REST API.
- Vite proxies `/api` to the backend in development so the session cookie is
  same-origin (no CORS in dev).

## 6. Authentication and security architecture

- Spring Security **session** authentication (server-side session, `HttpOnly`,
  `SameSite=Lax` cookie), BCrypt password hashing (strength configured; ≤ 72 bytes
  enforced at validation).
- CSRF protection enabled with cookie-based token for SPA requests (exact mechanism
  decided in M01/M02).
- Roles/permissions: `SELLER`, `BUYER`, `TRANSPORTER`, `ADMIN`; "Both" = seller+buyer.
- Public registration accepts exactly four configurations: SELLER, BUYER, SELLER+BUYER,
  TRANSPORTER. Anything else (including ADMIN) is rejected.
- Method-level authorization plus ownership checks in services (e.g.
  `listing.sellerId == currentUserId`).
- No endpoint is `permitAll` except health and auth entry points (marketplace browsing
  is authenticated, D-12).
- OTP secrets stored as HMAC digests with a stored nonce; plaintext returned once to the
  issuer and never logged, audited or cached.
- Rate limiting on login and OTP issuance endpoints (simple in-app or reverse-proxy
  level; decided in M14/M18).
- Input validation on every DTO; output DTOs expose only necessary fields.
- File uploads (images, CSV) validated by type/size; images stored in a configurable
  local directory with controlled access (D-10).
- Contact details and exact private addresses are exposed only to authorized negotiation
  and transport participants.

Full requirement list: §15.

## 7. Error handling conventions

- Business rule violations → domain exceptions mapped to HTTP 409/422 with stable codes.
- Validation → 400 with field errors.
- Unauthorized → 401; forbidden/ownership failure → 403; not found → 404.
- No stack traces or internal details in API responses; server logs keep correlation
  IDs.
- Frontend shows human-readable messages with an error code for support.

Codes: `docs/API_CONTRACTS.md §3`.

## 8. External integrations

| Boundary | Client | Resilience |
|---|---|---|
| Govt market API | REST client with timeout, retry (exponential backoff, max attempts), pagination cursor | Circuit-breaker-lite behaviour: consecutive failures pause the sync; import report records it. |
| CSV import | Multipart upload → parser → validation report | Per-row rejection, summary accepted/rejected. |
| Map tiles | Leaflet tile layer | Attribution; graceful degradation. |
| Geolocation | Browser API | Permission/timeout errors surfaced; no background tracking claims. |

Credentials for the government API come from untracked configuration; absence is a
normal supported mode.

## 9. Transaction boundaries

| Workflow | Boundary | Locking / protection |
|---|---|---|
| Offer submission (M08) | One transaction | Does not touch reservations. |
| Shortlist → reserve (M09) | One transaction per offer | `SELECT ... FOR UPDATE` on listing inventory row; check available ≥ requested. |
| Reservation release/expiry (M09) | One transaction | Idempotent by reservation id; scheduled expiry job. |
| Agreement edit (M10) | One transaction | Optimistic `@Version`; edit bumps `agreement_version`, records a revision, clears confirmations. |
| Agreement confirmation (M10) | One transaction | Lock order `agreement → reservation → listing → order`; current version, active/unexpired reservation checked against DB clock, valid allocated quantity, both confirmations → commit inventory + create exactly one order atomically. |
| Order creation (M10) | Inside the confirming transaction | Unique `orders.agreement_id` + idempotency key. Order management continues in M11. |
| Order status transition (M11) | One transaction | Explicit allowed-transition table; compare-and-set update. |
| Transport assignment proposal (M13) | One transaction | Vehicle ownership + capacity check with `FOR UPDATE`; overlap conflict check (exclusion constraint if `btree_gist` verified). |
| Transport assignment acceptance (M13) | One transaction | First transport OTP is verified by M14 before acceptance is persisted. |
| OTP issue/verify (M14) | One transaction for success; `REQUIRES_NEW` for attempt counting | Attempt counter committed even on error; consume-on-success under lock. |
| GPS ping insert (M15) | One transaction | Only assigned transporter, only while tracking authorized (after pickup, before delivery/cancel). |
| Payment obligation creation/reconciliation (M17) | One transaction | Obligation row locked; buyer freight only after buyer approval; status CAS. |
| Market data import (M04) | Batched transactions | Identical duplicates skipped; corrections stored as revisions; runs recorded in import reports. |

Rules:
- Never hold a database lock while calling an external service.
- Scheduled jobs are idempotent and safe to overlap or use a simple DB advisory lock.
- All monetary/quantity arithmetic in `BigDecimal` with explicit scale.

## 10. Concurrency and idempotency strategy

- Optimistic locking (`@Version`) on agreements, orders, listings, assignments.
- Pessimistic row locks (`SELECT ... FOR UPDATE`) for inventory reservation and vehicle
  assignment.
- Database-level guards: `CHECK (available_quantity >= 0)`, partial unique indexes,
  unique business keys.
- Idempotency: unique `(agreement_id)` for orders; OTP consumption marked by
  `consumed_at`; reservation transitions guarded by status CAS; idempotency keys scoped
  to `(user, operation)`.

## 11. Time, money and units

- Store `TIMESTAMPTZ` in UTC; format Asia/Kolkata in the UI.
- Money: `NUMERIC(14,2)` + currency `INR`; quantities `NUMERIC(12,3)` with a unit code
  (`KG`, `QUINTAL`, `TONNE` etc.).
- Unit conversion is explicit and recorded (original + normalized unit and factor).

## 12. Configuration and secrets

- Spring profiles: `default`/`local` (developer machine), `test` (agriconnentor_test),
  `demo`.
- One explicit method for local credentials: `application-local.yml` (untracked) loaded
  via the `local` profile, or environment variables. Spring Boot does **not** read
  `.env` automatically; if `.env` is used it must be loaded explicitly by a wrapper
  script (`scripts/`), never assumed.
- Tracked templates: `application-local.yml.example` / `.env.example` contain placeholders only.
- Application and test database configuration are independent (`application-local.yml`
  vs `src/test/resources/application-test.yml`) with no shared fallback.
- Secrets (DB password, OTP HMAC key, API keys) are injected, never committed.
- `docs/DECISIONS.md` records manual configuration checkpoints.

## 13. Testing architecture

See `docs/TEST_PLAN.md`. Summary: unit tests (domain), slice tests (controllers with
MockMvc + Security Test), integration tests against the real local PostgreSQL test
database with Flyway migrations, frontend Vitest tests, Playwright E2E, and HTTP load
tests in M18. No Testcontainers.

## 14. Deployment and environments

- MVP target: developer machine/demo environment with native PostgreSQL and a served
  frontend build. No containers.
- Environments: local dev, test (same PostgreSQL server, separate database), demo.
- CI (`.github/workflows/`) is introduced only when the developer approves; planned
  jobs: backend build+test (needs a PostgreSQL service or a documented skip),
  frontend lint/typecheck/test.
  > Note: CI without containers must either use a GitHub-provided PostgreSQL service
  > configuration or run only non-database checks; this is an M18 decision.

## 15. Security requirements

- SR-01 All non-public endpoints require authentication.
- SR-02 Authorization enforced server-side on every resource (role + ownership).
- SR-03 CSRF protection for state-changing requests.
- SR-04 Passwords hashed with BCrypt; respect the 72-byte input limit; never logged.
- SR-05 Session cookie `HttpOnly`, `SameSite=Lax`, `Secure` when HTTPS; session rotated on login.
- SR-06 No secrets in repository or logs.
- SR-07 OTPs: CSPRNG, HMAC storage with stored nonce, expiry, bounded attempts, atomic
  single-use, stage binding, rate-limited issuance, no plaintext in logs, audit or
  idempotency caches.
- SR-08 File upload validation (content type, size, path traversal).
- SR-09 SQL injection prevented via parameterized queries/JPA.
- SR-10 XSS mitigated by React escaping and output rules; CSP considered in M18.
- SR-11 Rate limiting for login/OTP.
- SR-12 Least-privilege DB users (`agriconnentor` vs `agriconnentor_test`).
- SR-13 Audit of critical actions (login failures, order confirmation, OTP failures,
  admin changes).
- SR-14 Real GPS requires HTTPS; documented.
- SR-15 No real payment credentials collected.

## 16. Manual configuration checkpoints

| Checkpoint | When | Detail |
|---|---|---|
| `JAVA_HOME` | M01 | Already configured permanently: `C:\Program Files\Java\jdk-25.0.2` (verified javac 25.0.2). |
| Create Maven Wrapper | M01 | Maven not installed globally; wrapper script/jar added. |
| Provide DB credentials locally | M01 | `application-local.yml` (untracked) or env vars; `.env` is not auto-loaded. |
| Verify Spring Boot ↔ Java 25 compatibility | M01 | Actual build. |
| Configure test database profile | M01 | Explicit `agriconnentor_test` in `src/test/resources/application-test.yml`. |
| Verify `btree_gist` availability/permissions | M13 | Document blocker if unavailable (D-15). |
| Government API credentials (optional) | M04 | Inject via env if available. |
| HTTPS for real GPS demo | M15 | Local HTTPS or hosted demo. |
| Payment provider prerequisites (informational only) | M17 | Stop before integration. |
| CI provider/database strategy | M18 | No containers. |

## 17. Architecture decisions already fixed by the brief

Modular monolith; single relational database; session auth; DTO-only REST; Flyway;
Hibernate validate; UTC storage; Asia/Kolkata display; no Docker; no WebSockets; no real
payment gateway; one shipment per order in MVP.
