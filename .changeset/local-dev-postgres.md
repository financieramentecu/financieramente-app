---
'financieramente-app': patch
---

### Técnico

- Add `docker/docker-compose.dev.yml` with a local-only Postgres 15 (`postgres:15-alpine`, bound to `127.0.0.1:5432`) for development.
- Add `db:dev:up`, `db:dev:down` and `db:dev:reset` npm scripts.
- Document the local Docker database setup in `docs/DATABASE_CONNECTION.md`.
- Add `scripts/db-restore-local.sh` (`npm run db:dev:restore`) to restore a production `pg_dump -Fc` backup into the local database from a file, the newest `~/Downloads/financieramente_*.dump`, or a pre-signed Spaces URL.
