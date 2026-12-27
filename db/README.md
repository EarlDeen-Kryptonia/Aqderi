# Database changes
Each file in `migrations/` runs once, in number order. `scripts/migrate.sh` records it in the `schema_migrations` table.

To change the database:
1. Add the next file, for example `migrations/0009_venues.sql`. Never edit a file that has been applied.
2. A new table needs row-level security, a policy and grants. Copy the block at the end of `0007_attendance.sql`.
3. Run `npm run check`.

Each file runs in its own transaction, so do not put `BEGIN` or `COMMIT` in it. A failed file leaves nothing behind.
