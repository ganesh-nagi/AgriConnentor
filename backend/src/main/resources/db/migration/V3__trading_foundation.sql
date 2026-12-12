CREATE TABLE offers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id BIGINT NOT NULL REFERENCES produce_listings(id) ON DELETE RESTRICT,
    buyer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    requested_quantity NUMERIC(12,3) NOT NULL CHECK (requested_quantity > 0),
    offered_price NUMERIC(14,2) NOT NULL CHECK (offered_price > 0),
    required_delivery_date DATE,
    delivery_info VARCHAR(500),
    expires_at TIMESTAMPTZ NOT NULL,
    status VARCHAR(24) NOT NULL CHECK (status IN ('SUBMITTED','RESERVED','ACCEPTED_FOR_AGREEMENT','DECLINED','EXPIRED','WITHDRAWN','CONVERTED')),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (delivery_info IS NULL OR length(delivery_info) <= 500)
);
CREATE INDEX ix_offers_listing_status ON offers(listing_id,status,created_at);
CREATE INDEX ix_offers_buyer_status ON offers(buyer_id,status,created_at DESC);
CREATE UNIQUE INDEX uq_offer_active_buyer_listing ON offers(listing_id,buyer_id)
    WHERE status IN ('SUBMITTED','RESERVED','ACCEPTED_FOR_AGREEMENT');

CREATE TABLE inventory_reservations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id BIGINT NOT NULL REFERENCES produce_listings(id) ON DELETE RESTRICT,
    offer_id BIGINT NOT NULL REFERENCES offers(id) ON DELETE RESTRICT,
    quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
    allocation_approval VARCHAR(16) NOT NULL DEFAULT 'NOT_REQUIRED'
        CHECK (allocation_approval IN ('NOT_REQUIRED','PENDING_BUYER','APPROVED','REJECTED')),
    status VARCHAR(16) NOT NULL CHECK (status IN ('ACTIVE','CONSUMED','RELEASED','EXPIRED')),
    expires_at TIMESTAMPTZ NOT NULL,
    released_at TIMESTAMPTZ,
    version BIGINT NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX uq_reservation_active_offer ON inventory_reservations(offer_id) WHERE status='ACTIVE';
CREATE INDEX ix_reservations_listing_status ON inventory_reservations(listing_id,status);
CREATE INDEX ix_reservations_expiry ON inventory_reservations(status,expires_at);

CREATE TABLE agreements (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    offer_id BIGINT NOT NULL UNIQUE REFERENCES offers(id) ON DELETE RESTRICT,
    listing_id BIGINT NOT NULL REFERENCES produce_listings(id) ON DELETE RESTRICT,
    seller_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    buyer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    status VARCHAR(24) NOT NULL CHECK (status IN ('DRAFT','AWAITING_CONFIRMATION','CONFIRMED','REJECTED','EXPIRED','CANCELLED')),
    negotiated_quantity NUMERIC(12,3) NOT NULL CHECK (negotiated_quantity > 0),
    negotiated_unit_price NUMERIC(14,2) NOT NULL CHECK (negotiated_unit_price > 0),
    unit VARCHAR(10) NOT NULL,
    delivery_date DATE NOT NULL,
    delivery_address VARCHAR(300) NOT NULL,
    terms_notes TEXT,
    agreement_version INT NOT NULL DEFAULT 1 CHECK (agreement_version >= 1),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_agreements_seller_status ON agreements(seller_id,status,updated_at DESC);
CREATE INDEX ix_agreements_buyer_status ON agreements(buyer_id,status,updated_at DESC);

CREATE TABLE agreement_confirmations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    agreement_id BIGINT NOT NULL REFERENCES agreements(id) ON DELETE RESTRICT,
    agreement_version INT NOT NULL,
    party_role VARCHAR(10) NOT NULL CHECK (party_role IN ('SELLER','BUYER')),
    confirmed_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(agreement_id,agreement_version,party_role)
);
CREATE TABLE agreement_revisions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    agreement_id BIGINT NOT NULL REFERENCES agreements(id) ON DELETE RESTRICT,
    agreement_version INT NOT NULL,
    negotiated_quantity NUMERIC(12,3) NOT NULL CHECK (negotiated_quantity > 0),
    negotiated_unit_price NUMERIC(14,2) NOT NULL CHECK (negotiated_unit_price > 0),
    unit VARCHAR(10) NOT NULL,
    delivery_date DATE NOT NULL,
    delivery_address VARCHAR(300) NOT NULL,
    terms_notes TEXT,
    revised_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    revised_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(agreement_id,agreement_version)
);

CREATE TABLE orders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_number VARCHAR(32) NOT NULL UNIQUE,
    agreement_id BIGINT NOT NULL UNIQUE REFERENCES agreements(id) ON DELETE RESTRICT,
    listing_id BIGINT NOT NULL REFERENCES produce_listings(id) ON DELETE RESTRICT,
    seller_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    buyer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    quantity NUMERIC(12,3) NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(14,2) NOT NULL CHECK (unit_price > 0),
    total_amount NUMERIC(16,2) NOT NULL CHECK (total_amount > 0),
    unit VARCHAR(10) NOT NULL,
    delivery_date DATE NOT NULL,
    delivery_address VARCHAR(300) NOT NULL,
    transport_charge NUMERIC(14,2) CHECK (transport_charge IS NULL OR transport_charge >= 0),
    status VARCHAR(24) NOT NULL CHECK (status IN ('CONFIRMED','TRANSPORT_PENDING','TRANSPORT_ASSIGNED','IN_TRANSIT','DELIVERED','COMPLETED','CANCELLED')),
    confirmed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX ix_orders_seller_status ON orders(seller_id,status,confirmed_at DESC);
CREATE INDEX ix_orders_buyer_status ON orders(buyer_id,status,confirmed_at DESC);
CREATE TABLE order_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    from_status VARCHAR(24),
    to_status VARCHAR(24) NOT NULL,
    changed_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reason VARCHAR(300)
);
CREATE INDEX ix_order_history_order_time ON order_status_history(order_id,changed_at);
CREATE TABLE order_cancel_consents (
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    party_role VARCHAR(10) NOT NULL CHECK (party_role IN ('SELLER','BUYER')),
    consented_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    consented_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY(order_id,party_role)
);
