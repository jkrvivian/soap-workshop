# Database Migration Guide

## Overview

This application uses a versioned migration system to safely update the database schema across different versions. Each migration is tracked and applied only once.

## How It Works

1. **Migration Files**: Located in `src/db/migrations/`, numbered sequentially
2. **Tracking Table**: `_migrations` table stores which migrations have been applied
3. **Automatic Execution**: Migrations run automatically on app startup
4. **Idempotent**: Safe to run multiple times - already-applied migrations are skipped

## Current Migration System

### Migration Table Structure
```sql
CREATE TABLE _migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
);
```

## Adding a New Migration

When you need to update the schema in a new version:

### Step 1: Create a New Migration File

Create a new file in `src/db/migrations/` with the next sequential number:

```bash
touch src/db/migrations/003_add_cost_tracking.sql
```

### Step 2: Write the Migration SQL

Example - Adding a new column:
```sql
-- Migration 003: Add cost tracking to materials
ALTER TABLE materials ADD COLUMN unit_cost REAL DEFAULT 0;
ALTER TABLE materials ADD COLUMN last_purchase_date TEXT;
```

Example - Creating a new table:
```sql
-- Migration 003: Add recipes table
CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    material_id INTEGER NOT NULL,
    quantity REAL NOT NULL,
    FOREIGN KEY(product_id) REFERENCES products(id),
    FOREIGN KEY(material_id) REFERENCES materials(id)
);

CREATE INDEX IF NOT EXISTS idx_recipes_product ON recipes(product_id);
```

**Important Guidelines:**
- Use `IF NOT EXISTS` for CREATE statements
- Use `ALTER TABLE ADD COLUMN` with DEFAULT values for new columns
- Never modify existing data destructively without backup
- Test migrations on a copy of your database first

### Step 3: Register the Migration

In `src/db/migrate.rs`, add a `run_migration` call after the existing ones and
raise `LATEST_VERSION` to match. Restore uses that number to refuse backups from
newer versions of the app.

Version 2 is skipped on purpose: some development databases used it for an
unreleased alerts table.

### Step 4: Test the Migration

Run `cargo test`: the tests create new databases and upgrade a version 1
database. To try a new installation by hand, move `soap.db` out of the data
folder listed in the README and run `npm run dev`.

## Migration Workflow for Existing Users

When users update to a new version with schema changes:

1. User downloads new version
2. App starts and calls `migrate()` function
3. System checks `_migrations` table for applied migrations
4. Runs only NEW migrations (existing ones are skipped)
5. User's data is preserved, schema is updated

### Example Scenario

**Version 1.0** (User has this):
- Migration 001: Initial schema applied
- Database has user's data

**Version 2.0** (User updates to this):
- Migration 001: ✓ Already applied - SKIP
- Migration 002: ✗ New - RUN
- Migration 003: ✗ New - RUN

Result: User's data preserved, new features available

## Common Migration Patterns

### Adding a Column
```sql
-- Safe: Has default value
ALTER TABLE materials ADD COLUMN supplier_id INTEGER DEFAULT NULL;

-- If you need NOT NULL, use a two-step approach:
ALTER TABLE materials ADD COLUMN supplier_id INTEGER DEFAULT 0;
-- Then update existing records if needed
UPDATE materials SET supplier_id = 1 WHERE supplier_id = 0;
```

### Creating Indexes
```sql
CREATE INDEX IF NOT EXISTS idx_materials_category ON materials(category);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
```

### Creating New Tables
```sql
CREATE TABLE IF NOT EXISTS table_name (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    -- columns here
);
```

### Renaming or Removing Columns
```sql
ALTER TABLE materials RENAME COLUMN old_name TO new_name;
ALTER TABLE materials DROP COLUMN unused;
```

Other changes, such as a new column type, need a new table: create it, copy the
rows, drop the old table and rename the new one. `PRAGMA foreign_keys` has no
effect inside the transaction that migrations run in, so take care with tables
that others refer to.

## Data Migration Best Practices

1. **Backups**: The app makes one automatically before an upgrade
2. **Use Transactions**: Migrations run in transactions by default
3. **Test Locally**: Always test migrations on a copy of production data
4. **Add Defaults**: New columns should have sensible default values
5. **Document Changes**: Add comments in migration files explaining why
6. **Never Delete**: Don't remove old migration files
7. **Keep Order**: Always increment version numbers sequentially

## If a Migration Fails

Each migration runs in a transaction, and SQLite rolls back schema changes too,
so a failed migration leaves the database as it was. The app then reports the
error and offers to restore a backup. It also makes a `before-upgrade` backup
before running any new migration.

## Checking Migration Status

You can manually check which migrations have been applied:

```sql
SELECT * FROM _migrations ORDER BY version;
```

Output example:
```
version | name                | applied_at
--------|---------------------|-------------------
1       | 001_initial_schema  | 2026-01-01 10:00:00
2       | 002_add_costs       | 2026-01-15 14:30:00
```

## Import Database and Migrations

The chosen file is copied, checked and upgraded before it replaces the current
database, so an unusable or newer backup never reaches the live data.
