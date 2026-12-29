import type { Batch, Material } from "../types/type.tsx";

export interface ShoppingItem {
  material: Material;
  /** For planned batches, and for packing the ones still curing. */
  needed: number;
  /** Covers those batches and ends at the low stock limit. */
  toBuy: number;
}

/** Materials that are low, or too few for the batches already decided on. */
export function shoppingList(
  materials: Material[],
  batches: Batch[],
): ShoppingItem[] {
  const needed = new Map<number, number>();
  for (const batch of batches) {
    if (batch.status !== "planned" && batch.status !== "curing") continue;
    for (const item of batch.items) {
      if (item.actual_qty !== null) continue; // already taken out of stock
      const sum = needed.get(item.material_id) ?? 0;
      needed.set(item.material_id, sum + item.planned_qty);
    }
  }
  return materials
    .map((material) => {
      const need = needed.get(material.id) ?? 0;
      const target = need + (material.low_stock_alert ?? 0);
      const missing = target - material.current_stock;
      return {
        material,
        needed: need,
        toBuy: Math.max(0, Math.ceil(missing - 1e-9)),
      };
    })
    .filter((i) => i.toBuy > 0 || i.material.stock_status !== "ok");
}
