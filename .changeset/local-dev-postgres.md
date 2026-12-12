---
'financieramente-app': patch
---

### Técnico

- Add `docker/docker-compose.dev.yml` with a local-only Postgres 15 (`postgres:15-alpine`, bound to `127.0.0.1:5432`) for development.
- Add `db:dev:up`, `db:dev:down` and `db:dev:reset` npm scripts.
- Document the local Docker database setup in `docs/DATABASE_CONNECTION.md`.
- Add `scripts/db-restore-local.sh` (`npm run db:dev:restore`) to restore a production `pg_dump -Fc` backup into the local database from a file, the newest `~/Downloads/financieramente_*.dump`, or a pre-signed Spaces URL.
- Add `scripts/dev-local-admin.ts` (`npm run db:dev:admin`) to promote a user to ADMIN with password login on the local database only; the restore script runs it automatically.
- Restore into a staging database and replace the local database only after the restore and migrations succeed; add `npm run test:db-restore` to verify a truncated backup leaves it intact.
- Add `npm run release:check` (`scripts/release/validate-changesets.ts`) and run it in the CI changeset job, so a changeset that `release:version` would reject fails in its pull request.
