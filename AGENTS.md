# AGENTS.md — Working Agreement for AgriConnentor

This file is the operating contract for every AI coding session (OpenCode or any other
agent) working in this repository. It summarizes the binding rules; the authoritative
contracts live in `docs/` and must be read before changes are made.

## 1. Repository map

```
AGENTS.md                 this file
README.md                 project overview and quick start
docs/                     approved engineering contracts (read these first)
backend/                  Java 25 + Spring Boot modular monolith (created in M01)
frontend/                 React + TypeScript + Vite SPA (created in M01)
scripts/                  developer/verification scripts (no secrets inside)
tests/                    cross-cutting integration, E2E and load tests
.github/workflows/        CI (only when explicitly introduced)
```

## 2. Authority and context

1. Read existing code and the approved contracts in `docs/` before modifying anything.
   Priority order when documents conflict:
   `PRODUCT_CONTRACT.md` → `DECISIONS.md` (latest accepted decision) →
   `ARCHITECTURE.md` → `DATABASE_SCHEMA.md` / `API_CONTRACTS.md` /
   `STATE_MACHINES.md` / `VALIDATION_RULES.md` → `TEST_PLAN.md`.
2. If a requirement is ambiguous, consult `docs/DECISIONS.md` (accepted decisions and deferred items) and
   ask the developer instead of inventing an answer.
3. Never change an approved contract silently. Contract changes require a decision entry
   and explicit developer approval.

## 3. Implementation discipline

- Implement only the requested module (P00 → docs only, M01 → foundation, … M18).
- Preserve previously working functionality; run the existing test suites before declaring
  a module complete.
- Follow the module dependency graph in `docs/IMPLEMENTATION_STATUS.md`.
- Update `docs/IMPLEMENTATION_STATUS.md` after each module with real, verified status.
- Stop and document unresolved blockers instead of working around them.
- Do not start a later module "while you are at it".

## 4. Persistent engineering rules (binding)

- Read existing code and approved contracts before modifying anything.
- Implement only the requested module.
- Preserve previously working functionality.
- Never introduce Docker, Docker Compose, Kubernetes, Testcontainers or any
  container-dependent infrastructure.
- Never commit secrets or personal information (passwords, API keys, tokens, real
  addresses, phone numbers, banking details). Use `.env.example`-style templates only.
- Never use the application database (`agriconnentor`) for destructive automated tests.
  Tests must target the dedicated test database (`agriconnentor_test`) configured through
  an explicit test configuration.
- Require explicit test database configuration; never silently fall back to the
  application database.
- Do not disable security (CSRF, authorization, authentication) to solve integration
  errors.
- Do not remove valid tests to make builds pass.
- Never suppress compilation errors (no `@SuppressWarnings` as a workaround, no commented
  out code, no weakened types).
- Never invent completed tests or working integrations. Claims require evidence.
- Use actual commands and exit statuses as verification evidence in reports.
- Resolve root causes rather than applying temporary workarounds.
- Stop and document unresolved blockers.
- Update implementation status after each module.
- Do not perform destructive Git operations (`reset --hard`, `push --force`,
  `clean -fdx`, branch deletion, history rewriting).
- Do not commit or push without explicit developer approval.

## 5. Environment and secrets

- Windows development machine; commands are PowerShell.
- Java 25.0.2 LTS, Node.js 24.14.0, npm 11.9.0, PostgreSQL 18 (native Windows service).
- `JAVA_HOME` is configured permanently: `C:\Program Files\Java\jdk-25.0.2` (verified
  `javac 25.0.2`). Maven Wrapper/surefire use it directly.
- Maven is not installed globally; the project uses the Maven Wrapper (`mvnw`/`mvnw.cmd`)
  created in M01.
- Database credentials are supplied by the developer through untracked local
  configuration (`application-local.yml` with the `local` profile, or environment
  variables). **Never ask for passwords in chat, never store them in tracked files.**
- Government market-price API keys are optional by design; the application must run
  without them.

## 6. Quality gates

Before a module is reported complete:

1. Backend compiles and all backend tests pass against `agriconnentor_test`.
2. Frontend type-checks, lints and unit tests pass; Playwright smoke tests pass where the
   module affects user flows.
3. Flyway migrations apply cleanly to an empty test database and Hibernate schema
   validation passes.
4. Security checks pass (no new publicly accessible endpoints without an explicit
   decision).
5. `docs/IMPLEMENTATION_STATUS.md` is updated with commands actually run and their
   exit statuses.

## 7. Communication

- Report what was done, what was verified (with evidence) and what remains.
- Never claim success without command output proving it.
- Present unresolved decisions instead of guessing.
