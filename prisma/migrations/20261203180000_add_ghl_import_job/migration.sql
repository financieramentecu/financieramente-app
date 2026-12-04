-- CreateEnum
CREATE TYPE "GhlImportJobStatus" AS ENUM ('RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "ghl_import_job" (
    "id_ghl_import_job" SERIAL NOT NULL,
    "status" "GhlImportJobStatus" NOT NULL DEFAULT 'RUNNING',
    "actor_email" VARCHAR(254) NOT NULL,
    "cursor" JSONB,
    "created_count" INTEGER NOT NULL DEFAULT 0,
    "updated_count" INTEGER NOT NULL DEFAULT 0,
    "unchanged_count" INTEGER NOT NULL DEFAULT 0,
    "review_count" INTEGER NOT NULL DEFAULT 0,
    "unmapped_stages" INTEGER NOT NULL DEFAULT 0,
    "unmapped_owners" INTEGER NOT NULL DEFAULT 0,
    "processed" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "pages" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(300),
    "runner_token" VARCHAR(64),
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "heartbeat_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(3),

    CONSTRAINT "ghl_import_job_pkey" PRIMARY KEY ("id_ghl_import_job")
);

-- CreateIndex
CREATE INDEX "ghl_import_job_status_heartbeat_at_idx" ON "ghl_import_job"("status", "heartbeat_at");

-- One active import. Completed and failed rows stay as history.
CREATE UNIQUE INDEX "ghl_import_job_one_running" ON "ghl_import_job" ((1)) WHERE "status" = 'RUNNING';
