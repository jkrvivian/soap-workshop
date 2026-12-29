-- Migration 005: customers, orders and payments. Amounts are whole NT dollars.

-- The first versions of these tables never had a screen, so they are always empty.
DROP TABLE sales_items;
DROP TABLE sales_orders;
DROP TABLE customers;

CREATE TABLE customers (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    phone       TEXT,
    email       TEXT,
    note        TEXT,
    created_at  TEXT NOT NULL,
    archived_at TEXT
);

-- Delivery and payment are separate: customers pay later.
CREATE TABLE sales_orders (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id  INTEGER REFERENCES customers(id), -- empty for walk-in sales
    status       TEXT NOT NULL CHECK (status IN ('open', 'delivered', 'cancelled')),
    order_date   TEXT NOT NULL,            -- local calendar days, YYYY-MM-DD
    delivered_on TEXT,
    channel      TEXT,
    note         TEXT,
    created_at   TEXT NOT NULL,
    cancelled_at TEXT
);
CREATE INDEX idx_orders_customer ON sales_orders(customer_id);

-- The name and price are copied, so later changes don't alter past orders.
CREATE TABLE sales_items (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id     INTEGER NOT NULL REFERENCES sales_orders(id),
    product_id   INTEGER NOT NULL REFERENCES products(id),
    product_name TEXT NOT NULL,
    quantity     INTEGER NOT NULL,
    unit_price   INTEGER NOT NULL
);
CREATE INDEX idx_sales_items_order ON sales_items(order_id);
CREATE INDEX idx_sales_items_product ON sales_items(product_id);

CREATE TABLE payments (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id   INTEGER NOT NULL REFERENCES sales_orders(id),
    paid_on    TEXT NOT NULL,
    amount     INTEGER NOT NULL,           -- negative for a refund
    method     TEXT,
    note       TEXT,
    created_at TEXT NOT NULL,
    voided_at  TEXT                        -- entered by mistake
);
CREATE INDEX idx_payments_order ON payments(order_id);

ALTER TABLE products ADD COLUMN price INTEGER;

ALTER TABLE inventory_logs ADD COLUMN order_id INTEGER REFERENCES sales_orders(id);
ALTER TABLE inventory_logs ADD COLUMN reverses_log_id INTEGER REFERENCES inventory_logs(id);
-- A movement can be undone only once.
CREATE UNIQUE INDEX idx_inventory_logs_reverses ON inventory_logs(reverses_log_id);
