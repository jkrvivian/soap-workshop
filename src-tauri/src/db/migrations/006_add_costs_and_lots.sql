-- Migration 006: suppliers, purchase costs and expiry dates

ALTER TABLE suppliers ADD COLUMN archived_at TEXT;

ALTER TABLE inventory_logs ADD COLUMN supplier_id INTEGER REFERENCES suppliers(id);
ALTER TABLE inventory_logs ADD COLUMN total_cost INTEGER;   -- whole NT dollars, purchases only

-- Average purchase cost per base unit. Empty while no cost is known.
ALTER TABLE materials ADD COLUMN avg_unit_cost REAL;
-- The average on the day it was used, so later purchases don't alter it.
ALTER TABLE batch_materials ADD COLUMN unit_cost REAL;

-- One row per purchase. Stock not covered by a lot has no known expiry date.
CREATE TABLE material_lots (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    material_id   INTEGER NOT NULL REFERENCES materials(id),
    log_id        INTEGER NOT NULL UNIQUE REFERENCES inventory_logs(id),
    received_on   TEXT NOT NULL,
    expires_on    TEXT,
    qty_received  REAL NOT NULL,
    qty_remaining REAL NOT NULL
);
CREATE INDEX idx_lots_material ON material_lots(material_id);

-- Which lots a movement took from, for tracing and for undoing it exactly.
CREATE TABLE lot_usage (
    log_id   INTEGER NOT NULL REFERENCES inventory_logs(id),
    lot_id   INTEGER NOT NULL REFERENCES material_lots(id),
    quantity REAL NOT NULL,
    PRIMARY KEY (log_id, lot_id)
);
