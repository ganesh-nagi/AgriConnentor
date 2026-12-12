# AgriConnentor

A government-market-price-aware agricultural trading platform connecting farmers,
buyers and transporters directly, reducing intermediaries and post-harvest losses.

Built as a hackathon MVP with a Java 25 + Spring Boot backend, a PostgreSQL database and
a React + TypeScript frontend, implemented incrementally across 18 modules (M01–M18).

## Status

**M01 verified; Batch 2 (M02–M07) is in progress.** See
`docs/IMPLEMENTATION_STATUS.md` for module-level evidence and remaining blockers.

## Documentation

All engineering contracts live in `docs/`:

| Document | Purpose |
|---|---|
| `docs/PRODUCT_CONTRACT.md` | Functional requirements, roles, journeys, traceability manifest |
| `docs/ARCHITECTURE.md` | System/backend/frontend architecture, transactions, security, integrations |
| `docs/DATABASE_SCHEMA.md` | Entities, relationships, invariants, constraints, indexes |
| `docs/API_CONTRACTS.md` | REST conventions, error format, endpoint contracts |
| `docs/STATE_MACHINES.md` | State transition tables per aggregate |
| `docs/VALIDATION_RULES.md` | Field and business validation rules |
| `docs/IMPLEMENTATION_STATUS.md` | Module status, dependencies, acceptance criteria, blockers |
| `docs/TEST_PLAN.md` | Test strategy, environments, categories, security/load/E2E scenarios |
| `docs/DECISIONS.md` | Accepted decisions (engineering + MVP) and deferred items |

Read `AGENTS.md` before contributing.

## Environment (verified in P00)

- Java 25.0.2 LTS (`java`/`javac` on PATH; `JAVA_HOME=C:\Program Files\Java\jdk-25.0.2`)
- Node.js 24.14.0, npm 11.9.0
- PostgreSQL 18.1 (native Windows service `postgresql-x64-18`)
- Maven Wrapper 3.3.4 (downloads Maven 3.10.3; no global Maven installation required)
- Windows, IntelliJ IDEA, Git 2.53.0

## Local setup (Windows PowerShell)

1. Create the ignored local backend configuration from its safe template:

   ```powershell
   Copy-Item backend\application-local.yml.example backend\application-local.yml
   notepad backend\application-local.yml
   ```

   Replace the password placeholder locally with the password for the `agriconnentor`
   database user. This ignored file is loaded by the backend startup script. Do not put
   the password in chat or a tracked file. The app also accepts `DB_URL`, `DB_USERNAME`
   and `DB_PASSWORD` environment variables. Spring Boot does not load `.env` files.

2. Start the PostgreSQL 18 Windows service if it is stopped, then verify each account
   before starting migrations. `psql` prompts for the password without echoing it:

   ```powershell
   psql -X -h localhost -p 5432 -U agriconnentor -d agriconnentor -W -c "SELECT current_database(), current_user;"
   psql -X -h localhost -p 5432 -U agriconnentor_test -d agriconnentor_test -W -c "SELECT current_database(), current_user;"
   ```

   Confirm each query returns the matching database and user. For backend integration
   tests, set `$env:TEST_DB_PASSWORD` in that PowerShell session to the test user's
   password after the identity check. The test profile pins its URL and username to
   `agriconnentor_test` / `agriconnentor_test`; it has no application-database fallback.

3. Start the backend in one PowerShell window:

   ```powershell
   .\scripts\start-backend.ps1
   ```

   First start runs the M01 Flyway baseline migration. Then check
   `http://localhost:8080/actuator/health`. OpenAPI and Swagger UI are available in the
   local profile at `/v3/api-docs` and `/swagger-ui/index.html`.

4. In a second window install locked frontend dependencies and start Vite:

   ```powershell
   cd frontend
   npm ci
   cd ..
   .\scripts\start-frontend.ps1
   ```

5. Open `http://localhost:5173`. The connection badge reads the backend health endpoint
   through Vite's same-origin proxy; it reports unavailable if the backend is stopped.

### Verification commands

```powershell
cd backend
.\mvnw.cmd -v
.\mvnw.cmd -Dtest=TestDatabaseConfigurationTest test
cd ..\frontend
npm run lint
npm run typecheck
npm test
npm run build
```

For the full backend suite, including PostgreSQL migration and Hibernate validation,
run `..\scripts\verify-test-database.ps1` from the `backend` directory or
`.\scripts\verify-test-database.ps1` from the repository root. It securely prompts
for the test password, verifies `current_database()` and `current_user` before Maven
starts, then runs `mvnw.cmd clean verify`. The test profile is pinned to
`agriconnentor_test`; the script never connects to the application database.

Ports: Vite `5173`, Spring Boot `8080`, PostgreSQL `5432`. Vite uses strict-port mode
and reports a conflict without stopping another process.

## Demo accounts

The explicit local demo profile seeds 40 synthetic accounts and labelled fixture data:
ten seller-only, ten buyer-only, ten dual-role and ten transporter accounts. The secure
prompt in `.\scripts\start-demo.ps1` does not echo the shared local demo password;
ordinary seeding preserves existing account passwords. The local acceptance run
verified 12 published fixture listings and 73 recent synthetic price records. Account
names are `seller01@demo.agriconnentor.local` through `seller10@...`, `buyer01@...`,
`both01@...` and `transporter01@...` in their respective groups. Synthetic listings and
prices do not represent current government prices. No hardcoded account limit is
imposed on normal registration.

To re-seed eligible local demo fixtures and verify all existing demo logins without
rotating passwords, start the backend and Vite, then run
`.\scripts\seed-and-verify-demo-logins.ps1`. It verifies each account using a separate
HTTP session and asks for the password in a hidden prompt. The guided 16-step demo is
documented in [docs/DEMO_RUNBOOK.md](docs/DEMO_RUNBOOK.md); verified and partial flows
are listed in [docs/FUNCTIONAL_ACCEPTANCE_MATRIX.md](docs/FUNCTIONAL_ACCEPTANCE_MATRIX.md).

If the local demo password needs to be changed for the 40 seeded accounts, stop the
demo backend and run `./scripts/rotate-demo-password.ps1`. It securely prompts for the
new password, updates the seeded users without printing it, and exits; then run
`./scripts/start-demo.ps1` and enter the same new password at its secure prompt.
Ordinary demo startup is idempotent and does not change existing account passwords.

For OTP verification to survive a backend restart, set a stable random
`agriconnentor.otp.hmac-secret` in the ignored `backend/application-local.yml` (or set
`AGRI_OTP_HMAC_SECRET` in the process environment). If it is unset, the application
uses an in-memory key and any still-active OTP must be reissued after a restart.

To provision the local administrator (never through public registration), run
`.\scripts\start-backend-with-local-admin.ps1` and enter an email and password at its
local prompts. The script starts the backend with one-time provisioning enabled in its
process environment. Stop it with Ctrl+C after the backend reports startup complete.

Government CSV upload is available to administrators at
`POST /api/v1/admin/market-data/imports/csv`. Required columns are State, District,
Market, Commodity, Variety, Grade, Min Price, Max Price, Modal Price, Unit and
Observation Date. Use `KG`, `QUINTAL` or `TONNE`; uploaded source values and normalized
per-kilogram prices are both retained. The official data.gov.in API currently requires
the portal to issue/enable an API for the resource; CSV and explicitly enabled synthetic
data remain available without it.

## Constraints

- No Docker, Docker Compose, Kubernetes or Testcontainers.
- No real payment gateway in the MVP; financial flows are clearly labelled simulations.
- Government market-price API credentials are optional.
- Real GPS tracking requires HTTPS and a supporting browser; simulated tracking is
  provided for demonstration.
