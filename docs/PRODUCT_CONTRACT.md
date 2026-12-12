# PRODUCT_CONTRACT.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

This document is the authoritative product contract. If another document conflicts with
it, this one wins unless `docs/DECISIONS.md` records an explicitly approved change.

---

## 1. Problem statement

Farmers face significant challenges in selling agricultural produce at fair prices due to
multiple intermediaries, lack of direct access to buyers, poor market price information
and transportation difficulties. These challenges reduce farmer profits, delay
transactions and restrict access to wider markets. Transportation difficulties also
increase costs, cause delays and contribute to post-harvest losses.

## 2. Product objective

Build a government-market-price-aware agricultural trading platform that enables farmers
to:

- Discover and evaluate competing buyers.
- Make informed pricing decisions using official market information.
- Negotiate agricultural sales directly.
- Allocate available produce to multiple buyers.
- Mutually confirm commercial agreements.
- Discover suitable transporters.
- Negotiate transportation independently.
- Track shipments securely.
- Understand farmer proceeds, buyer expenditure and transportation costs.

The application must be a **connected, working business system**, not a collection of
independent dashboards: a produce listing flows into offers, reservations, a mutually
confirmed order, a transportation assignment, OTP-verified pickup and delivery, GPS
tracking and finally financial summaries.

## 3. User roles and account types

Four public account types, served by **one authentication system**:

| Account type | Description |
|---|---|
| Seller | Publishes produce, evaluates offers, negotiates, assigns transporters. |
| Buyer | Discovers listings, submits offers, negotiates, confirms agreements. |
| Both | Has buyer **and** seller permissions simultaneously (combined permissions, not a fourth permission system). |
| Transporter | Maintains a transport profile/vehicles, accepts assignments, updates shipments. |

- An internal **administrator** may exist separately from public accounts (not one of the
  four public types).
- 40 demonstration accounts are seeded: 10 sellers, 10 buyers, 10 dual-role, 10
  transporters. This is seed data, **not** an application limit; no hardcoded maximum of
  40 accounts exists.
- Backend enforces role-based authorization **and** resource ownership.
- Dual-role users can never purchase their own listings (enforced server-side).

Full permission matrix: §7.

## 4. Functional requirements

Requirement IDs are stable and are traced to modules in §13.

### 4.1 Accounts, authentication and profiles

- FR-AUTH-01 One authentication system for all four account types, with session-based
  login, secure password hashing and CSRF protection.
- FR-AUTH-02 Accounts hold one or more roles/permissions; "Both" is seller+buyer
  combined.
- FR-AUTH-03 Role-based and ownership-based authorization enforced on the backend for
  every protected resource.
- FR-AUTH-03a Public registration accepts exactly four configurations: SELLER, BUYER,
  SELLER+BUYER, TRANSPORTER; every other combination (including ADMIN) is rejected.
- FR-AUTH-04 40 demonstration accounts seeded (10/10/10/10); seeding is repeatable
  (idempotent) and configurable, with no hardcoded account limit.
- FR-AUTH-05 Internal administrator account type, separate from public accounts.
- FR-PROF-01 Each user maintains a profile: name, contact, address/location, role
  context.
- FR-PROF-02 Four dashboard experiences: seller, buyer, both, transporter.

### 4.2 Government market price intelligence

- FR-MKT-01 Ingest official Indian government agricultural market-price data via APIs
  and downloaded CSV files; support clearly labelled synthetic demonstration data.
- FR-MKT-02 Store per record: state, district, market, commodity, variety, grade,
  minimum price, maximum price, modal price, original unit, normalized unit,
  observation date, data source, import timestamp.
- FR-MKT-03 Preserve historical price records (append-only observations; corrections are
  new records or explicitly versioned).
- FR-MKT-04 Scheduled synchronization with pagination, validation, duplicate prevention,
  retries, import reporting and stale-data indicators.
- FR-MKT-05 Government API credentials are optional; without them the rest of the
  application keeps working (CSV and demo data remain available).
- FR-MKT-06 Never invent API responses; never present demonstration data as government
  data (source is always labelled in data and UI).

### 4.3 Farmer pricing

- FR-PRICE-01 Maintain three independent price concepts: government reference market
  price, farmer asking price, final mutually negotiated price. Transportation charges
  are separate and never merged into produce price.
- FR-PRICE-02 Compare prices only when commodity, variety, grade, measurement unit and
  market context are sufficiently comparable.
- FR-PRICE-03 Notify farmers when the relevant government reference price changes.
- FR-PRICE-04 Provide a suggested revised asking price but never auto-modify farmer
  prices without authorization.
- FR-PRICE-05 Never modify confirmed order prices when market prices change.
- FR-PRICE-06 Below-market asking price is a documented recommendation (warnings and
  comparable government prices shown), not an automatic block; the farmer retains
  pricing control (decision D-01, accepted for the MVP).

### 4.4 Produce listings and inventory

- FR-PROD-01 Farmers publish harvest lots: crop, variety, quality/grade, images,
  available quantity, minimum purchase quantity, asking price, harvest date,
  availability date, sale-by date or storage information, pickup address and
  coordinates.
- FR-PROD-02 Track quantities: available, provisionally reserved, committed,
  unavailable.
- FR-PROD-03 Prevent negative inventory and overselling.
- FR-PROD-04 Harvest urgency indicators to reduce post-harvest losses.

### 4.5 Competitive buyer offers

- FR-OFFER-01 Multiple buyers submit offers against the same listing: requested
  quantity, offered price per unit, required delivery date, delivery information,
  expiry.
- FR-OFFER-02 Farmers compare offers by price, quantity, total potential revenue,
  distance and delivery requirements.
- FR-OFFER-03 Farmers shortlist multiple buyers within available stock limits.
- FR-OFFER-04 Offer submission does **not** reserve inventory; shortlisting **does**
  (temporary reservation).
- FR-OFFER-05 Partial allocations supported when the buyer agrees to the revised
  quantity.
- FR-OFFER-06 The farmer retains final authority over buyer selection.
- FR-OFFER-07 Optional deterministic offer-combination recommendation may assist the
  farmer but never auto-confirms a sale.

### 4.6 Two-stage commercial confirmation

- FR-ORD-01 Stage one: farmer shortlists buyer → inventory temporarily reserved; no
  confirmed order exists yet.
- FR-ORD-02 Stage two: farmer and buyer negotiate by ordinary telephone (outside the
  platform) and record final quantity, price, delivery details and terms.
- FR-ORD-03 Both participants independently confirm the identical agreement version;
  editing an agreement invalidates previous confirmations.
- FR-ORD-04 Exactly one confirmed order is created after both approvals
  (transactional, concurrency-safe, idempotent).
- FR-ORD-05 Reserved quantities are released/adjusted when agreements expire, fail or
  change.
- FR-ORD-06 No telephony API is required.

### 4.7 Transportation

- FR-TRANS-01 Transporters maintain profiles: contact info, vehicle info, vehicle
  registration identifier, capacity, operating areas, availability, handling
  capabilities.
- FR-TRANS-02 After order confirmation, sellers discover suitable transporters.
- FR-TRANS-03 Sellers negotiate transportation costs by telephone and record:
  transporter, vehicle, cargo quantity, pickup/delivery addresses, expected pickup
  and delivery times, agreed charge, payer of transportation.
- FR-TRANS-04 Transporter must accept recorded transportation terms.
- FR-TRANS-05 Prevent conflicting vehicle assignments and insufficient capacity.
- FR-TRANS-06 Shipment-specific OTP verifies the transportation assignment.
- FR-TRANS-07 MVP: one shipment per commercial order; multi-order consolidation
  deferred.

### 4.8 OTP verification

- FR-OTP-01 Three independent checkpoints: transporter assignment, physical pickup,
  buyer delivery confirmation.
- FR-OTP-02 Cryptographically secure generation, HMAC-based storage, configurable
  expiry, attempt limits, single use, shipment+stage binding, authorized issuer and
  verifier, replay prevention, no plaintext OTPs in logs.
- FR-OTP-03 No SMS/WhatsApp API required; codes are communicated by phone or in person.

### 4.9 Shipment GPS tracking

- FR-GPS-01 Browser Geolocation API from the transporter's smartphone; Leaflet map
  rendering with properly attributed tiles.
- FR-GPS-02 Authenticated REST location submission and REST polling for buyer/seller
  updates; **no WebSockets** in the MVP.
- FR-GPS-03 Location sharing operates only during authorized active shipments;
  terminates after delivery or cancellation.
- FR-GPS-04 Record coordinates, accuracy, observation timestamp, last update timestamp;
  show stale-location warning; handle connection interruption and permission denial.
- FR-GPS-05 Only associated shipment participants may access locations.
- FR-GPS-06 Document HTTPS/user-permission requirements for real GPS; no claims of
  reliable background tracking from a suspended mobile browser.
- FR-GPS-07 Clearly labelled simulated tracking for testing/demonstration.

### 4.10 Payments (simulated)

- FR-PAY-01 No real payment gateway (Razorpay, Stripe, UPI collection or similar) in
  the MVP.
- FR-PAY-02 Keep financial obligations separate: agricultural produce and
  transportation.
- FR-PAY-03 Clearly labelled simulated payments; never collect real banking or card
  credentials; never represent simulations as real transactions.
- FR-PAY-04 Payment and cancellation policies are recorded as provisional MVP rules
  (D-05): buyer-paid freight requires explicit buyer approval; pre-pickup cancellation
  needs mutual consent or a documented admin exception; no real refunds.
- FR-PAY-05 At M17, inform the developer about future real-provider prerequisites and
  stop without explicit approval.

### 4.11 Notifications, administration and audit

- FR-NOTIF-01 In-app notifications (e.g. price changes, offer events, agreement
  events, shipment events).
- FR-ADMIN-01 Administrator views users, imports, audit trail and system health.
- FR-AUDIT-01 Audit log of security- and business-critical actions.
- FR-AUDIT-02 Import reports and stale-data indicators for market data.

### 4.12 Financial intelligence

- FR-FIN-01 Farmer proceeds, buyer expenditure and transportation costs computed from
  orders, agreements and simulated payments.
- FR-FIN-02 Financial figures preserve exact decimals (never floating point).

## 5. Non-functional requirements

- NFR-01 Modular monolith, single relational PostgreSQL database.
- NFR-02 Money and quantities use fixed-precision decimals (`NUMERIC` / `BigDecimal`).
- NFR-03 UTC timestamps internally, Asia/Kolkata presentation.
- NFR-04 Versioned Flyway migrations; Hibernate `validate` only.
- NFR-05 Database constraints and locking for correctness-critical workflows.
- NFR-06 No arbitrary client-controlled status transitions.
- NFR-07 No Docker/testcontainers; native PostgreSQL for dev and tests.
- NFR-08 Government API outage must not stop the application.
- NFR-09 Responsive UI; accessible labels; clear error messages.
- NFR-10 Secrets never tracked; least-privilege database users.
- NFR-11 Concurrency-safe reservation/allocation/confirmation/assignment.
- NFR-12 Idempotent mutations where duplicates are harmful.
- NFR-13 Performance verified with HTTP load testing tooling (M18).

## 6. User journeys

### J1 Seller lists produce and sells part of it
1. Seller logs in → dashboard.
2. Creates a harvest lot (crop, grade, quantity, min quantity, asking price, images,
   pickup address, sale-by date).
3. System shows comparable government reference price and a suggested asking price
   (never auto-applied).
4. Buyers submit offers; seller compares them (price, quantity, revenue, distance).
5. Seller shortlists buyer A for 500 of 1000 kg → 500 kg provisionally reserved.
6. Telephone negotiation → agreement draft (quantity, price, delivery).
7. Buyer confirms version 1; seller edits → version 2; both confirm version 2.
8. Exactly one confirmed order is created.
9. Seller selects transporter, records terms, transporter accepts via OTP.
10. Transporter picks up (pickup OTP) → delivers (delivery OTP by buyer).
11. Seller sees proceeds; buyer sees expenditure; transporter charge shown separately.

### J2 Buyer discovers and negotiates
1. Buyer browses marketplace (filters: crop, grade, state, price range, min quantity).
2. Submits an offer with requested quantity, price, delivery date, expiry.
3. Waits for shortlist; on shortlist receives notification of reservation.
4. Negotiates by phone, reviews agreement, confirms.
5. Tracks shipment on map; confirms delivery with OTP.

### J3 Dual-role farmer
Same as J1/J2; the system hides/blocks own listings from the buyer view and rejects
self-offers server-side.

### J4 Transporter
1. Maintains vehicle(s), capacity, areas, availability.
2. Receives assignment requests after seller records terms.
3. Accepts terms (assignment OTP), picks up (pickup OTP), shares live location,
   delivers.

### J5 Admin
Reviews import reports, audit events and user accounts; never participates in trades.

## 7. Role permission matrix

Legend: ✅ allowed · ❌ denied · 👤 allowed only for resources the user owns or is a
party to.

| Capability | Seller | Buyer | Both | Transporter | Admin |
|---|---|---|---|---|---|
| Register/login/profile | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create/edit produce listing | ✅ | ❌ | ✅ | ❌ | ❌ |
| View own listings | 👤 | ❌ | 👤 | ❌ | ❌ |
| Browse marketplace | ❌ | ✅ | ✅ | ✅ (read-only) | ✅ (read-only) |
| Submit offer | ❌ | ✅ | ✅ (not own listings) | ❌ | ❌ |
| View own offers | ❌ | 👤 | 👤 | ❌ | ❌ |
| Shortlist offer / reserve stock | 👤 (on own listing) | ❌ | 👤 (on own listing) | ❌ | ❌ |
| Draft/edit agreement | 👤 (party) | 👤 (party) | 👤 (party) | ❌ | ❌ |
| Confirm agreement | 👤 (party) | 👤 (party) | 👤 (party) | ❌ | ❌ |
| Create/maintain transport profile & vehicles | ❌ | ❌ | ❌ | ✅ | ❌ |
| Accept transport assignment | ❌ | ❌ | ❌ | 👤 (assigned) | ❌ |
| Submit shipment GPS | ❌ | ❌ | ❌ | 👤 (assigned) | ❌ |
| View shipment GPS | 👤 (party) | 👤 (party) | 👤 (party) | 👤 (assigned) | ❌ |
| Issue/verify OTPs | 👤 per stage | 👤 per stage | 👤 per stage | 👤 per stage | ❌ |
| View notifications | ✅ | ✅ | ✅ | ✅ | ✅ |
| Admin import reports / audit | ❌ | ❌ | ❌ | ❌ | ✅ |
| Simulate payments | 👤 (party) | 👤 (party) | 👤 (party) | 👤 (transport share) | ❌ |

OTP stage authorization (issuer → verifier) is defined in
`docs/STATE_MACHINES.md §6` and `docs/DECISIONS.md D-06`.

## 8. Conceptual data model

```
users ──< user_roles
users ──1 profiles
users ──< sessions (Spring Security server-side sessions)
users ──1 transporter_profiles ──< vehicles
commodities ──< market_price_records        (source-labelled, append-only)
produce_listings ──< listing_images
produce_listings ──< offers
offers ──< agreements ──1 orders (exactly one confirmed order per successful agreement)
produce_listings ──< inventory_reservations
orders ──< transport_assignments ──1 shipments
shipments ──< otp_challenges (stage-bound)
shipments ──< location_pings
orders ──< payment_obligations (produce | transport)
users ──< notifications
users ──< audit_events
market_data_imports ──< market_data_import_reports
```

The authoritative entity/relationship/constraint specification is
`docs/DATABASE_SCHEMA.md`. PostgreSQL enforces relationships with foreign keys; JPA
aggregates are a code-level concern only.

## 9. Pricing concepts

| Concept | Owner | Stored on | Mutable after order confirmation? |
|---|---|---|---|
| Government reference price | Market data | `market_price_records` | n/a (append-only history) |
| Farmer asking price | Seller | `produce_listings` | Yes while listed; never retroactively on confirmed orders |
| Final negotiated price | Seller + Buyer | `agreements` → copied into `orders` | No after confirmation |
| Transportation charge | Seller + Transporter | `transport_assignments` | No after transporter acceptance |

Comparability rule: only compare when commodity, variety, grade, normalized unit and
market context match (see `docs/VALIDATION_RULES.md §7`).

## 10. External integration boundaries

| Integration | Required? | Failure behavior |
|---|---|---|
| Government market-price API | Optional (credentials optional) | Scheduled sync reports failure; CSV/demo data remains; stale indicator shown. |
| Downloaded CSV imports | Manual upload | Validation report; rows rejected individually. |
| Synthetic demo data | Always available | Clearly labelled `SYNTHETIC_DEMO`. |
| Map tiles (e.g. OpenStreetMap) | Required for map view | Attribution shown; app degrades gracefully without tiles. |
| Browser Geolocation API | Optional (real tracking) | Permission denial handled; simulated tracking available. |
| SMS/WhatsApp/telephony | Not used | OTP communicated manually. |
| Payment gateways | Not used in MVP | Simulated obligations only. |
| Email | Not used in MVP | In-app notifications only (D-04). |

## 11. Out of scope for the MVP

- Real payment collection or payouts.
- Multi-order vehicle consolidation.
- WebSocket/real-time push.
- Native mobile apps.
- SMS/WhatsApp messaging.
- Container-based deployment.

## 12. Demo account model

- 40 seeded demo users: `seller01–10`, `buyer01–10`, `both01–10`, `transporter01–10`
  (final naming decided in M02), plus an internal admin.
- Demo credentials are documented in M02 (never in tracked production secrets).
- Seeder is idempotent and count-configurable; the database has no 40-user limit.

## 13. Requirement-to-module traceability

| Requirement group | Primary module(s) | Supporting modules |
|---|---|---|
| FR-AUTH-01..05 | M02 | M01, M18 |
| FR-PROF-01..02 | M03 | M02 |
| FR-MKT-01..06 | M04 | M05, M16, M18 |
| FR-PRICE-01..06 | M05 | M04, M06, M10 |
| FR-PROD-01..04 | M06 | M09, M11 |
| Marketplace discovery | M07 | M06, M08 |
| FR-OFFER-01..07 | M08 | M07, M09, M10 |
| Inventory reservation/allocation | M09 | M06, M10, M11 |
| FR-ORD-01..06 | M10 | M09, M11 |
| Order lifecycle | M11 | M10, M12, M17 |
| Transporter directory | M12 | M13 |
| FR-TRANS-01..07 | M13 | M11, M12, M14 |
| FR-OTP-01..03 | M14 | M13, M15 |
| FR-GPS-01..07 | M15 | M14, M18 |
| Notifications/administration/audit | M16 | M02, M04, M11, M14 |
| FR-PAY-01..05, FR-FIN-01..02 | M17 | M11, M13 |
| NFR-01..13 | M18 | all modules |

Detailed per-module acceptance criteria: `docs/IMPLEMENTATION_STATUS.md §5`.

## 14. Accepted MVP decisions

All D-01…D-19 items were reviewed and accepted after P00 (full text:
`docs/DECISIONS.md §2`). Summary:

- D-01 Below-market asking price is guidance with warnings, not enforcement.
- D-02 Offer expiry 72h; reservation max 24h; never outliving the offer or sale-by;
  one active offer per buyer per listing.
- D-03 Farmer-controlled allocation; partial allocation requires buyer agreement.
- D-04 In-app notifications only.
- D-05 Simulated payments; produce/freight obligations separated; buyer approves
  buyer-paid freight; pre-pickup cancellation needs mutual consent or admin exception.
- D-06 Seller issues assignment and pickup OTPs; buyer issues delivery OTP; transporter
  enters each.
- D-07 Demo-profile seeding only; never in deployment.
- D-08 Three-day configurable staleness; observation date, import date and source shown
  independently.
- D-09 Strict normalized comparability; no silent grade/variety substitution.
- D-10 Configurable local filesystem images with controlled access.
- D-11 No new offers/reservations after sale-by; confirmed orders stay valid.
- D-12 Authenticated marketplace browsing.
- D-13 OSM-compatible tiles with attribution.
- D-14 GPS sharing after pickup, ending at delivery/cancellation.
- D-15 `btree_gist` verified before the exclusion constraint; no silent weakening.
- D-16 BIGINT identity PKs; opaque order references.
- D-17 Order price immutability via service rules and integration tests.
- D-18 Normalized transporter operating areas (state/district).
- D-19 Explicit admin provisioning; no self-registration as ADMIN; no default passwords.

Real payment-provider integration remains deferred and requires explicit approval.
