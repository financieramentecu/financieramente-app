---
'financieramente-app': patch
---

### Técnico

- Add `docker/docker-compose.dev.yml` with a local-only Postgres 15 (`postgres:15-alpine`, bound to `127.0.0.1:5432`) for development.
- Add `db:dev:up`, `db:dev:down` and `db:dev:reset` npm scripts.
- Document the local Docker database setup in `docs/DATABASE_CONNECTION.md`.
