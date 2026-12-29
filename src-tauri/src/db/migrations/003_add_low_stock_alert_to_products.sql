-- Migration 003: per-product low stock limit (materials already have one)
ALTER TABLE products ADD COLUMN low_stock_alert INTEGER;
