# DATABASE_SCHEMA.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

Logical schema contract for the single PostgreSQL application database. Physical DDL is
introduced incrementally via Flyway migrations (`backend/src/main/resources/db/migration`)
in the modules that own each table. **No tables are created in P00.**

---

## 1. Conventions

| Topic | Convention |
|---|---|
| Schema | `public` (single schema for MVP) |
| Primary keys | `BIGINT GENERATED ALWAYS AS IDENTITY` (see D-16). |
| Foreign keys | Explicit constraints with `ON DELETE RESTRICT` unless stated. |
| Timestamps | `TIMESTAMPTZ`, stored UTC; `created_at`, `updated_at` |
| Money | `NUMERIC(14,2)`, currency fixed to `INR` for MVP |
| Quantities | `NUMERIC(12,3)` + unit code |
| Unit price | `NUMERIC(14,2)` per unit |
| Coordinates | `NUMERIC(9,6)` (latitude −90..90, longitude −180..180) |
| Enum columns | `VARCHAR` + `CHECK (col IN (...))` rather than native enums (simpler Flyway evolution) |
| Concurrency | `version BIGINT NOT NULL DEFAULT 0` on mutable aggregate roots |
| Status changes | Compare-and-set (`UPDATE ... WHERE status = :expected`) + status history where required |
| Naming | snake_case tables/columns; plural table names |
| Deletion | No hard deletes of business data; status-based lifecycle. |

Audit columns on every business table: `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`,
`updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.

## 2. Entity–relationship overview

```mermaid
erDiagram
  users ||--o{ user_roles : has
  users ||--o| user_profiles : owns
  users ||--o| transporter_profiles : owns
  transporter_profiles ||--o{ vehicles : registers
  market_data_sources ||--o{ market_price_records : labels
  market_data_imports ||--o{ market_price_records : produces
  market_data_sources ||--o{ market_data_imports : triggers
  commodities ||--o{ market_price_records : classifies
  commodities ||--o{ produce_listings : classifies
  users ||--o{ produce_listings : sells
  produce_listings ||--o{ listing_images : has
  produce_listings ||--o{ offers : receives
  users ||--o{ offers : makes
  offers ||--o{ inventory_reservations : reserves
  offers ||--o| agreements : leads_to
  agreements ||--o{ agreement_confirmations : confirmed_by
  agreements ||--o| orders : produces
  orders ||--o{ order_status_history : tracks
  orders ||--o| transport_assignments : transports
  vehicles ||--o{ transport_assignments : assigned
  transport_assignments ||--o| shipments : ships
  shipments ||--o{ otp_challenges : verifies
  shipments ||--o{ location_pings : reports
  orders ||--o{ payment_obligations : owes
  payment_obligations ||--o{ payment_transactions : simulated
  users ||--o{ notifications : receives
  users ||--o{ audit_events : acts
  users ||--o{ farmer_price_alerts : alerts
  produce_listings ||--o{ farmer_price_alerts : about
```

## 3. Entities by module

### 3.1 Identity and profiles (M02, M03)

**`users`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| email | VARCHAR(254) | NOT NULL, UNIQUE, lowercased (citext or normalized in app) |
| phone | VARCHAR(20) | NULL, UNIQUE when present |
| password_hash | VARCHAR(100) | NOT NULL (BCrypt) |
| full_name | VARCHAR(120) | NOT NULL |
| account_status | VARCHAR(20) | NOT NULL DEFAULT 'ACTIVE', CHECK IN ('ACTIVE','LOCKED','DISABLED') |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL |
| version | BIGINT | NOT NULL DEFAULT 0 |

**`user_roles`**: `user_id` FK → users, `role` CHECK IN ('SELLER','BUYER','TRANSPORTER','ADMIN'), PK (user_id, role). "Both" = SELLER + BUYER rows.

**`user_profiles`**: `user_id` PK/FK (1:1), `address_line`, `district`, `state`, `pincode`, `latitude`, `longitude` (nullable), `preferred_language` (nullable), `business_name`, `business_description`, timestamps.

**`buyer_crop_preferences`** (MVP demo profile extension): `id` PK, `user_id` FK, `commodity_id` FK, `created_at`, unique `(user_id, commodity_id)`. The user may replace their list; demo seeding only adds fixture preferences when the list is empty.

**`transporter_profiles`**: `user_id` PK/FK (1:1), `company_name` (nullable for individuals), `handling_capabilities` TEXT, `availability_status` CHECK IN ('AVAILABLE','BUSY','UNAVAILABLE'), timestamps, version.

**`transporter_operating_areas`** (D-18): `id` PK, `transporter_profile_user_id` FK → transporter_profiles(user_id), `state` VARCHAR(80) NOT NULL, `district` VARCHAR(80) NOT NULL, UNIQUE (transporter_profile_user_id, state, district).

**`vehicles`**: `id` PK, `transporter_profile_user_id` FK → transporter_profiles(user_id), `registration_number` VARCHAR(20) NOT NULL UNIQUE (normalized upper-case), `vehicle_type` VARCHAR(40) NOT NULL, `capacity_quantity` NUMERIC(12,3) NOT NULL CHECK (> 0), `capacity_unit` VARCHAR(10) NOT NULL, `is_active` BOOLEAN NOT NULL DEFAULT TRUE, timestamps, version.

### 3.2 Market price intelligence (M04, M05)

**`commodities`**: `id` PK, `name` VARCHAR(120) NOT NULL UNIQUE, `default_unit` VARCHAR(10) NOT NULL, `category` VARCHAR(80) NULL.

**`market_data_sources`**: `id` PK, `code` VARCHAR(30) NOT NULL UNIQUE CHECK IN ('AGMARKNET_API','CSV_UPLOAD','SYNTHETIC_DEMO'), `display_name`, `is_synthetic` BOOLEAN NOT NULL.

**`market_data_imports`**: `id` PK, `source_id` FK, `triggered_by_user_id` FK nullable, `started_at`, `finished_at` nullable, `status` CHECK IN ('RUNNING','COMPLETED','COMPLETED_WITH_ERRORS','FAILED'), `rows_fetched` INT DEFAULT 0, `rows_accepted` INT DEFAULT 0, `rows_rejected` INT DEFAULT 0, `error_summary` TEXT NULL.

**`market_data_import_errors`**: `id` PK, `import_id` FK, `row_reference` VARCHAR(120) NULL, `raw_payload` JSONB NULL, `error_message` TEXT NOT NULL.

**`market_price_records`** (append-only observation history with explicit revisions)
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| import_id | BIGINT | FK → market_data_imports |
| source_id | BIGINT | FK → market_data_sources |
| commodity_id | BIGINT | FK → commodities |
| state / district / market | VARCHAR | NOT NULL |
| variety / grade | VARCHAR | NOT NULL DEFAULT 'OTHER' |
| min_price_original / max_price_original / modal_price_original | NUMERIC(12,2) | NOT NULL, CHECK (min <= modal <= max) — **values exactly as published, in the original unit** |
| original_unit | VARCHAR(20) | NOT NULL |
| normalized_unit | VARCHAR(10) | NOT NULL |
| normalization_factor | NUMERIC(18,6) | NOT NULL CHECK (> 0) |
| min_price_normalized / max_price_normalized / modal_price_normalized | NUMERIC(12,2) | NOT NULL, derived = original × factor — **comparisons use only normalized values** |
| observation_date | DATE | NOT NULL |
| revision_of_id | BIGINT | NULL, FK → market_price_records (supersedes an earlier record) |
| superseded_at | TIMESTAMPTZ | NULL (set when a correction supersedes this row) |
| imported_at | TIMESTAMPTZ | NOT NULL DEFAULT now() |

Constraints:
- `UNIQUE (source_id, state, district, market, commodity_id, variety, grade, normalized_unit, observation_date) WHERE superseded_at IS NULL` → one current record per natural key; identical duplicates are skipped, corrections insert a new revision while the old row is preserved.
- `UNIQUE (revision_of_id) WHERE revision_of_id IS NOT NULL` → one direct correction per record.
- Index `(commodity_id, observation_date DESC)`, `(state, district, observation_date DESC)`.

Rules:
- Identical duplicate (same natural key and same price values) → skipped, counted.
- Corrected observation (same natural key, different values) → new row with `revision_of_id`, old row `superseded_at = now()`.
- A revision can only supersede a record from the same source. Synthetic demo records can never supersede official government records.
- Original-unit values and the conversion factor are always preserved for audit.

**`farmer_price_alerts`**: `id` PK, `seller_user_id` FK, `listing_id` FK → produce_listings, `market_price_record_id` FK, `previous_modal_price` NUMERIC(12,2), `new_modal_price` NUMERIC(12,2), `suggested_asking_price` NUMERIC(14,2), `created_at`, `acknowledged_at` nullable. Unique `(listing_id, market_price_record_id)`.

**`listing_market_references`**: `id` PK, `listing_id` FK → produce_listings, `market_price_record_id` FK, `comparison_context` JSONB NOT NULL (matched commodity/variety/grade/unit/state/district/observation date and whether the match is exact or mapped), `comparable` BOOLEAN NOT NULL, `selected_at` TIMESTAMPTZ NOT NULL. Partial unique `(listing_id)` WHERE `selected_at IS NOT NULL` for the currently displayed reference; older references are retained.

**`listing_asking_price_revisions`**: `id` PK, `listing_id` FK, `previous_price` NUMERIC(14,2), `new_price` NUMERIC(14,2), `revised_by_user_id` FK, `reason` VARCHAR(40) CHECK IN ('FARMER_MANUAL','ALERT_SUGGESTION_APPLIED'), `created_at` TIMESTAMPTZ NOT NULL. Index `(listing_id, created_at)`. The listing's `asking_price` is the current value; this table keeps the full history.

### 3.3 Produce listings (M06, M07)

**`produce_listings`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| seller_id | BIGINT | FK → users |
| commodity_id | BIGINT | FK → commodities |
| title | VARCHAR(160) | NOT NULL |
| variety / grade | VARCHAR | NOT NULL |
| quality_notes | TEXT | NULL |
| total_quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| available_quantity | NUMERIC(12,3) | NOT NULL CHECK (>= 0) |
| reserved_quantity | NUMERIC(12,3) | NOT NULL DEFAULT 0 CHECK (>= 0) |
| committed_quantity | NUMERIC(12,3) | NOT NULL DEFAULT 0 CHECK (>= 0) |
| unavailable_quantity | NUMERIC(12,3) | NOT NULL DEFAULT 0 CHECK (>= 0) |
| unit | VARCHAR(10) | NOT NULL |
| min_purchase_quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0 AND <= total_quantity) |
| asking_price | NUMERIC(14,2) | NOT NULL CHECK (> 0) |
| harvest_date | DATE | NOT NULL |
| available_from | DATE | NOT NULL |
| sale_by_date | DATE | NULL |
| storage_info | TEXT | NULL |
| pickup_address | VARCHAR(300) | NOT NULL |
| pickup_latitude / pickup_longitude | NUMERIC(9,6) | NULL (required by validation for discovery distance) |
| status | VARCHAR(20) | NOT NULL, CHECK IN ('DRAFT','PUBLISHED','PAUSED','PARTIALLY_SOLD','SOLD_OUT','EXPIRED','CLOSED') — status is derived/recalculated after inventory mutations (§2 of STATE_MACHINES) |
| version | BIGINT | NOT NULL DEFAULT 0 |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL |

Table-level check: `CHECK (total_quantity = available_quantity + reserved_quantity + committed_quantity + unavailable_quantity)` (INV-01). Check `sale_by_date IS NULL OR sale_by_date >= available_from`.

Indexes: `(seller_id, status)`, `(status, commodity_id, available_from)`, `(pickup_latitude, pickup_longitude)` optional.

**`listing_images`**: `id` PK, `listing_id` FK ON DELETE CASCADE, `storage_key` VARCHAR(300) NOT NULL, `content_type` VARCHAR(100), `size_bytes` BIGINT, `display_order` INT NOT NULL DEFAULT 0, UNIQUE (listing_id, display_order).

### 3.4 Offers and reservations (M08, M09)

**`offers`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| listing_id | BIGINT | FK → produce_listings |
| buyer_id | BIGINT | FK → users |
| requested_quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| offered_price | NUMERIC(14,2) | NOT NULL CHECK (> 0) |
| required_delivery_date | DATE | NULL |
| delivery_info | VARCHAR(500) | NULL |
| expires_at | TIMESTAMPTZ | NOT NULL |
| status | VARCHAR(24) | NOT NULL, CHECK IN ('SUBMITTED','RESERVED','ACCEPTED_FOR_AGREEMENT','DECLINED','EXPIRED','WITHDRAWN','CONVERTED') |
| version | BIGINT | NOT NULL DEFAULT 0 |
| created_at / updated_at | TIMESTAMPTZ | NOT NULL |

Indexes: `(listing_id, status)`, `(buyer_id, status)`. Partial unique index `(listing_id, buyer_id)` WHERE `status IN ('SUBMITTED','RESERVED','ACCEPTED_FOR_AGREEMENT')` → **one active offer per buyer per listing** (D-02). Self-offer prevention (INV-08) is enforced in the service layer and verified by an integration test.

**`inventory_reservations`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| listing_id | BIGINT | FK → produce_listings |
| offer_id | BIGINT | FK → offers |
| quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| allocation_approval | VARCHAR(16) | NOT NULL DEFAULT 'NOT_REQUIRED', CHECK IN ('NOT_REQUIRED','PENDING_BUYER','APPROVED','REJECTED') |
| status | VARCHAR(16) | CHECK IN ('ACTIVE','CONSUMED','RELEASED','EXPIRED') |
| expires_at | TIMESTAMPTZ | NOT NULL |
| released_at | TIMESTAMPTZ | NULL |
| version | BIGINT | NOT NULL DEFAULT 0 |

Constraints/indexes:
- `UNIQUE (offer_id)` WHERE `status = 'ACTIVE'` (partial unique index → one active reservation per offer, INV-02).
- Index `(listing_id, status)`, `(status, expires_at)` for the expiry job.

### 3.5 Agreements and orders (M10, M11)

**`agreements`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| offer_id | BIGINT | FK → offers, UNIQUE |
| listing_id | BIGINT | FK |
| seller_id / buyer_id | BIGINT | FK → users |
| status | VARCHAR(24) | CHECK IN ('DRAFT','AWAITING_CONFIRMATION','CONFIRMED','REJECTED','EXPIRED','CANCELLED') |
| negotiated_quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| negotiated_unit_price | NUMERIC(14,2) | NOT NULL CHECK (> 0) |
| unit | VARCHAR(10) | NOT NULL |
| delivery_date | DATE | NOT NULL |
| delivery_address | VARCHAR(300) | NOT NULL |
| terms_notes | TEXT | NULL |
| agreement_version | INT | NOT NULL DEFAULT 1 CHECK (>= 1) |
| version | BIGINT | NOT NULL DEFAULT 0 (JPA optimistic lock) |

**`agreement_confirmations`**: `id` PK, `agreement_id` FK, `agreement_version` INT NOT NULL, `party_role` CHECK IN ('SELLER','BUYER'), `confirmed_by_user_id` FK, `confirmed_at` TIMESTAMPTZ NOT NULL. `UNIQUE (agreement_id, agreement_version, party_role)` (INV-04). Confirmations for old versions are retained as history but ignored for the current version.

**`agreement_revisions`**: `id` PK, `agreement_id` FK, `agreement_version` INT NOT NULL, `negotiated_quantity` NUMERIC(12,3) NOT NULL, `negotiated_unit_price` NUMERIC(14,2) NOT NULL, `unit` VARCHAR(10) NOT NULL, `delivery_date` DATE NOT NULL, `delivery_address` VARCHAR(300) NOT NULL, `terms_notes` TEXT NULL, `revised_by_user_id` FK, `revised_at` TIMESTAMPTZ NOT NULL. `UNIQUE (agreement_id, agreement_version)`. Every version's full terms are retained so previously confirmed terms remain auditable; the `agreements` row holds the current terms.

**`orders`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| order_number | VARCHAR(32) | NOT NULL UNIQUE |
| agreement_id | BIGINT | FK, **UNIQUE** (exactly one order per agreement, INV-03) |
| listing_id / seller_id / buyer_id | BIGINT | FK |
| quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| unit_price | NUMERIC(14,2) | NOT NULL CHECK (> 0) |
| total_amount | NUMERIC(14,2) | NOT NULL CHECK (> 0) |
| unit | VARCHAR(10) | NOT NULL |
| delivery_date | DATE | NOT NULL |
| delivery_address | VARCHAR(300) | NOT NULL |
| status | VARCHAR(24) | CHECK IN ('CONFIRMED','TRANSPORT_PENDING','TRANSPORT_ASSIGNED','IN_TRANSIT','DELIVERED','COMPLETED','CANCELLED') |
| confirmed_at | TIMESTAMPTZ | NOT NULL |
| version | BIGINT | NOT NULL DEFAULT 0 |

Immutability: `quantity`, `unit_price`, `total_amount`, `agreement_id` are never updated after insert (enforced by service rules and integration tests, D-17). `order_number` is the opaque external reference (D-16).

**`order_status_history`**: `id` PK, `order_id` FK, `from_status` VARCHAR NULL, `to_status` VARCHAR NOT NULL, `changed_by_user_id` FK, `changed_at` TIMESTAMPTZ NOT NULL, `reason` VARCHAR(300) NULL. Index `(order_id, changed_at)`.

### 3.6 Transportation and shipments (M12, M13)

As in §3.1 for `transporter_profiles`/`vehicles`, plus:

**`transport_assignments`** (multiple historical attempts per order; at most one active)
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| order_id | BIGINT | FK → orders (**not unique**: retries allowed) |
| transporter_user_id | BIGINT | FK → users |
| vehicle_id | BIGINT | FK → vehicles (must belong to the transporter) |
| cargo_quantity | NUMERIC(12,3) | NOT NULL CHECK (> 0) |
| unit | VARCHAR(10) | NOT NULL |
| pickup_address / delivery_address | VARCHAR(300) | NOT NULL |
| pickup_latitude / pickup_longitude | NUMERIC(9,6) | NULL (copied from the order/listing context) |
| delivery_latitude / delivery_longitude | NUMERIC(9,6) | NULL |
| expected_pickup_at / expected_delivery_at | TIMESTAMPTZ | NOT NULL, CHECK (expected_delivery_at > expected_pickup_at) |
| delay_extended_until | TIMESTAMPTZ | NULL (reported delay extends the effective window) |
| delay_reason | VARCHAR(300) | NULL |
| agreed_charge | NUMERIC(14,2) | NOT NULL CHECK (>= 0) |
| payer_party | VARCHAR(10) | CHECK IN ('SELLER','BUYER') |
| buyer_freight_approved_at | TIMESTAMPTZ | NULL (required before a BUYER freight obligation is created) |
| status | VARCHAR(24) | CHECK IN ('PROPOSED','ACCEPTED','REJECTED','CANCELLED','COMPLETED') |
| accepted_at | TIMESTAMPTZ | NULL |
| version | BIGINT | NOT NULL DEFAULT 0 |

Constraints:
- **At most one active assignment per order**: partial unique index `(order_id)` WHERE `status IN ('PROPOSED','ACCEPTED')`. Rejected/cancelled attempts are preserved as history and allow reassignment.
- **Vehicle conflict prevention (INV-05)**: `EXCLUDE USING gist (vehicle_id WITH =, tstzrange(expected_pickup_at, COALESCE(delay_extended_until, expected_delivery_at), '[)') WITH &&) WHERE (status IN ('PROPOSED','ACCEPTED'))`. The constraint must be verified against `btree_gist` availability and permissions before implementation (D-15); if unavailable, document the blocker and rely on transactional locking with `FOR UPDATE` on the vehicle row plus a conflict query **without silently weakening the guarantee**.
- Capacity: normalized vehicle capacity ≥ cargo quantity, checked under `FOR UPDATE` on the vehicle row.
- Index `(transporter_user_id, status)`, `(vehicle_id, status)`.

**`shipments`**: `id` PK, `transport_assignment_id` FK UNIQUE, `order_id` FK (not unique: cancelled historical attempts), `status` CHECK IN ('PENDING','ASSIGNED','PICKED_UP','IN_TRANSIT','DELIVERED','CANCELLED'), `pickup_latitude`/`pickup_longitude` NUMERIC(9,6) NULL, `destination_latitude`/`destination_longitude` NUMERIC(9,6) NULL, `tracking_started_at` / `tracking_ended_at` TIMESTAMPTZ NULL, `picked_up_at` / `delivered_at` / `cancelled_at` TIMESTAMPTZ NULL, version.
- **One successfully fulfilled shipment per order in the MVP** (INV-06): partial unique index `(order_id)` WHERE `status <> 'CANCELLED'`. Cancelled shipments from failed assignment attempts remain as history.

### 3.7 OTP and tracking (M14, M15)

**`otp_challenges`**
| Column | Type | Constraints |
|---|---|---|
| id | BIGINT identity | PK |
| shipment_id | BIGINT | FK → shipments |
| stage | VARCHAR(30) | CHECK IN ('TRANSPORTER_ASSIGNMENT','PICKUP','DELIVERY') |
| otp_hmac | VARCHAR(128) | NOT NULL (HMAC-SHA256 hex; never plaintext) |
| hmac_nonce | VARCHAR(64) | NOT NULL (random challenge-binding input, stored so the digest is reproducible) |
| issued_by_user_id | BIGINT | FK |
| issued_at | TIMESTAMPTZ | NOT NULL |
| expires_at | TIMESTAMPTZ | NOT NULL |
| max_attempts | INT | NOT NULL CHECK (> 0) |
| attempts | INT | NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= max_attempts) |
| status | VARCHAR(16) | NOT NULL DEFAULT 'ACTIVE', CHECK IN ('ACTIVE','CONSUMED','EXPIRED','LOCKED_OUT') |
| consumed_at | TIMESTAMPTZ | NULL |
| consumed_by_user_id | BIGINT | NULL FK |
| version | BIGINT | NOT NULL DEFAULT 0 |

- Partial unique index `(shipment_id, stage)` WHERE `status = 'ACTIVE'` (INV-07: one
  active challenge per stage). Expiry is marked by the job or on access
  (`ACTIVE` → `EXPIRED`), so a new challenge can be issued afterwards.
- No plaintext OTP column exists anywhere.

**`location_pings`**: `id` PK, `shipment_id` FK, `source` VARCHAR(10) NOT NULL CHECK IN ('REAL','SIMULATED'), `latitude`/`longitude` NUMERIC(9,6) NOT NULL with range checks, `accuracy_m` NUMERIC(8,2) NULL, `observed_at` TIMESTAMPTZ NOT NULL, `received_at` TIMESTAMPTZ NOT NULL DEFAULT now(), `recorded_by_user_id` FK. Index `(shipment_id, observed_at DESC)`. No update/delete path.
- `source = 'SIMULATED'` is accepted only when the demo profile is enabled.
- Duplicate pings (same shipment, observed_at, coordinates) are ignored; out-of-order pings (observed_at older than the latest) are stored for the record but never displayed as the current position.

### 3.8 Finance (M17)

**`payment_obligations`**: `id` PK, `order_id` FK, `transport_assignment_id` FK nullable, `kind` CHECK IN ('PRODUCE','TRANSPORT'), `payer_user_id` FK, `payee_user_id` FK, `amount` NUMERIC(14,2) CHECK (> 0), `currency` CHAR(3) NOT NULL DEFAULT 'INR', `status` CHECK IN ('PENDING','SIMULATED_PAID','CANCELLED'), `created_at`, `updated_at`, version.
- `UNIQUE (order_id, kind) WHERE status <> 'CANCELLED'` → one live PRODUCE obligation and one live TRANSPORT obligation per order; a cancelled obligation from a failed assignment does not block the retry (INV-09).

**`payment_transactions`**: `id` PK, `obligation_id` FK, `amount` NUMERIC(14,2), `status` CHECK IN ('SIMULATED_SUCCEEDED','SIMULATED_FAILED'), `is_simulated` BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_simulated = TRUE in MVP), `reference` VARCHAR(64) UNIQUE, `created_by_user_id` FK, `created_at`.

### 3.9 Platform services (M01, M16)

**`notifications`**: `id` PK, `user_id` FK, `type` VARCHAR(40) NOT NULL, `title` VARCHAR(160) NOT NULL, `body` VARCHAR(1000), `reference_type` VARCHAR(40) NULL, `reference_id` BIGINT NULL, `read_at` TIMESTAMPTZ NULL, `created_at`. Index `(user_id, read_at, created_at DESC)`.

**`audit_events`**: `id` PK, `actor_user_id` FK NULL, `action` VARCHAR(80) NOT NULL, `entity_type` VARCHAR(60), `entity_id` BIGINT, `details` JSONB, `correlation_id` VARCHAR(64), `occurred_at` TIMESTAMPTZ NOT NULL. Index `(entity_type, entity_id)`, `(occurred_at DESC)`, `(actor_user_id, occurred_at DESC)`.

**`idempotency_keys`**: `key` VARCHAR(64) PK, `user_id` FK, `operation` VARCHAR(120) NOT NULL (e.g. `POST /api/v1/agreements/{id}/confirm`), `request_hash` VARCHAR(64), `response_status` INT, `response_body` JSONB (only non-sensitive payloads; OTP plaintext and secrets are never cached), `created_at`. Unique `(user_id, operation, key)`. Rows expire after 24h via a cleanup job.

## 4. Inventory invariants

- **INV-01 Conservation**: `total = available + reserved + committed + unavailable`; all four components ≥ 0. Enforced by table CHECK.
- **INV-01a No overselling**: `reserved + committed ≤ total` follows from INV-01.
- **INV-02 One active reservation per offer** (partial unique index).
- **INV-02a Reservation transition**: ACTIVE → CONSUMED (order confirmed), ACTIVE → RELEASED/EXPIRED (agreement failed/expired/edited-down, buyer rejected allocation). Each transition moves quantities atomically in the same transaction and is idempotent; listing status is recalculated afterwards.
- **INV-02b One active offer per buyer per listing** (partial unique index, D-02).
- **INV-03 Exactly one order per agreement** (unique).
- **INV-04 One confirmation per party per agreement version** (unique).
- **INV-05 No conflicting vehicle assignments** for overlapping active windows (exclusion constraint when `btree_gist` is verified; otherwise locked conflict check without weakening the guarantee) and normalized vehicle capacity ≥ cargo quantity (service check under lock).
- **INV-06 One successfully fulfilled shipment per order** (partial unique index excluding CANCELLED); at most one active transport assignment per order.
- **INV-07 One active OTP per shipment+stage**; attempts never exceed max (CHECK); HMAC nonce stored.
- **INV-08 No self-trading**: buyer ≠ seller for offers/orders (service-enforced; covered by tests).
- **INV-09 Two MVP obligations per order** (produce + transport) (partial unique); buyer freight obligation only after buyer approval.
- **INV-10 Market-price current-record uniqueness per natural key** (partial unique) with explicit revisions.
- **INV-11 No negative money amounts** (CHECK > 0 on prices, >= 0 on charges).
- **INV-12 Reservation never outlives its offer or the listing sale-by deadline** (service-enforced with DB timestamps).

## 5. Transaction and locking map

Detailed in `ARCHITECTURE.md §9`. Database-level summary:

| Row | Lock strategy | Guard |
|---|---|---|
| agreements | `FOR UPDATE` (first in lock order) | agreement_version, confirmation uniqueness |
| inventory_reservations | `FOR UPDATE` | Status CAS, unexpired check against `now()` |
| produce_listings (inventory columns) | `SELECT ... FOR UPDATE` | CHECK constraints + reservation quantity check |
| orders | unique agreement_id | Immutable financial columns |
| offers status | CAS update | Allowed transitions |
| vehicles / transport_assignments | `FOR UPDATE` on vehicle | Overlap conflict check + capacity |
| otp_challenges | `FOR UPDATE` on verify | attempts CHECK, active partial unique |
| payment_obligations | `FOR UPDATE` | Status CAS |

Global lock order: `agreement → inventory_reservation → produce_listing → order`
(see `STATE_MACHINES.md §5`).

## 6. Proposed indexes

```
users(email) unique; users(phone) unique where not null
user_roles(user_id)
produce_listings(seller_id, status)
produce_listings(status, commodity_id, available_from)
offers(listing_id, status)
offers(buyer_id, status)
inventory_reservations(listing_id, status)
inventory_reservations(offer_id) where status='ACTIVE' unique
inventory_reservations(status, expires_at)
offers(listing_id, buyer_id) where status in ('SUBMITTED','RESERVED','ACCEPTED_FOR_AGREEMENT') unique
agreements(offer_id) unique
agreement_confirmations(agreement_id, agreement_version, party_role) unique
agreement_revisions(agreement_id, agreement_version) unique
orders(agreement_id) unique
order_status_history(order_id, changed_at)
transport_assignments(order_id) where status in ('PROPOSED','ACCEPTED') unique
transport_assignments(transporter_user_id, status)
transport_assignments(vehicle_id, status)
vehicles(registration_number) unique
shipments(order_id) where status <> 'CANCELLED' unique
otp_challenges(shipment_id, stage) where status = 'ACTIVE' unique
location_pings(shipment_id, observed_at desc)
market_price_records natural-key unique where superseded_at is null; (commodity_id, observation_date desc)
listing_market_references(listing_id) where selected_at is not null unique
listing_asking_price_revisions(listing_id, created_at)
notifications(user_id, read_at, created_at desc)
audit_events(occurred_at desc); (entity_type, entity_id)
payment_obligations(order_id, kind) where status <> 'CANCELLED' unique
idempotency_keys(user_id, operation, key) unique
```

## 7. Database-enforced vs service-enforced

| Rule | Enforced by |
|---|---|
| Non-negative and conserved inventory | DB CHECK |
| One active reservation per offer | DB partial unique |
| One active offer per buyer/listing | DB partial unique |
| One order per agreement | DB unique |
| One confirmation per party/version | DB unique |
| At most one active transport assignment per order | DB partial unique |
| One fulfilled shipment per order | DB partial unique |
| Vehicle overlap | DB exclusion constraint (if `btree_gist` verified; otherwise locked conflict check) |
| OTP attempt cap, one active OTP | DB CHECK + partial unique |
| Self-trading prevention | Service + integration test |
| Vehicle capacity ≥ cargo, vehicle ownership | Service under lock |
| Status transitions and derived listing status | Service CAS + history + recalculation |
| Immutability of confirmed prices | Service rules + integration tests (D-17) |
| OTP plaintext never stored/logged/cached | Service + code review + tests |
| Reservation not outliving offer/sale-by | Service with DB timestamps |
| Location access by participants | Service authorization |

## 8. Migration plan (Flyway)

Naming: `V<module>_<seq>__<description>.sql`, e.g. `V02_01__users_and_roles.sql`,
`V06_02__produce_listings.sql`, `V09_01__inventory_reservations.sql`.

Rules:
- Migrations are forward-only and idempotency-safe in CI/dev (never edited after being applied anywhere).
- Demo/seed data is never mixed into structural migrations: it is seeded by the explicit demo-profile seeder (D-07).
- In M13, `btree_gist` availability and permissions are verified first (D-15); the extension is created only if available, otherwise the blocker is documented and the locked conflict-check fallback is used.
- Hibernate runs with `ddl-auto: validate`; any mismatch fails the build.

## 9. Accepted database decisions

All previously open database items are resolved in `docs/DECISIONS.md §2`: D-07
(demo-profile seeding), D-09 (strict comparability), D-15 (verify `btree_gist`),
D-16 (BIGINT identity PKs), D-17 (service-enforced immutability), D-18 (normalized
operating areas).
