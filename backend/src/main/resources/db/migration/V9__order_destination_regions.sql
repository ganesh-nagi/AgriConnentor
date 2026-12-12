ALTER TABLE agreements
    ADD COLUMN destination_state VARCHAR(80),
    ADD COLUMN destination_district VARCHAR(80),
    ADD CONSTRAINT ck_agreements_destination_region_pair
        CHECK ((destination_state IS NULL) = (destination_district IS NULL));

ALTER TABLE agreement_revisions
    ADD COLUMN destination_state VARCHAR(80),
    ADD COLUMN destination_district VARCHAR(80),
    ADD CONSTRAINT ck_agreement_revisions_destination_region_pair
        CHECK ((destination_state IS NULL) = (destination_district IS NULL));

ALTER TABLE orders
    ADD COLUMN destination_state VARCHAR(80),
    ADD COLUMN destination_district VARCHAR(80),
    ADD CONSTRAINT ck_orders_destination_region_pair
        CHECK ((destination_state IS NULL) = (destination_district IS NULL));
