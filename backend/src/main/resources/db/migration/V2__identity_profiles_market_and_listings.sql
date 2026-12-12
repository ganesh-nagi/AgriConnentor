CREATE TABLE users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    phone VARCHAR(20) UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    account_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE','LOCKED','DISABLED')),
    failed_login_count INTEGER NOT NULL DEFAULT 0,
    locked_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE user_roles (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    role VARCHAR(20) NOT NULL CHECK (role IN ('SELLER','BUYER','TRANSPORTER','ADMIN')),
    PRIMARY KEY (user_id, role)
);

CREATE TABLE user_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
    address_line VARCHAR(300), district VARCHAR(80), state VARCHAR(80), pincode VARCHAR(6),
    latitude NUMERIC(9,6), longitude NUMERIC(9,6), preferred_language VARCHAR(20),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((latitude IS NULL AND longitude IS NULL) OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180))
);

CREATE TABLE transporter_profiles (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE RESTRICT,
    company_name VARCHAR(120), handling_capabilities TEXT,
    availability_status VARCHAR(20) NOT NULL DEFAULT 'AVAILABLE' CHECK (availability_status IN ('AVAILABLE','BUSY','UNAVAILABLE')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(), version BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE commodities (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name VARCHAR(120) NOT NULL UNIQUE,
    default_unit VARCHAR(10) NOT NULL,
    category VARCHAR(80)
);

CREATE TABLE market_data_sources (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code VARCHAR(30) NOT NULL UNIQUE CHECK (code IN ('AGMARKNET_API','CSV_UPLOAD','SYNTHETIC_DEMO')),
    display_name VARCHAR(120) NOT NULL,
    is_synthetic BOOLEAN NOT NULL
);

CREATE TABLE market_data_imports (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    source_id BIGINT NOT NULL REFERENCES market_data_sources(id),
    triggered_by_user_id BIGINT REFERENCES users(id),
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(), finished_at TIMESTAMPTZ,
    status VARCHAR(30) NOT NULL CHECK (status IN ('RUNNING','COMPLETED','COMPLETED_WITH_ERRORS','FAILED')),
    rows_fetched INTEGER NOT NULL DEFAULT 0, rows_accepted INTEGER NOT NULL DEFAULT 0, rows_rejected INTEGER NOT NULL DEFAULT 0,
    error_summary TEXT
);

CREATE TABLE market_price_records (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    import_id BIGINT NOT NULL REFERENCES market_data_imports(id), source_id BIGINT NOT NULL REFERENCES market_data_sources(id),
    commodity_id BIGINT NOT NULL REFERENCES commodities(id), state VARCHAR(80) NOT NULL, district VARCHAR(80) NOT NULL, market VARCHAR(120) NOT NULL,
    variety VARCHAR(80) NOT NULL DEFAULT 'OTHER', grade VARCHAR(80) NOT NULL DEFAULT 'OTHER',
    min_price_original NUMERIC(12,2) NOT NULL, max_price_original NUMERIC(12,2) NOT NULL, modal_price_original NUMERIC(12,2) NOT NULL,
    original_unit VARCHAR(20) NOT NULL, normalized_unit VARCHAR(10) NOT NULL, normalization_factor NUMERIC(18,6) NOT NULL CHECK (normalization_factor > 0),
    min_price_normalized NUMERIC(12,2) NOT NULL, max_price_normalized NUMERIC(12,2) NOT NULL, modal_price_normalized NUMERIC(12,2) NOT NULL,
    observation_date DATE NOT NULL, revision_of_id BIGINT REFERENCES market_price_records(id), superseded_at TIMESTAMPTZ,
    imported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (min_price_original <= modal_price_original AND modal_price_original <= max_price_original),
    CHECK (min_price_normalized <= modal_price_normalized AND modal_price_normalized <= max_price_normalized)
);
CREATE UNIQUE INDEX uq_market_price_current ON market_price_records(source_id,state,district,market,commodity_id,variety,grade,normalized_unit,observation_date) WHERE superseded_at IS NULL;
CREATE UNIQUE INDEX uq_market_price_revision ON market_price_records(revision_of_id) WHERE revision_of_id IS NOT NULL;
CREATE INDEX ix_market_price_commodity_date ON market_price_records(commodity_id,observation_date DESC);
CREATE INDEX ix_market_price_region_date ON market_price_records(state,district,observation_date DESC);

CREATE TABLE market_data_import_errors (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    import_id BIGINT NOT NULL REFERENCES market_data_imports(id), row_reference VARCHAR(120), raw_payload JSONB, error_message TEXT NOT NULL
);

CREATE TABLE produce_listings (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    seller_id BIGINT NOT NULL REFERENCES users(id), commodity_id BIGINT NOT NULL REFERENCES commodities(id),
    title VARCHAR(160) NOT NULL, variety VARCHAR(80) NOT NULL, grade VARCHAR(80) NOT NULL, quality_notes TEXT,
    total_quantity NUMERIC(12,3) NOT NULL CHECK (total_quantity > 0), available_quantity NUMERIC(12,3) NOT NULL CHECK (available_quantity >= 0),
    reserved_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (reserved_quantity >= 0), committed_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (committed_quantity >= 0),
    unavailable_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK (unavailable_quantity >= 0), unit VARCHAR(10) NOT NULL,
    min_purchase_quantity NUMERIC(12,3) NOT NULL CHECK (min_purchase_quantity > 0 AND min_purchase_quantity <= total_quantity), asking_price NUMERIC(14,2) NOT NULL CHECK (asking_price > 0),
    harvest_date DATE NOT NULL, available_from DATE NOT NULL, sale_by_date DATE, storage_info TEXT,
    pickup_address VARCHAR(300) NOT NULL, pickup_state VARCHAR(80) NOT NULL, pickup_district VARCHAR(80) NOT NULL,
    pickup_latitude NUMERIC(9,6), pickup_longitude NUMERIC(9,6),
    status VARCHAR(20) NOT NULL CHECK (status IN ('DRAFT','PUBLISHED','PAUSED','PARTIALLY_SOLD','SOLD_OUT','EXPIRED','CLOSED')),
    version BIGINT NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (total_quantity = available_quantity + reserved_quantity + committed_quantity + unavailable_quantity),
    CHECK (sale_by_date IS NULL OR sale_by_date >= available_from),
    CHECK ((pickup_latitude IS NULL AND pickup_longitude IS NULL) OR (pickup_latitude BETWEEN -90 AND 90 AND pickup_longitude BETWEEN -180 AND 180))
);
CREATE INDEX ix_listing_seller_status ON produce_listings(seller_id,status);
CREATE INDEX ix_listing_status_commodity_date ON produce_listings(status,commodity_id,available_from);
CREATE INDEX ix_listing_market_search ON produce_listings(status,unit,asking_price,available_quantity);

CREATE TABLE listing_asking_price_revisions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, listing_id BIGINT NOT NULL REFERENCES produce_listings(id),
    previous_price NUMERIC(14,2) NOT NULL, new_price NUMERIC(14,2) NOT NULL, revised_by_user_id BIGINT NOT NULL REFERENCES users(id),
    reason VARCHAR(40) NOT NULL CHECK (reason IN ('FARMER_MANUAL','ALERT_SUGGESTION_APPLIED')), created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_listing_price_history ON listing_asking_price_revisions(listing_id,created_at);

CREATE TABLE listing_market_references (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, listing_id BIGINT NOT NULL REFERENCES produce_listings(id),
    market_price_record_id BIGINT NOT NULL REFERENCES market_price_records(id), comparison_context JSONB NOT NULL, comparable BOOLEAN NOT NULL,
    selected_at TIMESTAMPTZ NOT NULL DEFAULT now(), is_current BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE UNIQUE INDEX uq_listing_current_market_reference ON listing_market_references(listing_id) WHERE is_current = true;

CREATE TABLE farmer_price_alerts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, seller_user_id BIGINT NOT NULL REFERENCES users(id), listing_id BIGINT NOT NULL REFERENCES produce_listings(id),
    market_price_record_id BIGINT NOT NULL REFERENCES market_price_records(id), previous_modal_price NUMERIC(12,2) NOT NULL,
    new_modal_price NUMERIC(12,2) NOT NULL, suggested_asking_price NUMERIC(14,2) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), acknowledged_at TIMESTAMPTZ,
    UNIQUE(listing_id,market_price_record_id)
);
CREATE TABLE notifications (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id), kind VARCHAR(40) NOT NULL, source_event_id BIGINT,
    title VARCHAR(160) NOT NULL, message VARCHAR(500) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), read_at TIMESTAMPTZ
);
CREATE INDEX ix_notifications_user_created ON notifications(user_id,created_at DESC);
CREATE UNIQUE INDEX uq_notification_event ON notifications(user_id,kind,source_event_id) WHERE source_event_id IS NOT NULL;

INSERT INTO market_data_sources(code,display_name,is_synthetic) VALUES
('AGMARKNET_API','AGMARKNET / data.gov.in',false),('CSV_UPLOAD','Official CSV upload',false),('SYNTHETIC_DEMO','Demonstration data',true);

INSERT INTO commodities(name,default_unit,category) VALUES
('Tomato','KG','Vegetables'),('Chilli','KG','Vegetables'),('Rice','KG','Grains'),('Onion','KG','Vegetables'),('Maize','KG','Grains'),('Mango','KG','Fruits'),('Turmeric','KG','Spices'),('Groundnut','KG','Oilseeds');
