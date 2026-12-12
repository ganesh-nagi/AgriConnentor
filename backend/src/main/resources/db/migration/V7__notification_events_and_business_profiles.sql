ALTER TABLE user_profiles ADD COLUMN business_name VARCHAR(120);
ALTER TABLE user_profiles ADD COLUMN business_description VARCHAR(600);
CREATE INDEX ix_crop_preferences_user ON buyer_crop_preferences(user_id,commodity_id);

UPDATE notifications
SET reference_type=CASE
    WHEN kind LIKE 'OFFER%' THEN 'OFFER'
    WHEN kind LIKE 'AGREEMENT%' THEN 'AGREEMENT'
    WHEN kind LIKE 'ORDER%' THEN 'ORDER'
    WHEN kind LIKE 'TRANSPORT%' OR kind='FREIGHT_APPROVED' THEN 'TRANSPORT_ASSIGNMENT'
    WHEN kind LIKE 'SHIPMENT%' OR kind LIKE 'PICKUP%' OR kind LIKE 'DELIVERY%' THEN 'SHIPMENT'
    WHEN kind='PAYMENT_STATUS' THEN 'PAYMENT'
    WHEN kind='PRICE_ALERT' THEN 'PRICE_ALERT'
    ELSE NULL
END
WHERE reference_type IS NULL;

CREATE OR REPLACE FUNCTION agriconnentor_payment_transport_changed() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE; payer BIGINT;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=NEW.order_id;
    IF NEW.status IN ('ACCEPTED','COMPLETED') AND
       (NEW.payer_party='SELLER' OR NEW.buyer_freight_approved_at IS NOT NULL) AND NEW.agreed_charge > 0 THEN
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

CREATE OR REPLACE FUNCTION agriconnentor_notify_agreement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind VARCHAR;
BEGIN
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(NEW.seller_id,'AGREEMENT_START',NEW.id,'Agreement started','The negotiated terms are ready for both parties to review.','AGREEMENT');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'AGREEMENT_START',NEW.id,'Agreement started','The negotiated terms are ready for both parties to review.','AGREEMENT');
    ELSIF NEW.status IS DISTINCT FROM OLD.status OR NEW.agreement_version IS DISTINCT FROM OLD.agreement_version THEN
        event_kind := CASE WHEN NEW.status='CONFIRMED' THEN 'AGREEMENT_CONFIRMED' ELSE 'AGREEMENT_V'||NEW.agreement_version END;
        PERFORM agriconnentor_notify_event(NEW.seller_id,event_kind,NEW.id,'Agreement updated','The agreement terms or confirmation status changed.','AGREEMENT');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,event_kind,NEW.id,'Agreement updated','The agreement terms or confirmation status changed.','AGREEMENT');
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_offer() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner_id BIGINT;
BEGIN
    SELECT seller_id INTO owner_id FROM produce_listings WHERE id=NEW.listing_id;
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(owner_id,'OFFER_RECEIVED',NEW.id,'New buyer offer','A buyer sent an offer for your produce.','OFFER');
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'OFFER_'||NEW.status,NEW.id,'Offer updated','Your offer status is now '||lower(replace(NEW.status,'_',' '))||'.','OFFER');
        IF NEW.status='ACCEPTED_FOR_AGREEMENT' THEN
            PERFORM agriconnentor_notify_event(owner_id,'OFFER_ACCEPTED',NEW.id,'Offer accepted','The offer is ready for agreement terms.','OFFER');
        END IF;
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_order() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        PERFORM agriconnentor_notify_event(NEW.seller_id,'ORDER_'||NEW.status,NEW.id,'Order updated','Order '||NEW.order_number||' is now '||lower(replace(NEW.status,'_',' '))||'.','ORDER');
        PERFORM agriconnentor_notify_event(NEW.buyer_id,'ORDER_'||NEW.status,NEW.id,'Order updated','Order '||NEW.order_number||' is now '||lower(replace(NEW.status,'_',' '))||'.','ORDER');
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_transport() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE; event_kind VARCHAR;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=NEW.order_id;
    IF TG_OP='INSERT' THEN
        PERFORM agriconnentor_notify_event(NEW.transporter_user_id,'TRANSPORT_REQUEST',NEW.id,'Transport request','A delivery request is waiting for your response.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(order_row.buyer_id,'TRANSPORT_REQUEST',NEW.id,'Transport proposed','A transporter has been proposed for this order.','TRANSPORT_ASSIGNMENT');
    ELSIF NEW.buyer_freight_approved_at IS DISTINCT FROM OLD.buyer_freight_approved_at THEN
        PERFORM agriconnentor_notify_event(order_row.seller_id,'FREIGHT_APPROVED',NEW.id,'Freight approved','The buyer approved the proposed freight charge.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(NEW.transporter_user_id,'FREIGHT_APPROVED',NEW.id,'Freight approved','The buyer approved the proposed freight charge.','TRANSPORT_ASSIGNMENT');
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
        event_kind := 'TRANSPORT_'||NEW.status;
        PERFORM agriconnentor_notify_event(order_row.seller_id,event_kind,NEW.id,'Transport updated','The transport assignment status changed.','TRANSPORT_ASSIGNMENT');
        PERFORM agriconnentor_notify_event(order_row.buyer_id,event_kind,NEW.id,'Transport updated','The transport assignment status changed.','TRANSPORT_ASSIGNMENT');
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_shipment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE order_row orders%ROWTYPE; transporter_id BIGINT; event_kind VARCHAR; event_title VARCHAR;
BEGIN
    SELECT * INTO order_row FROM orders WHERE id=(SELECT order_id FROM shipments WHERE id=NEW.shipment_id);
    SELECT transporter_user_id INTO transporter_id FROM transport_assignments WHERE order_id=order_row.id AND status IN ('ACCEPTED','COMPLETED') ORDER BY id DESC LIMIT 1;
    event_kind := 'SHIPMENT_'||NEW.to_status;
    event_title := CASE NEW.to_status WHEN 'PICKED_UP' THEN 'Produce picked up' WHEN 'DELIVERED' THEN 'Delivery completed' ELSE 'Shipment updated' END;
    PERFORM agriconnentor_notify_event(order_row.seller_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    PERFORM agriconnentor_notify_event(order_row.buyer_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    IF transporter_id IS NOT NULL AND transporter_id<>NEW.changed_by_user_id THEN
        PERFORM agriconnentor_notify_event(transporter_id,event_kind,NEW.shipment_id,event_title,'Shipment status is now '||lower(replace(NEW.to_status,'_',' '))||'.','SHIPMENT');
    END IF;
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_notify_payment() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE obligation payment_obligations%ROWTYPE;
BEGIN
    SELECT * INTO obligation FROM payment_obligations WHERE id=NEW.obligation_id;
    PERFORM agriconnentor_notify_event(obligation.payee_user_id,'PAYMENT_STATUS',NEW.id,'Simulated payment recorded','A simulated payment was recorded. No real money moved.','PAYMENT');
    PERFORM agriconnentor_notify_event(obligation.payer_user_id,'PAYMENT_STATUS',NEW.id,'Simulated payment recorded','A simulated payment was recorded. No real money moved.','PAYMENT');
    RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION agriconnentor_audit_market_import() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
        INSERT INTO audit_events(actor_user_id,action,entity_type,entity_id,details)
        VALUES (NEW.triggered_by_user_id,'MARKET_IMPORT_'||NEW.status,'MARKET_DATA_IMPORT',NEW.id,
            jsonb_build_object('sourceId',NEW.source_id,'status',NEW.status,'rowsFetched',NEW.rows_fetched,'rowsAccepted',NEW.rows_accepted,'rowsRejected',NEW.rows_rejected));
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER trg_audit_market_import AFTER INSERT OR UPDATE OF status ON market_data_imports
FOR EACH ROW EXECUTE FUNCTION agriconnentor_audit_market_import();
