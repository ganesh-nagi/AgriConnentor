# DECISIONS.md — AgriConnentor

Status: **P00-R1 corrections applied; D-01…D-20 accepted for the MVP**
Last updated: 2026-12-11

Two registers: §1 accepted engineering decisions (from the project brief), §2 accepted
MVP business decisions (approved by the developer after P00 review). Real
payment-provider decisions remain deferred (see §3).

---

## 1. Accepted engineering decisions (fixed by the brief)

| ID | Decision | Rationale | Supersede? |
|---|---|---|---|
| A-01 | Modular monolith with one PostgreSQL database | Hackathon MVP scope, transactional correctness | Only with new brief |
| A-02 | Spring Security session authentication + CSRF | Brief requirement | No |
| A-03 | DTO-only REST API; no JPA entity serialization | Security and contract stability | No |
| A-04 | Flyway migrations + Hibernate `validate` | Controlled schema evolution | No |
| A-05 | UTC storage, Asia/Kolkata presentation | Correctness across time zones | No |
| A-06 | No Docker/Compose/Kubernetes/Testcontainers | Environment constraint | No |
| A-07 | No WebSockets in MVP; REST polling for GPS | Brief requirement | Revisit after MVP |
| A-08 | No payment gateway; simulated obligations only | No credentials; brief requirement | Only with explicit approval |
| A-09 | No SMS/WhatsApp; OTP communicated manually | Brief requirement | Revisit after MVP |
| A-10 | One shipment per order in MVP | Brief requirement | Revisit after MVP |
| A-11 | 40 demo accounts are seed data, not a system limit | Brief requirement | No |
| A-12 | Government API credentials optional | Resilience requirement | No |
| A-13 | Maven Wrapper + committed `package-lock.json` | Reproducible builds without global Maven | No |
| A-14 | Real local PostgreSQL for tests, never the application DB | Safety and fidelity | No |
| A-15 | No telephony integration; negotiation recorded after phone calls | Brief requirement | No |

## 2. Accepted MVP business decisions (P00-R1)

These decisions are approved for the MVP. Every affected contract has been reconciled
with them.

### D-01 Below-market asking price: guidance, not enforcement
Below-market asking price is **encouraged, not automatically enforced**. The UI shows
warnings and comparable government prices. The farmer retains pricing control.
- Contract effect: `VALIDATION_RULES.md §7` treats below-market as a warning; nothing
  blocks publish.
- Provisional note: a configurable hard block may be revisited after the MVP.

### D-02 Offer expiry and reservation duration
- Default offer expiry: **72 hours**.
- Maximum reservation duration: **24 hours**.
- Configurable shorter durations for demos are allowed.
- A reservation cannot outlive the underlying offer or the applicable sale-by deadline
  (`expires_at = min(now + reservation window, offer.expires_at, listing.sale_by_date end)`).
- **One active offer per buyer per listing.**

### D-03 Allocation policy
Farmer-controlled allocation, including **partial allocations that require buyer
agreement**. Optional deterministic recommendations may assist but never act
automatically.

### D-04 Notification channel
**In-app notifications only** for the MVP. No email, SMS or WhatsApp integration.

### D-05 Payment and cancellation policy (provisional MVP rules)
- Simulated payments only; separate **produce** and **freight** obligations.
- Any **buyer-paid freight must be explicitly approved by the buyer** before that
  obligation is created.
- **Pre-pickup cancellation** requires mutual consent or a documented admin exception.
- Release inventory only when it remains sellable.
- **Post-pickup exceptions** require separate resolution (documented case by case).
- No real payment processing and no real refunds.
Provisional: real-provider behaviour (timing, advances, refunds, payouts) is deferred to
§3.

### D-06 OTP issuer/verifier per checkpoint
- **Assignment OTP**: issued by the seller, entered by the assigned transporter.
- **Pickup OTP**: issued by the seller, entered by the assigned transporter.
- **Delivery OTP**: issued by the buyer, entered by the assigned transporter.
The OTP plaintext is shown once to the authorized issuer; verification never returns it.

### D-07 Seed/demo data strategy
**Explicit demo-profile idempotent seeding** of 40 synthetic accounts (10 sellers, 10
buyers, 10 dual-role, 10 transporters; plus an admin provisioned per D-19). Demo
accounts are **never enabled automatically in deployment environments**.

### D-08 Market-data staleness
**Configurable three-day** staleness threshold. The UI displays the actual observation
date, import date and data source independently (never merged into one label).

### D-09 Price comparability
Compare **normalized commodity, variety, grade, unit and relevant market context**. Do
**not silently substitute** incomparable grades or varieties. Stale or unavailable
comparisons are explicitly labelled.

### D-10 Image storage
**Configurable local filesystem** image storage with controlled access (no public
static exposure; served through a controlled endpoint).

### D-11 Sale-by deadline behaviour
After the sale-by deadline: **stop new offers and reservations**. Existing confirmed
orders remain valid. Existing unconfirmed reservations must **resolve or expire
consistently**.

### D-12 Marketplace access
**Authenticated marketplace browsing** only (no anonymous browsing in the MVP).

### D-13 Map tiles
**OpenStreetMap-compatible tile provider** with attribution and graceful failure
handling.

### D-14 GPS sharing window
Location sharing is permitted **after verified pickup** and **ends on delivery or
cancellation**.

### D-15 btree_gist availability
**Verify `btree_gist` availability and permissions before implementing** the vehicle
exclusion constraint. Use transactional locking and conflict checks regardless. If the
extension is unavailable, **document the blocker and do not silently weaken**
concurrency guarantees.

### D-16 Primary keys
**BIGINT identity** primary keys. Opaque external order references where appropriate.
Resource authorization remains mandatory regardless of key opacity.

### D-17 Order price immutability
Confirmed order price immutability is enforced through **service rules and integration
tests** (no trigger required in the MVP).

### D-18 Transporter operating areas
**Normalized** operating areas using **state and district** child rows.

### D-19 Administrator provisioning
**Explicit administrator provisioning** with local credentials. **No self-registration
as ADMIN** and **no committed default passwords**.

### D-20 Buyer crop preferences and demo profile enrichment
The MVP stores buyer crop preferences as links to canonical commodity records. Explicit
demo fixtures may fill blank/default profile fields and add missing preferences, but must
preserve existing passwords, account IDs, transactions, non-default profile edits and any
pre-existing preference list.

## 3. Deferred decisions (not for the MVP)

Real payment-provider integration (Razorpay/Stripe/UPI collection APIs or any similar)
remains **deferred**. At M17 the developer is informed about prerequisites and manual
actions; no integration proceeds without explicit approval. No real banking or card
credentials are ever collected.

## 4. Decision process

- A decision is accepted when the developer approves it; record date, decision and
  rationale here and update affected contracts.
- Never silently change an accepted decision.
- If implementation reveals a conflict with an accepted decision, stop and raise it
  instead of working around it.

## 5. Register summary

| ID | Topic | Status |
|---|---|---|
| D-01 | Below-market pricing guidance | ACCEPTED (MVP) |
| D-02 | Expiry/reservation windows, one active offer per buyer per listing | ACCEPTED (MVP) |
| D-03 | Farmer-controlled allocation, partial allocation needs buyer agreement | ACCEPTED (MVP) |
| D-04 | In-app notifications only | ACCEPTED (MVP) |
| D-05 | Simulated payments; produce/freight separation; cancellation rules | ACCEPTED (MVP, provisional) |
| D-06 | OTP issuer/verifier pairs | ACCEPTED (MVP) |
| D-07 | Demo-profile seeding, never in deployment | ACCEPTED (MVP) |
| D-08 | Three-day configurable staleness | ACCEPTED (MVP) |
| D-09 | Strict normalized comparability, no silent substitution | ACCEPTED (MVP) |
| D-10 | Local filesystem images, controlled access | ACCEPTED (MVP) |
| D-11 | Stop offers/reservations after sale-by | ACCEPTED (MVP) |
| D-12 | Authenticated marketplace browsing | ACCEPTED (MVP) |
| D-13 | OSM-compatible tiles with attribution | ACCEPTED (MVP) |
| D-14 | GPS sharing after pickup, ends on delivery/cancel | ACCEPTED (MVP) |
| D-15 | Verify btree_gist before exclusion constraint | ACCEPTED (MVP) |
| D-16 | BIGINT identity PKs, opaque order refs | ACCEPTED (MVP) |
| D-17 | Service-enforced order price immutability | ACCEPTED (MVP) |
| D-18 | Normalized state/district operating areas | ACCEPTED (MVP) |
| D-19 | Explicit admin provisioning, no defaults | ACCEPTED (MVP) |
| D-20 | Canonical crop preferences; demo seed preserves profile edits | ACCEPTED (MVP; requested in final MVP brief) |
| Real payment provider | Deferred; requires explicit approval | DEFERRED |
