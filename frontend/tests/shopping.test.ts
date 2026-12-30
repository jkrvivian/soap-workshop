import assert from "node:assert/strict";
import { test } from "node:test";
import type { Batch, Lot, Material } from "../src/types/type.ts";
import { shoppingList } from "../src/utils/shopping.ts";

const material = (id: number, stock: number, limit: number | null) =>
  ({
    id,
    current_stock: stock,
    low_stock_alert: limit,
    stock_status: stock <= 0 ? "out" : limit && stock <= limit ? "low" : "ok",
  }) as Material;

const batch = (
  status: Batch["status"],
  items: [id: number, planned: number, actual: number | null][],
) =>
  ({
    status,
    items: items.map(([material_id, planned_qty, actual_qty]) => ({
      material_id,
      planned_qty,
      actual_qty,
    })),
  }) as Batch;

const lot = (material_id: number, left: number, expires_on: string | null) =>
  ({ material_id, qty_remaining: left, expires_on }) as Lot;

const TODAY = "2026-06-15";

const list = (materials: Material[], batches: Batch[] = [], lots: Lot[] = []) =>
  shoppingList(materials, batches, lots, TODAY).map((i) => [
    i.material.id,
    i.toBuy,
  ]);

test("lists low materials and what decided batches still need", () => {
  assert.deepEqual(list([material(1, 100, 500), material(2, 900, 500)]), [
    [1, 400],
  ]);
  const batches = [
    batch("planned", [[1, 700, null]]),
    batch("curing", [
      [1, 700, 700],
      [2, 12, null],
    ]),
    batch("cancelled", [[1, 9999, null]]),
  ];
  const materials = [material(1, 1000, 500), material(2, 5, null)];
  assert.deepEqual(list(materials, batches), [
    [1, 200],
    [2, 7],
  ]);
  // Nothing left and no limit: listed, but the amount is up to the user.
  assert.deepEqual(list([material(3, 0, null)]), [[3, 0]]);
});

test("does not count expired stock as usable", () => {
  const lots = [
    lot(1, 500, "2026-06-14"),
    lot(2, 300, "2026-06-14"),
    lot(2, 100, "2026-01-01"),
    lot(2, 600, "2026-06-15"), // still good on its last day
    lot(3, 500, null),
    lot(4, 0.1, "2026-06-14"),
    lot(4, 0.2, "2026-06-14"),
  ];
  const materials = [
    material(1, 500, null), // everything has expired
    material(2, 1000, 700),
    material(3, 500, null),
    material(4, 0.3, null),
  ];
  assert.deepEqual(list(materials, [], lots), [
    [1, 0],
    [2, 100],
    [4, 0],
  ]);
  const [, second] = shoppingList(materials, [], lots, TODAY);
  assert.deepEqual([second.usable, second.expired], [600, 400]);

  // Batches can't use it either.
  const batches = [batch("planned", [[1, 200, null]])];
  assert.deepEqual(list([materials[0]], batches, lots), [[1, 200]]);
});
