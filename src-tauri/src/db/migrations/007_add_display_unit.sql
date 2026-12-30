-- Migration 007: show a material in kg or L
-- Amounts stay in g and mL. Empty means they are shown in that unit too.
ALTER TABLE materials ADD COLUMN display_unit TEXT CHECK (
    display_unit IS NULL
    OR (unit = 'g' AND display_unit = 'kg')
    OR (unit = 'mL' AND display_unit = 'L')
);
