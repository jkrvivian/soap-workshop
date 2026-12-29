-- Migration 004: base units, recipes and production batches

-- Stock is kept in one base unit per kind (g, mL or a count).
UPDATE inventory_logs
SET change_amount = change_amount * 1000, old_stock = old_stock * 1000, new_stock = new_stock * 1000
WHERE item_type = 'material'
  AND item_id IN (SELECT id FROM materials WHERE unit IN ('kg', 'L'));
UPDATE materials
SET current_stock = current_stock * 1000,
    low_stock_alert = low_stock_alert * 1000,
    unit = CASE unit WHEN 'kg' THEN 'g' ELSE 'mL' END
WHERE unit IN ('kg', 'L');
UPDATE materials SET unit = 'mL' WHERE unit = 'ml'; -- early sample data

CREATE TABLE recipes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id  INTEGER NOT NULL REFERENCES products(id),
    name        TEXT NOT NULL,
    version     INTEGER NOT NULL DEFAULT 1,
    yield_qty   INTEGER NOT NULL,          -- products made by one batch
    cure_days   INTEGER NOT NULL,
    note        TEXT,
    created_at  TEXT NOT NULL,
    archived_at TEXT                       -- also set when a newer version replaces it
);

CREATE TABLE recipe_items (
    recipe_id   INTEGER NOT NULL REFERENCES recipes(id),
    material_id INTEGER NOT NULL REFERENCES materials(id),
    stage       TEXT NOT NULL CHECK (stage IN ('start', 'finish')), -- when it is deducted
    quantity    REAL NOT NULL,
    PRIMARY KEY (recipe_id, material_id, stage)
);

-- The first version of this table never had a screen, so it is always empty.
DROP TABLE production_batches;
CREATE TABLE production_batches (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_no    TEXT UNIQUE,               -- given at the start, e.g. 20261229-A
    recipe_id   INTEGER NOT NULL REFERENCES recipes(id),
    product_id  INTEGER NOT NULL REFERENCES products(id),
    status      TEXT NOT NULL
                CHECK (status IN ('planned', 'curing', 'finished', 'failed', 'cancelled')),
    planned_qty INTEGER NOT NULL,
    actual_qty  INTEGER,
    cure_days   INTEGER NOT NULL,
    started_on  TEXT,                      -- local calendar days, YYYY-MM-DD
    ready_on    TEXT,
    ended_at    TEXT,
    end_reason  TEXT,                      -- why it failed
    note        TEXT,
    created_at  TEXT NOT NULL
);
CREATE INDEX idx_batches_status ON production_batches(status);

-- What a batch really used, so later recipe changes can't alter it.
CREATE TABLE batch_materials (
    batch_id    INTEGER NOT NULL REFERENCES production_batches(id),
    material_id INTEGER NOT NULL REFERENCES materials(id),
    stage       TEXT NOT NULL CHECK (stage IN ('start', 'finish')),
    planned_qty REAL NOT NULL,
    actual_qty  REAL,                      -- empty until deducted
    PRIMARY KEY (batch_id, material_id, stage)
);

ALTER TABLE inventory_logs ADD COLUMN reason TEXT;
ALTER TABLE inventory_logs ADD COLUMN batch_id INTEGER REFERENCES production_batches(id);
UPDATE inventory_logs SET reason = 'opening' WHERE note = '初始庫存';
