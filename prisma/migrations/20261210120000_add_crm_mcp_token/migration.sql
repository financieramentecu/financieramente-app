CREATE TABLE "crm_mcp_token" (
    "id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "id_user" INTEGER NOT NULL,
    "scopes" TEXT[] NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "calls" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "crm_mcp_token_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "crm_mcp_token_id_user_fkey" FOREIGN KEY ("id_user") REFERENCES "user"("id_user") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "crm_mcp_token_token_hash_key" ON "crm_mcp_token"("token_hash");
CREATE INDEX "crm_mcp_token_id_user_idx" ON "crm_mcp_token"("id_user");
