ALTER TYPE "LeadStageChangeSource" ADD VALUE 'GHL_IMPORT';

ALTER TABLE "lead"
    ADD COLUMN "ghl_location_id" VARCHAR(150),
    ADD COLUMN "ghl_contact_id" VARCHAR(150),
    ADD COLUMN "ghl_opportunity_id" VARCHAR(150),
    ADD COLUMN "ghl_source_updated_at" TIMESTAMP(3),
    ADD COLUMN "ghl_imported_at" TIMESTAMP(3);

CREATE UNIQUE INDEX "lead_ghl_opportunity_id_ghl_location_id_key"
    ON "lead"("ghl_opportunity_id", "ghl_location_id");

CREATE INDEX "lead_ghl_contact_id_ghl_location_id_idx"
    ON "lead"("ghl_contact_id", "ghl_location_id");
