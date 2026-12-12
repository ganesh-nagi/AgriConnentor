CREATE TABLE listing_images (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    listing_id BIGINT NOT NULL REFERENCES produce_listings(id) ON DELETE CASCADE,
    storage_key VARCHAR(300) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (listing_id, display_order)
);

CREATE TABLE buyer_crop_preferences (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    commodity_id BIGINT NOT NULL REFERENCES commodities(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, commodity_id)
);

CREATE TABLE payment_obligations (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE RESTRICT,
    transport_assignment_id BIGINT REFERENCES transport_assignments(id) ON DELETE RESTRICT,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('PRODUCE','TRANSPORT')),
    payer_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    payee_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','SIMULATED_PAID','CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    version BIGINT NOT NULL DEFAULT 0,
    CHECK ((kind='PRODUCE' AND transport_assignment_id IS NULL) OR (kind='TRANSPORT' AND transport_assignment_id IS NOT NULL))
);
CREATE UNIQUE INDEX uq_payment_live_order_kind ON payment_obligations(order_id,kind) WHERE status <> 'CANCELLED';
CREATE UNIQUE INDEX uq_payment_assignment_kind ON payment_obligations(transport_assignment_id,kind) WHERE transport_assignment_id IS NOT NULL AND status <> 'CANCELLED';
CREATE INDEX ix_payment_payer_status ON payment_obligations(payer_user_id,status,created_at DESC);
CREATE INDEX ix_payment_payee_status ON payment_obligations(payee_user_id,status,created_at DESC);

CREATE TABLE payment_transactions (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    obligation_id BIGINT NOT NULL REFERENCES payment_obligations(id) ON DELETE RESTRICT,
    amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
    status VARCHAR(24) NOT NULL CHECK (status IN ('SIMULATED_SUCCEEDED','SIMULATED_FAILED')),
    is_simulated BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_simulated = TRUE),
    reference VARCHAR(64) NOT NULL UNIQUE,
    created_by_user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX uq_successful_simulated_payment ON payment_transactions(obligation_id) WHERE status='SIMULATED_SUCCEEDED';

CREATE TABLE idempotency_keys (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    operation VARCHAR(120) NOT NULL,
    request_key VARCHAR(64) NOT NULL,
    request_hash CHAR(64) NOT NULL,
    response_status INTEGER,
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, operation, request_key)
);
CREATE INDEX ix_idempotency_expiry ON idempotency_keys(created_at);

CREATE TABLE audit_events (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(80) NOT NULL,
    entity_type VARCHAR(60),
    entity_id BIGINT,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    correlation_id VARCHAR(64),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_audit_entity ON audit_events(entity_type,entity_id);
CREATE INDEX ix_audit_occurred ON audit_events(occurred_at DESC);
CREATE INDEX ix_audit_actor_time ON audit_events(actor_user_id,occurred_at DESC);

-- Preserve the V2 notification columns and their existing deduplication index.
ALTER TABLE notifications ADD COLUMN reference_type VARCHAR(40);
CREATE INDEX ix_notifications_unread ON notifications(user_id,read_at,created_at DESC);

CREATE OR REPLACE FUNCTION agriconnentor_payment_order_created() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO payment_obligations(order_id,kind,payer_user_id,payee_user_id,amount)
    VALUES (NEW.id,'PRODUCE',NEW.buyer_id,NEW.seller_id,NEW.total_amount)
    ON CONFLICT DO NOTHING;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_payment_order_created AFTER INSERT ON orders
FOR EACH ROW EXECUTE FUNCTION agriconnentor_payment_order_created();

CREATE OR REPLACE FUNCTION agriconnentor_payment_transport_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE; payer BIGINT; payee BIGINT;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=NEW.order_id;
    IF NEW.status IN ('ACCEPTED','COMPLETED') AND
       (NEW.payer_party='SELLER' OR NEW.buyer_freight_approved_at IS NOT NULL) AND NEW.agreed_charge > 0 THEN
        payer := CASE NEW.payer_party WHEN 'SELLER' THEN order_row.seller_id ELSE order_row.buyer_id END;
        SELECT user_id INTO payee FROM transport_assignments WHERE id=NEW.id;
        -- The transporter receives freight; resolve it from the assignment's transporter.
        payer := CASE NEW.payer_party WHEN 'SELLER' THEN order_row.seller_id ELSE order_row.buyer_id END;
        INSERT INTO payment_obligations(order_id,transport_assignment_id,kind,payer_user_id,payee_user_id,amount)
        VALUES (NEW.order_id,NEW.id,'TRANSPORT',payer,NEW.transporter_user_id,NEW.agreed_charge)
        ON CONFLICT DO NOTHING;
    ELSIF NEW.status IN ('REJECTED','CANCELLED') THEN
        UPDATE payment_obligations SET status='CANCELLED',updated_at=now(),version=version+1
        WHERE transport_assignment_id=NEW.id AND status='PENDING';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_payment_transport_changed AFTER INSERT OR UPDATE OF status,buyer_freight_approved_at ON transport_assignments
FOR EACH ROW EXECUTE FUNCTION agriconnentor_payment_transport_changed();

CREATE OR REPLACE FUNCTION agriconnentor_cancel_pending_payments() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.status='CANCELLED' AND OLD.status <> 'CANCELLED' THEN
        UPDATE payment_obligations SET status='CANCELLED',updated_at=now(),version=version+1
        WHERE order_id=NEW.id AND status='PENDING';
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_cancel_pending_payments AFTER UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION agriconnentor_cancel_pending_payments();

CREATE OR REPLACE FUNCTION agriconnentor_notify_event(target_user BIGINT,event_kind VARCHAR,event_id BIGINT,event_title VARCHAR,event_message VARCHAR,ref_type VARCHAR)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF target_user IS NOT NULL THEN
        INSERT INTO notifications(user_id,kind,source_event_id,title,message,reference_type)
        VALUES (target_user,event_kind,event_id,left(event_title,160),left(event_message,500),ref_type)
        ON CONFLICT DO NOTHING;
    END IF;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_offer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id BIGINT;
BEGIN
    SELECT seller_id INTO owner_id FROM produce_listings WHERE id=NEW.listing_id;
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(owner_id,'OFFER_RECEIVED',NEW.id,'New buyer offer','A buyer sent an offer for your produce.','OFFER');
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'OFFER_STATUS',NEW.id,'Offer updated','Your offer status is now '||lower(replace(NEW.status,'_',' '))||'.','OFFER');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_offer AFTER INSERT OR UPDATE OF status ON offers
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_offer();

CREATE OR REPLACE FUNCTION agriconnentor_notify_agreement() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(NEW.seller_id,'AGREEMENT_UPDATE',NEW.id,'Agreement started','A buyer and seller can now review the negotiated terms.','AGREEMENT');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'AGREEMENT_UPDATE',NEW.id,'Agreement started','The agreement is ready for both parties to review.','AGREEMENT');
    ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.agreement_version IS DISTINCT FROM OLD.agreement_version THEN
        PERFORM agriconnentor_notify_event(NEW.seller_id,'AGREEMENT_UPDATE',NEW.id,'Agreement updated','The agreement terms or confirmation status changed.','AGREEMENT');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'AGREEMENT_UPDATE',NEW.id,'Agreement updated','The agreement terms or confirmation status changed.','AGREEMENT');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_agreement AFTER INSERT OR UPDATE OF status,agreement_version ON agreements
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_agreement();

CREATE OR REPLACE FUNCTION agriconnentor_notify_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM agriconnentor_notify_event(NEW.seller_id,'ORDER_STATUS',NEW.id,'Order updated','Order '||NEW.order_number||' is now '||lower(replace(NEW.status,'_',' '))||'.','ORDER');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'ORDER_STATUS',NEW.id,'Order updated','Order '||NEW.order_number||' is now '||lower(replace(NEW.status,'_',' '))||'.','ORDER');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_order AFTER INSERT OR UPDATE OF status ON orders
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_order();

CREATE OR REPLACE FUNCTION agriconnentor_notify_transport() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=NEW.order_id;
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(NEW.transporter_user_id,'TRANSPORT_REQUEST',NEW.id,'Transport request','A delivery request is waiting for your response.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(order_row.buyer_id,'TRANSPORT_REQUEST',NEW.id,'Transport proposed','A transporter has been proposed for this order.','TRANSPORT_ASSIGNMENT');
    ELSIF NEW.buyer_freight_approved_at IS DISTINCT FROM OLD.buyer_freight_approved_at THEN
        PERFORM agriconnentor_notify_event(order_row.seller_id,'FREIGHT_APPROVED',NEW.id,'Freight approved','The buyer approved the proposed freight charge.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(NEW.transporter_user_id,'FREIGHT_APPROVED',NEW.id,'Freight approved','The buyer approved the proposed freight charge.','TRANSPORT_ASSIGNMENT');
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM agriconnentor_notify_event(order_row.seller_id,'TRANSPORT_STATUS',NEW.id,'Transport updated','The transport assignment status changed.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(order_row.buyer_id,'TRANSPORT_STATUS',NEW.id,'Transport updated','The transport assignment status changed.','TRANSPORT_ASSIGNMENT');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_transport AFTER INSERT OR UPDATE OF status,buyer_freight_approved_at ON transport_assignments
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_transport();

CREATE OR REPLACE FUNCTION agriconnentor_notify_shipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE; transporter_id BIGINT; event_kind VARCHAR; event_title VARCHAR;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=(SELECT order_id FROM shipments WHERE id=NEW.shipment_id);
    SELECT transporter_user_id INTO transporter_id FROM transport_assignments WHERE order_id=order_row.id AND status IN ('ACCEPTED','COMPLETED') ORDER BY id DESC LIMIT 1;
    event_kind := CASE NEW.to_status WHEN 'PICKED_UP' THEN 'PICKUP_STATUS' WHEN 'DELIVERED' THEN 'DELIVERY_STATUS' ELSE 'SHIPMENT_STATUS' END;
    event_title := CASE NEW.to_status WHEN 'PICKED_UP' THEN 'Produce picked up' WHEN 'DELIVERED' THEN 'Delivery completed' ELSE 'Shipment updated' END;
    PERFORM agriconnentor_notify_event(order_row.seller_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    PERFORM agriconnentor_notify_event(order_row.buyer_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    IF transporter_id IS NOT NULL AND transporter_id<>NEW.changed_by_user_id THEN
        PERFORM agriconnentor_notify_event(transporter_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_shipment AFTER INSERT ON shipment_status_history
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_shipment();

CREATE OR REPLACE FUNCTION agriconnentor_notify_payment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE obligation payment_obligations%ROWTYPE;
BEGIN
    SELECT * INTO obligation FROM payment_obligations WHERE id=NEW.obligation_id;
    PERFORM agriconnentor_notify_event(obligation.payee_user_id,'PAYMENT_STATUS',NEW.id,'Simulated payment recorded','A simulated payment was recorded. No real money moved.','PAYMENT');
    IF obligation.payer_user_id<>NEW.created_by_user_id THEN
        PERFORM agriconnentor_notify_event(obligation.payer_user_id,'PAYMENT_STATUS',NEW.id,'Simulated payment recorded','A simulated payment was recorded. No real money moved.','PAYMENT');
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_notify_payment AFTER INSERT ON payment_transactions
FOR EACH ROW EXECUTE FUNCTION agriconnentor_notify_payment();

INSERT INTO payment_obligations(order_id,kind,payer_user_id,payee_user_id,amount)
SELECT id,'PRODUCE',buyer_id,seller_id,total_amount FROM orders
ON CONFLICT DO NOTHING;
INSERT INTO payment_obligations(order_id,transport_assignment_id,kind,payer_user_id,payee_user_id,amount)
SELECT a.order_id,a.id,'TRANSPORT',CASE a.payer_party WHEN 'SELLER' THEN o.seller_id ELSE o.buyer_id END,
       a.transporter_user_id,a.agreed_charge
FROM transport_assignments a JOIN orders o ON o.id=a.order_id
WHERE a.status IN ('ACCEPTED','COMPLETED') AND a.agreed_charge>0
  AND (a.payer_party='SELLER' OR a.buyer_freight_approved_at IS NOT NULL)
ON CONFLICT DO NOTHING;
