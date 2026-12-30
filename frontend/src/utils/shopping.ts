import type { Batch, Lot, Material } from "../types/type.ts";

export interface ShoppingItem {
  material: Material;
  /** Stock that has not expired. */
  usable: number;
  /** Still on the shelf, but past its date. */
  expired: number;
  /** For planned batches, and for packing the ones still curing. */
  needed: number;
  /** Covers those batches and ends at the low stock limit. */
  toBuy: number;
}

/** Materials that are low, or too few for the batches already decided on. */
export function shoppingList(
  materials: Material[],
  batches: Batch[],
  lots: Lot[],
  today: string,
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
  const expired = new Map<number, number>();
  for (const lot of lots) {
    // A lot can still be used on its last day, as in ExpiryLabel.
    if (lot.expires_on === null || lot.expires_on >= today) continue;
    const sum = expired.get(lot.material_id) ?? 0;
    expired.set(lot.material_id, sum + lot.qty_remaining);
  }
  return materials
    .map((material) => {
      const need = needed.get(material.id) ?? 0;
      const limit = material.low_stock_alert ?? 0;
      const gone = expired.get(material.id) ?? 0;
      // Rounded like the backend does, so 0.3 - (0.1 + 0.2) is 0.
      const usable = Number((material.current_stock - gone).toFixed(6));
      const missing = need + limit - usable;
      return {
        material,
        usable,
        expired: gone,
        needed: need,
        toBuy: Math.max(0, Math.ceil(missing - 1e-9)),
      };
    })
    .filter(
      // Not stock_status: that counts expired stock too.
      (i) => i.toBuy > 0 || i.usable <= (i.material.low_stock_alert ?? 0),
    );
}
