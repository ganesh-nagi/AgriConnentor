# VALIDATION_RULES.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

Field-level and business validation rules. Bean Validation annotations on DTO records are
the first line; service-level rules enforce what depends on database state. The frontend
(Zod) mirrors these for UX only; the backend is authoritative.

---

## 1. General conventions

- Trim strings; reject blank where required.
- Email: RFC-compliant, max 254 chars, stored lowercase.
- Phone: optional; E.164-like Indian format `^\+?[0-9]{10,15}$` (lenient, no strict provider check).
- All money/quantities: positive decimals, max 2 (money) / 3 (quantity) fraction digits.
- Dates: ISO `YYYY-MM-DD`; timestamps ISO UTC.
- Enumerations: exact uppercase strings from `STATE_MACHINES.md`.
- Unknown JSON fields are rejected (`FAIL_ON_UNKNOWN_PROPERTIES` = true) to catch client drift.
- Max page size 100; default 20.

## 2. Authentication and users (M02)

| Field | Rule |
|---|---|
| email | required, unique (case-insensitive), valid format |
| password | required, 10–72 **bytes** (BCrypt limit; count UTF-8 bytes, not characters), must contain letters and digits; not in a small common-password denylist (M02) |
| fullName | required, 2–120 chars |
| accountType | required, exactly one of `SELLER`, `BUYER`, `SELLER_BUYER`, `TRANSPORTER` — any other combination and ADMIN are rejected (`INVALID_ROLE_CONFIGURATION`) |
| accountStatus | never client-settable except by admin endpoint |

Rules: a user must have at least one public role; duplicates prevented by DB unique;
login failures rate-limited; disabled/locked users cannot log in.

## 3. Profiles (M03)

`addressLine` ≤ 300, `district`/`state` required 2–80 chars, `pincode` `^[0-9]{6}$`,
latitude −90..90, longitude −180..180, both present or both absent. Preferred language
from a supported set.

## 4. Produce listings (M06)

| Field | Rule |
|---|---|
| commodityId | required, exists |
| title | required 5–160 |
| variety/grade | required 1–80 |
| totalQuantity | > 0, ≤ 3 decimals, ≤ 1,000,000 |
| minPurchaseQuantity | > 0 and ≤ totalQuantity |
| askingPrice | > 0, ≤ 10,000,000 |
| unit | one of supported unit codes |
| harvestDate | required, not in the future |
| availableFrom | required, ≥ harvestDate (warn if > 30 days ahead) |
| saleByDate | optional, ≥ availableFrom |
| pickupAddress | required ≤ 300 |
| pickupLatitude/Longitude | both or neither; required to publish (needed for distance comparison) |
| images | optional at draft; recommended at publish; ≤ 8 images, each ≤ 5 MB, JPEG/PNG/WebP only |

Publish requires: required fields valid, availableQuantity > 0, seller ACTIVE, and
(saleByDate null or in future).

## 5. Offers (M08)

| Field | Rule |
|---|---|
| listingId | required, PUBLISHED, not expired |
| requestedQuantity | > 0, ≤ available at shortlist time (not at submit time) |
| offeredPrice | > 0 |
| requiredDeliveryDate | optional, ≥ today |
| deliveryInfo | optional ≤ 500 |
| expiresAt | required, future, default 72h (configurable shorter for demos, D-02) |

Rules: buyer ≠ listing seller (SELF_TRADING_FORBIDDEN); no offer unless the listing is
`PUBLISHED` or `PARTIALLY_SOLD`, before its sale-by deadline, and not own listing; at
most one active offer per buyer per listing (D-02); offer does not reserve stock; the
requested quantity must be ≥ the listing's minimum purchase quantity.

## 6. Shortlisting and reservations (M09)

- Seller must own the listing.
- Available quantity ≥ requested quantity (or the partial allocation quantity, which
  must be ≥ the listing minimum purchase quantity) at reservation time, checked under
  row lock.
- Partial allocations require the buyer's agreement before an agreement can start.
- One ACTIVE reservation per offer.
- Reservation expiry: `min(now + 24h, offer.expires_at, end of listing sale_by_date)`
  (D-02); configurable shorter for demos.
- Release is idempotent and reverts quantities exactly once; listing availability and
  status are recalculated afterwards.

## 7. Price comparability (M05)

A government reference price is comparable to a listing only if **all** of:

- same normalized commodity,
- same normalized variety (no silent substitution; only an explicitly mapped equivalent, D-09),
- same grade or explicitly mapped grade (never silently substituted, D-09),
- measurement unit normalized to the same unit (conversion factor recorded),
- relevant market context comparable: same state and district (or an explicitly mapped market), observation date within the staleness window (D-08).

The market reference used for a listing and its comparison context are stored
(`listing_market_references`). If not comparable: `PRICE_NOT_COMPARABLE` (422) and no
numeric comparison is shown. Stale or unavailable comparisons are labelled, never
silently hidden.

Below-market pricing (D-01) is a **warning, not a block**: the platform computes
`askingPrice < comparableModalPrice`, shows the government price and a suggested asking
price. The farmer may still publish any price; the suggestion is never applied
automatically and every asking-price revision is recorded.

## 8. Agreements (M10)

| Field | Rule |
|---|---|
| negotiatedQuantity (allocatedQuantity) | > 0, ≥ listing minimum purchase quantity, ≤ reservation quantity |
| negotiatedUnitPrice | > 0 |
| deliveryDate | ≥ today |
| deliveryAddress | required ≤ 300 |
| termsNotes | optional ≤ 2000 |
| agreementVersion (confirm request) | required, must equal the current agreement version |

Rules: both parties are the offer's buyer/seller; agreement exists only for a RESERVED
offer with approved allocation; edit increments `agreement_version`, records a revision
and invalidates confirmations; confirm is idempotent per party/version; the second valid
confirm commits inventory and creates the order atomically; an expired reservation
(DB clock) can never produce an order.

## 9. Transportation (M13)

| Field | Rule |
|---|---|
| registrationNumber | required, normalized uppercase, unique, pattern `^[A-Z]{2}[ -]?[0-9]{1,2}[ -]?[A-Z]{1,3}[ -]?[0-9]{4}$` (Indian format, lenient) |
| capacityQuantity | > 0 |
| cargoQuantity | > 0 and ≤ vehicle capacity |
| expectedPickupAt | future |
| expectedDeliveryAt | > expectedPickupAt |
| agreedCharge | ≥ 0, 2 decimals |
| payerParty | SELLER or BUYER |

Rules: vehicle must belong to the selected transporter; vehicle is active; transporter not busy overlapping; no overlapping vehicle window (exclusion constraint or locked conflict check); transporter acceptance requires a valid assignment OTP entered by that transporter.

## 10. OTP (M14)

- Code: numeric, configurable length (default 6), generated with `SecureRandom`.
- Stored: HMAC-SHA256(secret, shipmentId|stage|code|stored nonce) hex, never plaintext;
  the nonce is stored so the digest is reproducible.
- Expiry: configurable (default 10 minutes).
- Attempts: configurable (default 5); after max → LOCKED_OUT. Wrong attempts are
  persisted even when the API returns an error.
- Single use: consumed challenge cannot be verified again (replay).
- Binding: shipment + stage; verifying stage A never unlocks stage B.
- Issuer/verifier per D-06: seller issues assignment and pickup OTPs, buyer issues the
  delivery OTP, and the assigned transporter enters each code.
- Rate-limited issuance; invalidation on assignment/shipment cancellation.
- Logs, audit events and idempotency caches must contain only challenge IDs and
  outcomes, never the code.

## 11. GPS location pings (M15)

| Field | Rule |
|---|---|
| latitude | −90..90 |
| longitude | −180..180 |
| accuracyM | 0..10000, optional |
| observedAt | required, not more than 5 min in the future, not older than shipment start |
| source | REAL or SIMULATED (SIMULATED only in explicitly enabled demo mode) |
| shipmentId | tracking authorized only after verified pickup; caller must be the assigned transporter |

Rules: polling only (no WebSocket); only shipment participants can read locations;
stale warning when `now − received_at > configurable threshold` (default 2 minutes);
duplicate pings ignored; out-of-order pings stored but never shown as current position;
pings rejected after DELIVERED/CANCELLED; contact details and exact addresses are only
visible to authorized negotiation/transport participants.

## 12. Market data imports (M04)

Row validation:
- required: state, district, market, commodity, variety, grade, min/max/modal prices,
  unit, observation date.
- numeric prices ≥ 0 and `min <= modal <= max`; reject otherwise.
- observation date not in the future beyond 1 day; not older than a configurable retention window (default 10 years).
- unit must map to a known normalized unit; unknown unit → rejected row with reason.
- identical duplicate natural key with identical values → skipped and counted.
- corrected observation (same natural key, different values) → stored as a revision; the previous record is superseded but retained. Revisions cannot cross sources (synthetic never replaces government).
- original-unit prices and the normalization factor are always preserved; normalized values are derived and used only for comparisons.
- source label must match the import source; synthetic data can never be filed under a government source code.
- official CSV import is the fallback when the government API is unavailable/unconfigured.

## 13. Financial simulations (M17)

- amounts > 0, 2 decimals.
- payment simulation requires `acknowledgeSimulation = true`; stores `is_simulated = true`.
- produce and freight obligations are separate; a BUYER freight obligation requires the buyer's explicit approval of the amount.
- no card/bank fields exist in any DTO by design.
- no endpoint accepts real payment credentials; no real refunds are processed.

## 14. Cross-cutting validation rules

- IDOR prevention: every resource operation resolves the resource then checks ownership/participation; 404 for foreign private resources where existence should be hidden, 403 when the user is known to be allowed to know it exists (policy in M02).
- Optimistic-lock conflicts: 409 `VERSION_CONFLICT`.
- Idempotency: keys scoped to `(user, operation)`; repeated key with different request hash → 409 `IDEMPOTENCY_CONFLICT`; sensitive responses never cached.
- Upload validation: content-type allowlist, magic bytes check, size limit, sanitized filename, stored with generated key.
- Pagination bounds; sort fields allowlisted to prevent query abuse.
