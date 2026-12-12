# API_CONTRACTS.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

REST API contract for the SPA. These are contracts, not implemented endpoints: every
endpoint is implemented in its module and documented in OpenAPI from M01 onward.

---

## 1. Conventions

- Base path: `/api/v1`
- JSON for all API payloads (`application/json`), camelCase field names; the only
  non-JSON requests are explicitly documented `multipart/form-data` uploads (CSV import,
  listing images). Responses are always JSON.
- Timestamps: ISO-8601 UTC (`2026-12-11T09:30:00Z`); dates `YYYY-MM-DD`.
- Money: decimal strings with exactly two decimals (`"15250.00"`); quantities as decimal
  strings with three decimals (`"500.000"`). The frontend treats both as strings to avoid
  floating-point loss.
- Units: `KG`, `QUINTAL`, `TONNE`, `DOZEN`, `PIECE` (normalized unit codes).
- Pagination: `?page=0&size=20&sort=field,dir` → `PageResponse`.
- Filtering uses explicit query parameters.
- Mutating requests that could duplicate (agreement confirmation, transport acceptance,
  payment simulation) require an `Idempotency-Key` header (UUID v4). Keys are scoped to
  `(user, operation)`; a reused key with a different request hash returns 409
  `IDEMPOTENCY_CONFLICT`. Sensitive responses (OTP plaintext, secrets) are never cached.
- CSRF: state-changing requests carry the CSRF token (`X-XSRF-TOKEN` header with the
  `XSRF-TOKEN` cookie, exact mechanism decided in M01/M02).
- Session: `POST /auth/login` creates the session (session-fixation protection), the
  `JSESSIONID` cookie is `HttpOnly`/`SameSite=Lax` (`Secure` under HTTPS), `GET
  /auth/me` restores the session on page load, `POST /auth/logout` invalidates it, and
  the CSRF token is bootstrapped via `GET /auth/csrf` (or the `XSRF-TOKEN` cookie) and
  refreshed after login/logout.

## 2. Common envelopes

**PageResponse**

```json
{
  "content": [ ... ],
  "page": 0,
  "size": 20,
  "totalElements": 137,
  "totalPages": 7,
  "first": true,
  "last": false
}
```

## 3. Error format

RFC 7807-style problem details with a stable code:

```json
{
  "type": "https://agriconnentor.local/errors/insufficient-stock",
  "title": "Insufficient available stock",
  "status": 409,
  "code": "INVENTORY_INSUFFICIENT",
  "detail": "Requested 500.000 KG but only 320.000 KG is available.",
  "instance": "/api/v1/offers/42/shortlist",
  "fieldErrors": [ { "field": "requestedQuantity", "message": "..." } ],
  "correlationId": "..."
}
```

| HTTP | Code (examples) | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Bean validation / malformed input |
| 401 | `AUTHENTICATION_REQUIRED` | No or invalid session |
| 403 | `ACCESS_DENIED`, `OWNERSHIP_DENIED`, `SELF_TRADING_FORBIDDEN` | Authenticated but not allowed |
| 404 | `RESOURCE_NOT_FOUND` | Missing or intentionally hidden resource |
| 409 | `INVENTORY_INSUFFICIENT`, `AGREEMENT_VERSION_CONFLICT`, `AGREEMENT_VERSION_STALE`, `RESERVATION_EXPIRED`, `OFFER_NOT_RESERVABLE`, `VEHICLE_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `INVALID_STATUS_TRANSITION` | Business conflict |
| 422 | `PRICE_NOT_COMPARABLE`, `OTP_INVALID`, `OTP_EXPIRED`, `OTP_ATTEMPTS_EXCEEDED` | Semantically invalid |
| 429 | `RATE_LIMITED` | Login/OTP throttling |
| 500 | `INTERNAL_ERROR` | Never exposes stack traces |

Rules: no entity leakage in errors; every error logged server-side with a correlation
ID; frontend maps `code` to user messages.

## 4. Authentication and session (M02)

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/auth/register` | Create account (`email`, `password`, `fullName`, `phone?`, `accountType` ∈ {SELLER, BUYER, SELLER_BUYER, TRANSPORTER}, profile basics). Any other role combination, and ADMIN, is rejected with 400 `INVALID_ROLE_CONFIGURATION`. |
| POST | `/api/v1/auth/login` | Start session (rotates session id). |
| POST | `/api/v1/auth/logout` | End session. |
| GET | `/api/v1/auth/me` | Current user, roles, permissions, profile summary. |
| GET | `/api/v1/auth/csrf` | Issue/obtain CSRF token. |
| POST | `/api/v1/auth/password-change` | Change password (current password required; ≤ 72 bytes for BCrypt). |

## 5. Users and profiles (M02, M03)

| Method | Path | Description |
|---|---|---|
| GET/PATCH | `/api/v1/profile` | Own profile (name, phone, address, district, state, pincode, coordinates). |
| GET | `/api/v1/profile/crop-preferences` | Buyer’s saved canonical crop preferences. |
| PUT | `/api/v1/profile/crop-preferences` | Replace own crop preference list. |
| GET | `/api/v1/dashboard/seller` | Seller dashboard aggregate. |
| GET | `/api/v1/dashboard/buyer` | Buyer dashboard aggregate. |
| GET | `/api/v1/dashboard/both` | Combined dashboard. |
| GET | `/api/v1/dashboard/transporter` | Transporter dashboard aggregate. |

Admin (M16): `GET /api/v1/admin/users`, `PATCH /api/v1/admin/users/{id}/status`.

## 6. Market data (M04, M05)

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/commodities` | Commodity catalog. |
| GET | `/api/v1/market-prices` | Filter by commodity, state, district, market, variety, grade, date range; paginated. |
| GET | `/api/v1/market-prices/{id}` | One record with source label. |
| GET | `/api/v1/market-prices/comparison?listingId=` | Comparable government reference for a listing (comparable rules). |
| GET | `/api/v1/market-prices/history?commodityId=&state=&district=` | Historical series for charts. |
| GET | `/api/v1/market-prices/staleness` | Per commodity/region stale indicators. |
| GET | `/api/v1/market-prices/alerts` | Farmer price alerts (seller). |
| POST | `/api/v1/market-prices/alerts/{id}/acknowledge` | Acknowledge alert. |
| POST | `/api/v1/admin/market-data/imports/csv` | Admin CSV upload (multipart). |
| POST | `/api/v1/admin/market-data/imports/api-sync` | Trigger government sync (admin, if configured). |
| GET | `/api/v1/admin/market-data/imports` | Import history. |
| GET | `/api/v1/admin/market-data/imports/{id}` | Import report with errors. |
| POST | `/api/v1/admin/market-data/demo-data` | Load clearly labelled synthetic demo data. |

All market data responses include `source: { "code": "AGMARKNET_API" | "CSV_UPLOAD" | "SYNTHETIC_DEMO", "displayName": "...", "synthetic": true|false }`. The UI must render a visible source label and a "demonstration data" badge when `synthetic = true`.

## 7. Produce listings and marketplace (M06, M07)

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/listings` | Create listing (draft or publish). |
| GET | `/api/v1/listings/mine` | Seller's listings. |
| GET | `/api/v1/listings/{id}` | Listing detail (owner sees all; others see published only). |
| PUT | `/api/v1/listings/{id}` | Update listing (owner; price/quantity rules). |
| POST | `/api/v1/listings/{id}/publish` | Publish. |
| POST | `/api/v1/listings/{id}/pause` | Pause. |
| POST | `/api/v1/listings/{id}/close` | Close. |
| POST | `/api/v1/listings/{id}/images` | Upload images (multipart). |
| DELETE | `/api/v1/listings/{id}/images/{imageId}` | Remove image. |
| GET | `/api/v1/marketplace` | Discovery with filters (commodity, grade, state, min/max price, min quantity, availability date, urgency) and sorting. |
| GET | `/api/v1/marketplace/{listingId}` | Authenticated listing view (no reserved/committed details beyond availability). |

## 8. Offers and reservations (M08, M09)

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/listings/{listingId}/offers` | Buyer submits offer. |
| GET | `/api/v1/listings/{listingId}/offers` | Seller views offers for own listing (with comparison metrics). |
| GET | `/api/v1/offers/mine` | Buyer's offers. |
| POST | `/api/v1/offers/{id}/withdraw` | Buyer withdraws before shortlist. |
| POST | `/api/v1/offers/{id}/shortlist` | Seller shortlists → **always creates an ACTIVE reservation** (409 `INVENTORY_INSUFFICIENT` if not enough stock). Body: `requestedQuantity` (may be a partial allocation ≥ min purchase quantity → `allocationApproval = PENDING_BUYER`). |
| POST | `/api/v1/reservations/{id}/allocation/approve` | Buyer approves a partial allocation (required before an agreement can start). |
| POST | `/api/v1/reservations/{id}/allocation/reject` | Buyer rejects a partial allocation → reservation released. |
| POST | `/api/v1/offers/{id}/decline` | Seller declines. |
| GET | `/api/v1/listings/{listingId}/offer-recommendation` | Deterministic combination suggestion (does not mutate). |
| GET | `/api/v1/reservations/mine` | Reservations relevant to the user. |
| POST | `/api/v1/reservations/{id}/release` | Release (seller or expiry path; idempotent). |

## 9. Agreements and orders (M10, M11)

| Method | Path | Description |
|---|---|---|
| POST | `/api/v1/offers/{id}/agreements` | Start negotiation from a reserved offer (draft v1). |
| GET | `/api/v1/agreements/{id}` | Agreement with version and confirmation state. |
| GET | `/api/v1/agreements/mine` | Agreements for current user. |
| PUT | `/api/v1/agreements/{id}` | Edit terms (increments version, invalidates confirmations). |
| POST | `/api/v1/agreements/{id}/confirm` | Body: `agreementVersion` (must equal the current version), `allocatedQuantity`. Party confirms current version (idempotent). Rejects with 409 `AGREEMENT_VERSION_STALE` or `RESERVATION_EXPIRED` when preconditions fail. |
| POST | `/api/v1/agreements/{id}/reject` | Party rejects. |
| POST | `/api/v1/agreements/{id}/cancel` | Cancel by either party before confirmation. |
| GET | `/api/v1/agreements/{id}/revisions` | Full term history per agreement version. |
| GET | `/api/v1/orders` | Orders for current user (role-filtered). |
| GET | `/api/v1/orders/{id}` | Order detail with history. |
| POST | `/api/v1/orders/{id}/cancel` | Pre-pickup cancel requires mutual consent or admin exception (D-05). |
| GET | `/api/v1/orders/{id}/history` | Status history. |

The second confirmation commits inventory and creates the order **atomically in M10**;
M11 completes order management. Order creation is a side effect; there is no public
`POST /orders` endpoint.

## 10. Transportation and shipment (M12, M13, M14, M15)

| Method | Path | Description |
|---|---|---|
| GET/PUT | `/api/v1/transporter/profile` | Transporter profile (M12). |
| GET/POST | `/api/v1/transporter/vehicles` | List/add vehicles. |
| PUT/DELETE | `/api/v1/transporter/vehicles/{id}` | Update/deactivate vehicle. |
| GET | `/api/v1/transporters/search` | Seller searches transporters (area, capacity, availability). |
| POST | `/api/v1/orders/{id}/transport-assignment` | Seller records terms (transporter, owned vehicle, cargo, pickup/destination addresses + coordinates, times, charge, payer). Reassignment allowed only before pickup. |
| GET | `/api/v1/orders/{id}/transport-assignments` | All assignment attempts for the order (active + history). |
| GET | `/api/v1/transport-assignments/{id}` | Assignment detail. |
| POST | `/api/v1/transport-assignments/{id}/accept` | Assigned transporter accepts with the assignment OTP (stage `TRANSPORTER_ASSIGNMENT`). |
| POST | `/api/v1/transport-assignments/{id}/reject` | Assigned transporter rejects. |
| POST | `/api/v1/transport-assignments/{id}/delay` | Transporter reports a delay, extending the vehicle window with a reason. |
| POST | `/api/v1/transport-assignments/{id}/buyer-freight-approval` | Buyer explicitly approves the freight amount when `payerParty = BUYER`. |
| GET | `/api/v1/shipments/{id}` | Shipment detail with pickup/destination coordinates (participants only). |
| POST | `/api/v1/shipments/{id}/otp/issue` | Body: `stage`. Authorized issuer (seller: assignment/pickup; buyer: delivery). Returns the OTP plaintext **once**. |
| POST | `/api/v1/shipments/{id}/otp/verify` | Body: `stage`, `code`. Authorized entrant (assigned transporter). Never returns the code. |
| POST | `/api/v1/shipments/{id}/locations` | Assigned transporter submits a real location ping (only while tracking is authorized). |
| GET | `/api/v1/shipments/{id}/locations` | Participants poll latest positions (with source REAL/SIMULATED, stale flag). |
| POST | `/api/v1/shipments/{id}/simulate-location` | Demo-profile-only simulated ping (`source = SIMULATED`). |

OTP rules: the issue endpoint returns the code once to the authorized issuer over the
authenticated connection; verification never returns it; no plaintext is stored in logs,
audit events or idempotency caches. Actor pairs per stage are defined in
`STATE_MACHINES.md §6` (D-06).

## 11. Notifications and admin (M16)

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/notifications` | Current user's notifications. |
| POST | `/api/v1/notifications/{id}/read` | Mark read. |
| POST | `/api/v1/notifications/read-all` | Mark all read. |
| GET | `/api/v1/admin/market-data/imports` | Import reports. |
| GET | `/api/v1/admin/audit-events` | Audit trail (filters). |
| GET | `/api/v1/admin/health-summary` | Application/database/import health. |

## 12. Finance (M17)

| Method | Path | Description |
|---|---|---|
| GET | `/api/v1/orders/{id}/financial-summary` | Produce obligation, freight obligation, totals. |
| GET | `/api/v1/finance/obligations` | Obligations for current user. |
| POST | `/api/v1/payment-obligations/{id}/simulate-payment` | Simulated payment (requires explicit acknowledgement flag). |

M17 owns obligation creation and reconciliation for existing orders and transport
assignments; M10/M13 do not depend on payment services. A buyer-paid freight obligation
exists only after the buyer approves the amount. Response includes `"simulated": true`
and the UI must display "SIMULATED PAYMENT — no real money moved".

## 13. Health and diagnostics

| Method | Path | Access |
|---|---|---|
| GET | `/actuator/health` | Public (liveness/readiness, no details) |
| GET | `/actuator/health/db` or detailed health | Authenticated admin only |
| GET | `/actuator/metrics` | Admin only |
| GET | `/v3/api-docs`, `/swagger-ui` | Dev profile only or admin |

## 14. Authorization summary per endpoint group

| Group | Anonymous | Seller | Buyer | Both | Transporter | Admin |
|---|---|---|---|---|---|---|
| auth/register/login | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| marketplace browse | ❌ | ✅ | ✅ | ✅ | ✅ (read-only) | ✅ |
| listings create | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ |
| offers create | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ |
| shortlist | ❌ | owner | ❌ | owner | ❌ | ❌ |
| agreements | ❌ | party | party | party | ❌ | ❌ |
| transporter endpoints | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ |
| shipment location | ❌ | party | party | party | assigned | ❌ |
| admin | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |

## 15. API design rules

- No JPA entity is serialized; request/response DTOs are explicit records.
- Enum values are the stable strings defined in `STATE_MACHINES.md`.
- Status changes are command endpoints (`/publish`, `/shortlist`, `/confirm`), never
  arbitrary `PATCH status`.
- Bulk/list endpoints are always paginated and bounded (`size` max 100).
- Optimistic-locking conflicts return 409 `VERSION_CONFLICT` with the expected/actual
  versions.
- All endpoints under `/api/v1` are versioned; breaking changes create `/api/v2`.
