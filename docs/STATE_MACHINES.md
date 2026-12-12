# STATE_MACHINES.md — AgriConnentor

Status: **P00-R1 corrections applied**
Last updated: 2026-12-11

Every stateful aggregate has an explicit transition table. The backend rejects any
transition not listed here (`INVALID_STATUS_TRANSITION`, HTTP 409). Clients never send
raw target statuses; they call command endpoints.

Legend: **actor** = who may trigger; **guard** = preconditions checked in the service
transaction; **effects** = side effects in the same transaction.

---

## 1. User account

States: `ACTIVE`, `LOCKED`, `DISABLED`.

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | register | ACTIVE | Self / admin seeder | Unique email; role set exactly one of {SELLER}, {BUYER}, {SELLER,BUYER}, {TRANSPORTER} |
| ACTIVE | admin lock / repeated failed logins | LOCKED | Admin / system | Login rate limit |
| LOCKED | admin unlock | ACTIVE | Admin | |
| ACTIVE | admin disable / self-request | DISABLED | Admin | Sessions invalidated |
| DISABLED | admin enable | ACTIVE | Admin | |

Administrators are provisioned explicitly (D-19): never through public registration.

## 2. Produce listing

States: `DRAFT`, `PUBLISHED`, `PAUSED`, `PARTIALLY_SOLD`, `SOLD_OUT`, `EXPIRED`, `CLOSED`.

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | create draft | DRAFT | Seller | Owner |
| DRAFT | publish | PUBLISHED | Seller | Required fields valid, available > 0 |
| PUBLISHED / PARTIALLY_SOLD | pause | PAUSED | Seller | New offers/reservations rejected from now on |
| PAUSED | publish | PUBLISHED | Seller | |
| PUBLISHED / PARTIALLY_SOLD | reserve (shortlist) | (unchanged) | System | available→reserved; **status never becomes SOLD_OUT merely because all stock is reserved** |
| PUBLISHED / PARTIALLY_SOLD | reservation released/expired | (unchanged or recalculated) | System | reserved→available; status recalculated |
| PUBLISHED / PARTIALLY_SOLD | order confirmed | PARTIALLY_SOLD or SOLD_OUT | System | reserved→committed; recalculated from quantities |
| PARTIALLY_SOLD | further sale or stock change | PARTIALLY_SOLD / SOLD_OUT | System | |
| PUBLISHED / PAUSED / PARTIALLY_SOLD | close | CLOSED | Seller | No active reservations without resolution |
| PUBLISHED / PARTIALLY_SOLD | sale-by deadline passed | EXPIRED (when no active reservations) | System job | New offers/reservations stop; existing reservations resolve/expire; confirmed orders unaffected |

**Eligibility rules (authoritative):**
- New offers and reservations are accepted only when the listing is `PUBLISHED` or
  `PARTIALLY_SOLD`, is before its sale-by deadline, and has sufficient available stock.
- `PAUSED` rejects new offers and reservations.
- Status is **derived and recalculated** after every inventory mutation:
  - `SOLD_OUT` only when no sellable stock remains (`available = 0 AND reserved = 0`,
    i.e. committed + unavailable = total).
  - `PARTIALLY_SOLD` when some quantity is committed but sellable/reservable stock
    remains (or is temporarily fully reserved).
  - Temporarily fully reserved stock is displayed as "fully reserved", never as
    permanently sold out.
- After the sale-by deadline: existing confirmed orders remain valid; unconfirmed
  reservations must be resolved or expire (D-11).

## 3. Offer

States: `SUBMITTED`, `RESERVED`, `ACCEPTED_FOR_AGREEMENT`, `CONVERTED`, `DECLINED`,
`EXPIRED`, `WITHDRAWN`.

There is **no non-reserving "shortlisted" state**: a farmer shortlist always creates an
actual `ACTIVE` inventory reservation. (The earlier `SHORTLISTED` state was removed in
P00-R1.)

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | submit | SUBMITTED | Buyer | Listing in PUBLISHED/PARTIALLY_SOLD, before sale-by, not own listing, expiry in future, qty ≥ min purchase quantity, **no other active offer by this buyer on this listing** (D-02) |
| SUBMITTED | withdraw | WITHDRAWN | Buyer (owner) | No reservation exists |
| SUBMITTED | decline | DECLINED | Seller (listing owner) | |
| SUBMITTED | expire | EXPIRED | System job | `expires_at < now` |
| SUBMITTED | shortlist (full requested qty) | RESERVED | Seller | available ≥ requested under listing lock; creates ACTIVE reservation (`allocation_approval = NOT_REQUIRED`) |
| SUBMITTED | shortlist (partial qty) | RESERVED | Seller | revised qty ≥ min purchase quantity; creates ACTIVE reservation (`allocation_approval = PENDING_BUYER`); **buyer must agree** (D-03) |
| RESERVED | buyer approves partial allocation | RESERVED | Buyer | `allocation_approval` → APPROVED |
| RESERVED | buyer rejects partial allocation | DECLINED | Buyer | Reservation → RELEASED (quantities restored) |
| RESERVED | start agreement | ACCEPTED_FOR_AGREEMENT | Seller | `allocation_approval ∈ {NOT_REQUIRED, APPROVED}`; exactly one agreement per offer |
| RESERVED | reservation expires | EXPIRED | System job / effective expiry | Reservation → EXPIRED; stock restored |
| ACCEPTED_FOR_AGREEMENT | order confirmed | CONVERTED | System | Agreement CONFIRMED |
| ACCEPTED_FOR_AGREEMENT | agreement rejected/cancelled/expired | DECLINED | System | Reservation released |

A reservation never outlives its offer: effective reservation expiry is
`min(expires_at, offer.expires_at, end of listing sale-by date)` (D-02).

## 4. Inventory reservation

States: `ACTIVE`, `CONSUMED`, `RELEASED`, `EXPIRED`.
Allocation approval: `NOT_REQUIRED`, `PENDING_BUYER`, `APPROVED`, `REJECTED`.

| From | Event | To | Guard / effects |
|---|---|---|---|
| (new) | shortlist | ACTIVE | available ≥ quantity; listing row locked; reserved += q; available -= q |
| ACTIVE | buyer approves | ACTIVE (approved) | PENDING_BUYER → APPROVED |
| ACTIVE | buyer rejects | RELEASED | PENDING_BUYER → REJECTED; reserved -= q; available += q |
| ACTIVE | order confirmed | CONSUMED | reserved -= q; committed += q |
| ACTIVE | agreement cancelled/rejected/expired | RELEASED | reserved -= q; available += q |
| ACTIVE | effective expiry passed | EXPIRED | Same release effect, idempotent |

Every transition is a single-shot compare-and-set and is **idempotent**: quantities are
restored exactly once, and the listing status is recalculated afterwards.

## 5. Agreement

States: `DRAFT`, `AWAITING_CONFIRMATION`, `CONFIRMED`, `REJECTED`, `EXPIRED`, `CANCELLED`.

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | create from RESERVED offer | DRAFT | Seller | Reservation ACTIVE and unexpired; agreement_version = 1; revision 1 recorded |
| DRAFT | submit terms | AWAITING_CONFIRMATION | Either party | Required terms valid |
| AWAITING_CONFIRMATION | edit terms | AWAITING_CONFIRMATION | Either party | agreement_version += 1; **new revision row**; previous confirmations become stale (retained) |
| AWAITING_CONFIRMATION | both parties confirm same version | CONFIRMED | System | See confirmation preconditions below → commit inventory + create exactly one order atomically |
| AWAITING_CONFIRMATION | reject | REJECTED | Either party | Reservation released |
| AWAITING_CONFIRMATION / DRAFT | cancel | CANCELLED | Either party | Reservation released |
| AWAITING_CONFIRMATION | expiry without full confirmation | EXPIRED | System job | Reservation released |

**Final confirmation preconditions (all checked under lock):**
1. Caller is the authorized seller or buyer of the agreement.
2. `request.agreementVersion == agreement.agreementVersion` (no stale confirmation).
3. The agreement reservation is `ACTIVE` and **unexpired according to the database
   clock** (`expires_at > now()`), even if the expiry job has not run yet. An expired
   reservation is marked `EXPIRED` in the same transaction and the confirmation fails.
4. `request.allocatedQuantity` is valid: > 0, ≥ listing minimum purchase quantity,
   ≤ reservation quantity, and consistent with the current agreement revision.
5. Listing is not `PAUSED`/`CLOSED`, offer is `ACCEPTED_FOR_AGREEMENT`, agreement is
   `AWAITING_CONFIRMATION`.
6. Both independent confirmations exist for the **current** version (one from each
   party, distinct users).

**Effects (one transaction):** reservation → CONSUMED (reserved→committed, listing
status recalculated), order inserted exactly once (unique agreement_id + idempotency
key), offer → CONVERTED, agreement → CONFIRMED, audit event.

**Lock acquisition order (global rule):**
`agreement → inventory_reservation → produce_listing → order`.
Any workflow touching several of these acquires locks in this order. Reservation
expiry (which may update the agreement) resolves and locks the agreement first when one
exists; a reservation without an agreement locks starting at the reservation. This
prevents deadlocks between confirmation, expiry and quantity changes.

**Revisions:** every agreement version stores its full terms in `agreement_revisions`
(quantity, unit price, unit, delivery date/address, notes, revised by/at), so previously
confirmed terms remain auditable even after edits.

## 6. OTP challenge

Stages: `TRANSPORTER_ASSIGNMENT`, `PICKUP`, `DELIVERY`.
Derived states: `ACTIVE`, `CONSUMED`, `EXPIRED`, `LOCKED_OUT`.

**Issuer/verifier matrix (D-06, authoritative in every document):**

| Stage | Issuer (authorized) | Verifier/entrant (authorized) | Unlocks |
|---|---|---|---|
| `TRANSPORTER_ASSIGNMENT` | Seller (order owner) | Assigned transporter | Assignment PROPOSED → ACCEPTED; shipment PENDING → ASSIGNED |
| `PICKUP` | Seller | Assigned transporter | Shipment ASSIGNED → PICKED_UP |
| `DELIVERY` | Buyer | Assigned transporter | Shipment IN_TRANSIT → DELIVERED; order → DELIVERED |

| From | Event | To | Guard / effects |
|---|---|---|---|
| (new) | issue | ACTIVE | Authorized issuer; rate-limited; no other ACTIVE challenge for shipment+stage; CSPRNG code; HMAC + stored nonce; expiry set; plaintext returned **once** to the issuer |
| ACTIVE | verify correct code by authorized verifier | CONSUMED | attempts+1 atomically; consumed_at set; single use |
| ACTIVE | verify wrong code | ACTIVE or LOCKED_OUT | attempts+1 (**persisted even though the HTTP response is an error**); max → LOCKED_OUT |
| ACTIVE | expires_at passed | EXPIRED | Reissue allowed afterwards |
| ACTIVE | reissue / assignment cancelled / shipment cancelled | invalidated | Old challenge can never be verified |

Rules:
- Only a hash is stored; the plaintext is returned once to the issuer over the
  authenticated connection and never again.
- Verification endpoints never return plaintext.
- No plaintext OTP in logs, audit events or idempotency response caches.
- The HMAC input includes a stored random nonce (challenge-binding input), so the digest
  is reproducible only with the stored nonce and secret.
- Wrong-code attempt counters are committed in a separate transaction
  (`REQUIRES_NEW`) before the error response, so failed attempts persist.
- A challenge is bound to its shipment and stage; verifying one stage can never unlock
  another (the stage is part of the lookup and the HMAC input).
- Issuance is rate-limited per user and shipment.

## 7. Transport assignment

States: `PROPOSED`, `ACCEPTED`, `REJECTED`, `CANCELLED`, `COMPLETED`.

**Multiple historical attempts per order are allowed; at most one is active
(`PROPOSED` or `ACCEPTED`) at a time.** Rejection/cancellation preserves history and
allows reassignment.

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | seller records terms | PROPOSED | Seller (order owner) | Order CONFIRMED; **vehicle owned by this transporter**; normalized capacity ≥ cargo quantity; schedule valid; no overlapping active vehicle window; shipment created (PENDING); assignment OTP issued |
| PROPOSED | transporter accepts with OTP | ACCEPTED | Assigned transporter | Stage 1 OTP consumed under lock; shipment → ASSIGNED; order → TRANSPORT_ASSIGNED |
| PROPOSED | transporter rejects | REJECTED | Assigned transporter | OTP invalidated; shipment → CANCELLED; seller may propose another transporter |
| PROPOSED | seller cancels | CANCELLED | Seller | OTP invalidated; shipment → CANCELLED |
| ACCEPTED | pickup verified | (unchanged) | System | Shipment → PICKED_UP |
| ACCEPTED | shipment delivered | COMPLETED | System | Order delivery done |

**Reassignment before pickup:** allowed after a REJECTED/CANCELLED assignment (shipment
CANCELLED). The new attempt must pass vehicle availability again. **After pickup**, any
change is a post-pickup exception requiring documented resolution (D-05), never a
silent reassignment.

**Vehicle scheduling:** the overlap exclusion constraint covers estimated windows of
active assignments. A delayed earlier delivery can exceed its estimated window, so:
- A vehicle is unavailable from `expected_pickup_at` to
  `GREATEST(expected_delivery_at, now() + configured grace)` of every active assignment.
- A transporter reporting a delay must extend the active assignment's window (with
  reason) before a new overlapping assignment can be created.
- New proposals are rejected while any active assignment for that vehicle has an
  unextended overdue estimated delivery.

**Buyer-paid freight:** if `payerParty = BUYER`, the buyer must explicitly approve the
agreed amount before the freight financial obligation is created (M17). Without
approval the assignment may proceed physically, but no buyer freight obligation exists.

## 8. Shipment

States: `PENDING`, `ASSIGNED`, `PICKED_UP`, `IN_TRANSIT`, `DELIVERED`, `CANCELLED`.

**One successfully fulfilled shipment per order in the MVP.** Historical cancelled
shipments may exist from failed assignment attempts (partial unique index on order_id
where status ≠ CANCELLED).

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | transport assignment proposed | PENDING | System | Same transaction as the assignment; tracking not yet authorized |
| PENDING | transport accepted | ASSIGNED | System | Tracking authorized only after pickup |
| ASSIGNED | pickup OTP verified | PICKED_UP | Assigned transporter (entrant) | Stage PICKUP consumed; `picked_up_at`; location sharing allowed from here (D-14) |
| PICKED_UP | transporter starts transit | IN_TRANSIT | Assigned transporter | Optional explicit step (could merge with PICKED_UP) |
| IN_TRANSIT | delivery OTP verified | DELIVERED | Assigned transporter (entrant) | Stage DELIVERY consumed; `delivered_at`; tracking ends; order → DELIVERED |
| PENDING / ASSIGNED / PICKED_UP / IN_TRANSIT | cancel | CANCELLED | Seller/Admin per policy | Tracking ends; OTPs invalidated |

Location sharing is permitted only when shipment ∈ {PICKED_UP, IN_TRANSIT} (D-14)
and stops immediately on DELIVERED/CANCELLED.

## 9. Order

States: `CONFIRMED`, `TRANSPORT_PENDING`, `TRANSPORT_ASSIGNED`, `IN_TRANSIT`,
`DELIVERED`, `COMPLETED`, `CANCELLED`.

| From | Event | To | Actor | Guard / effects |
|---|---|---|---|---|
| (new) | both parties confirm agreement | CONFIRMED | System | Exactly once; reservation CONSUMED; atomic with confirmation (M10) |
| CONFIRMED | transport assignment proposed | TRANSPORT_PENDING | Seller | |
| TRANSPORT_PENDING | transporter accepts | TRANSPORT_ASSIGNED | System | Shipment ASSIGNED |
| TRANSPORT_ASSIGNED | pickup verified | IN_TRANSIT | System | Shipment PICKED_UP/IN_TRANSIT |
| IN_TRANSIT | delivery verified | DELIVERED | System | Shipment DELIVERED |
| DELIVERED | completion (all obligations settled or explicitly closed) | COMPLETED | System/Admin | |
| CONFIRMED / TRANSPORT_PENDING / TRANSPORT_ASSIGNED | pre-pickup cancel | CANCELLED | Mutual consent or admin exception (D-05) | Transport cancelled; obligations cancelled; inventory released only if still sellable |
| PICKED_UP / IN_TRANSIT | post-pickup exception | case by case | Admin documented | Separate resolution; no automatic cancel |

Confirmed order prices never change (market price updates do not touch orders).

## 10. Payment obligation (simulated)

States: `PENDING`, `SIMULATED_PAID`, `CANCELLED`. Owned by M17.

| From | Event | To | Guard |
|---|---|---|---|
| (new) | order confirmed / transport accepted / buyer freight approved | PENDING | One PRODUCE obligation; one TRANSPORT obligation when terms exist |
| PENDING | simulate payment | SIMULATED_PAID | Explicit acknowledgement; `is_simulated = true`; never a real gateway |
| PENDING | order/transport cancelled | CANCELLED | |

M10 and M13 do not require payment services to exist; M17 creates and reconciles
obligations for existing orders and assignments.

## 11. Market data import

States: `RUNNING`, `COMPLETED`, `COMPLETED_WITH_ERRORS`, `FAILED`.

| From | Event | To | Guard |
|---|---|---|---|
| (new) | trigger (schedule/manual) | RUNNING | Optional advisory lock prevents overlap |
| RUNNING | finish, 0 rejected | COMPLETED | Rows inserted or skipped as identical duplicates |
| RUNNING | finish, some rejected | COMPLETED_WITH_ERRORS | Error rows stored |
| RUNNING | unrecoverable error | FAILED | Error summary stored; stale indicator remains |

Duplicate vs correction:
- Same natural key and same price values → **identical duplicate**, skipped and counted.
- Same natural key but different values → **correction**, stored as a new revision row
  that supersedes the previous one (the old row is retained with `superseded_at`).
- A revision can only supersede records from the same source; synthetic demo records
  can never replace official government references.

---

## 12. Transition enforcement rules

- Transitions are implemented as service commands with a compare-and-set update or a
  row lock, never as free-form status updates from DTOs.
- Any transition to a terminal state is idempotent: repeating the command returns the
  current state without side effects.
- Every order/shipment transition is recorded in history where a table exists
  (`order_status_history`); other aggregates keep `updated_at` and audit events.
- The frontend mirrors these tables in TypeScript unions generated or hand-maintained
  from the OpenAPI contract.
