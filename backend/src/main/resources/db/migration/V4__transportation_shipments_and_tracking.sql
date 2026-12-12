CREATE TABLE transporter_operating_areas (
    transporter_user_id BIGINT NOT NULL REFERENCES transporter_profiles(user_id) ON DELETE RESTRICT,
    state VARCHAR(80) NOT NULL,
    district VARCHAR(80) NOT NULL,
    PRIMARY KEY (transporter_user_id, state, district)
);

CREATE TABLE vehicles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transporter_user_id BIGINT NOT NULL REFERENCES transporter_profiles(user_id) ON DELETE RESTRICT,
    vehicle_type VARCHAR(30) NOT NULL CHECK (vehicle_type IN ('PICKUP','VAN','MINI_TRUCK','TRUCK','TRACTOR_TRAILER','OTHER')),
    registration_number VARCHAR(20) NOT NULL UNIQUE,
    capacity_quantity NUMERIC(12,3) NOT NULL CHECK (capacity_quantity > 0),
    capacity_unit VARCHAR(10) NOT NULL CHECK (capacity_unit IN ('KG','QUINTAL','TONNE')),
    capacity_kg NUMERIC(15,3) GENERATED ALWAYS AS (
      capacity_quantity * CASE capacity_unit WHEN 'KG' THEN 1 WHEN 'QUINTAL' THEN 100 WHEN 'TONNE' THEN 1000 END
    ) STORED,
    availability_status VARCHAR(16) NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE','UNAVAILABLE')),
    details VARCHAR(300),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0,
    CHECK (registration_number ~ '^[A-Z]{2}[ -]?[0-9]{1,2}[ -]?[A-Z]{1,3}[ -]?[0-9]{4}$')
);
CREATE INDEX ix_vehicles_transporter_active ON vehicles(transporter_user_id, active, availability_status);

CREATE TABLE transport_assignments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    transporter_user_id BIGINT NOT NULL REFERENCES transporter_profiles(user_id) ON DELETE RESTRICT,
    vehicle_id BIGINT NOT NULL REFERENCES vehicles(id) ON DELETE RESTRICT,
    cargo_quantity NUMERIC(12,3) NOT NULL CHECK (cargo_quantity > 0),
    unit VARCHAR(10) NOT NULL CHECK (unit IN ('KG','QUINTAL','TONNE')),
    pickup_address VARCHAR(300) NOT NULL,
    delivery_address VARCHAR(300) NOT NULL,
    pickup_latitude NUMERIC(9,6),
    pickup_longitude NUMERIC(9,6),
    delivery_latitude NUMERIC(9,6),
    delivery_longitude NUMERIC(9,6),
    expected_pickup_at TIMESTAMPTZ NOT NULL,
    expected_delivery_at TIMESTAMPTZ NOT NULL,
    delay_extended_until TIMESTAMPTZ,
    delay_reason VARCHAR(300),
    agreed_charge NUMERIC(14,2) NOT NULL CHECK (agreed_charge >= 0),
    payer_party VARCHAR(10) NOT NULL CHECK (payer_party IN ('SELLER','BUYER')),
    buyer_freight_approved_at TIMESTAMPTZ,
    status VARCHAR(24) NOT NULL CHECK (status IN ('PROPOSED','ACCEPTED','REJECTED','CANCELLED','COMPLETED')),
    accepted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0,
    CHECK (expected_delivery_at > expected_pickup_at),
    CHECK (pickup_latitude IS NULL OR pickup_latitude BETWEEN -90 AND 90),
    CHECK (pickup_longitude IS NULL OR pickup_longitude BETWEEN -180 AND 180),
    CHECK (delivery_latitude IS NULL OR delivery_latitude BETWEEN -90 AND 90),
    CHECK (delivery_longitude IS NULL OR delivery_longitude BETWEEN -180 AND 180),
    CHECK ((pickup_latitude IS NULL) = (pickup_longitude IS NULL)),
    CHECK ((delivery_latitude IS NULL) = (delivery_longitude IS NULL)),
    CHECK (delay_extended_until IS NULL OR delay_extended_until > expected_pickup_at)
);
CREATE UNIQUE INDEX uq_transport_assignment_active_order ON transport_assignments(order_id)
  WHERE status IN ('PROPOSED','ACCEPTED');
CREATE INDEX ix_transport_assignments_transporter_status ON transport_assignments(transporter_user_id,status);
CREATE INDEX ix_transport_assignments_vehicle_status ON transport_assignments(vehicle_id,status);
CREATE INDEX ix_transport_assignments_order ON transport_assignments(order_id,created_at DESC);

CREATE TABLE shipments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transport_assignment_id BIGINT NOT NULL UNIQUE REFERENCES transport_assignments(id) ON DELETE RESTRICT,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    status VARCHAR(16) NOT NULL CHECK (status IN ('PENDING','ASSIGNED','PICKED_UP','IN_TRANSIT','DELIVERED','CANCELLED')),
    pickup_latitude NUMERIC(9,6), pickup_longitude NUMERIC(9,6),
    destination_latitude NUMERIC(9,6), destination_longitude NUMERIC(9,6),
    tracking_started_at TIMESTAMPTZ, tracking_ended_at TIMESTAMPTZ,
    picked_up_at TIMESTAMPTZ, delivered_at TIMESTAMPTZ, cancelled_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0,
    CHECK (pickup_latitude IS NULL OR pickup_latitude BETWEEN -90 AND 90),
    CHECK (pickup_longitude IS NULL OR pickup_longitude BETWEEN -180 AND 180),
    CHECK (destination_latitude IS NULL OR destination_latitude BETWEEN -90 AND 90),
    CHECK (destination_longitude IS NULL OR destination_longitude BETWEEN -180 AND 180),
    CHECK ((pickup_latitude IS NULL) = (pickup_longitude IS NULL)),
    CHECK ((destination_latitude IS NULL) = (destination_longitude IS NULL))
);
CREATE UNIQUE INDEX uq_shipments_fulfilled_order ON shipments(order_id) WHERE status <> 'CANCELLED';
CREATE INDEX ix_shipments_order ON shipments(order_id,created_at DESC);


CREATE TABLE otp_challenges (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id BIGINT NOT NULL REFERENCES shipments(id) ON DELETE RESTRICT,
    stage VARCHAR(30) NOT NULL CHECK (stage IN ('TRANSPORTER_ASSIGNMENT','PICKUP','DELIVERY')),
    otp_hmac CHAR(64) NOT NULL,
    hmac_nonce VARCHAR(64) NOT NULL,
    issued_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    max_attempts INT NOT NULL CHECK (max_attempts > 0),
    attempts INT NOT NULL DEFAULT 0 CHECK (attempts >= 0 AND attempts <= max_attempts),
    status VARCHAR(16) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CONSUMED','EXPIRED','LOCKED_OUT')),
    consumed_at TIMESTAMPTZ,
    consumed_by_user_id BIGINT REFERENCES users(id) ON DELETE RESTRICT,
    version BIGINT NOT NULL DEFAULT 0,
    CHECK (expires_at > issued_at)
);
CREATE UNIQUE INDEX uq_otp_active_shipment_stage ON otp_challenges(shipment_id,stage) WHERE status='ACTIVE';
CREATE INDEX ix_otp_issuer_time ON otp_challenges(issued_by_user_id,shipment_id,issued_at DESC);

CREATE TABLE location_pings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    shipment_id BIGINT NOT NULL REFERENCES shipments(id) ON DELETE RESTRICT,
    source VARCHAR(10) NOT NULL CHECK (source IN ('REAL','SIMULATED')),
    latitude NUMERIC(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude NUMERIC(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    accuracy_m NUMERIC(8,2) CHECK (accuracy_m BETWEEN 0 AND 10000),
    observed_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    recorded_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    UNIQUE (shipment_id,observed_at,latitude,longitude)
);
CREATE INDEX ix_location_pings_current ON location_pings(shipment_id,observed_at DESC,received_at DESC);
