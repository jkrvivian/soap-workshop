# Database migrations

Migrations are numbered SQL files in this folder. The app runs the new ones at
startup, in order, and records each in the `_migrations` table.

## Adding one

1. Create `NNN_what_it_does.sql` with the next number.
2. In `src/db/migrate.rs`, add a `run_migration` call after the existing ones and
   raise `LATEST_VERSION` to match. Restore uses that number to refuse backups
   from newer versions of the app.
3. Run `cargo test`: the tests create new databases and upgrade a version 1
   database. To try a new installation by hand, move `soap.db` out of the data
   folder listed in the README and run `npm run dev`.

## Rules

- Never change, remove or renumber a released migration. Add a new one.
- Version 2 is skipped on purpose: some development databases used it for an
  unreleased alerts table.
- A new `NOT NULL` column needs a default value.
- Changes that `ALTER TABLE` can't make, such as a new column type, need a new
  table: create it, copy the rows, drop the old table and rename the new one.
  `PRAGMA foreign_keys` has no effect inside the transaction that migrations run
  in, so take care with tables that others refer to.

## If one fails

Each migration runs in a transaction that also covers schema changes, so a
failure leaves the database as it was. The app then offers to restore a backup;
it makes a `before-upgrade` one before running any new migration. A restored
backup is upgraded as a copy before it replaces the current database.
