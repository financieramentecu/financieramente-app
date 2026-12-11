ALTER TABLE "crm_mcp_token"
  ADD COLUMN "created_at" TIMESTAMP(3),
  ADD COLUMN "issued_by" INTEGER;

UPDATE "crm_mcp_token" SET "created_at" = "expires_at" - INTERVAL '15 minutes';

ALTER TABLE "crm_mcp_token"
  ALTER COLUMN "created_at" SET NOT NULL,
  ALTER COLUMN "created_at" SET DEFAULT CURRENT_TIMESTAMP,
  ADD CONSTRAINT "crm_mcp_token_issued_by_fkey"
    FOREIGN KEY ("issued_by") REFERENCES "user"("id_user") ON DELETE SET NULL ON UPDATE CASCADE;

INSERT INTO "permission" ("code", "name", "module", "updated_at")
VALUES ('configuracion.tokens_mcp', 'Administrar tokens del MCP', 'Configuración', CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permission" ("id_role", "id_permission", "updated_at")
SELECT r."id_role", p."id_permission", CURRENT_TIMESTAMP
FROM "role" r CROSS JOIN "permission" p
WHERE r."code" = 'ADMIN' AND p."code" = 'configuracion.tokens_mcp'
ON CONFLICT ("id_role", "id_permission") DO NOTHING;
