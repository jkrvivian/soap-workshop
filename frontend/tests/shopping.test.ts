import assert from "node:assert/strict";
import { test } from "node:test";
import type { Batch, Material } from "../src/types/type.tsx";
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

const list = (materials: Material[], batches: Batch[] = []) =>
  shoppingList(materials, batches).map((i) => [i.material.id, i.toBuy]);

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
