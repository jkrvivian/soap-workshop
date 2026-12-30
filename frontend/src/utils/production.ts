import { isMeasured } from "../types/type.ts";

export interface Need {
  material_id: number;
  material_name: string;
  unit: string;
  current_stock: number;
  quantity: number;
}

export interface Shortage {
  material_name: string;
  unit: string;
  missing: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/** One entry per material, so one used in two stages is counted once. */
function combine(needs: Need[]): Need[] {
  const combined = new Map<number, Need>();
  for (const need of needs) {
    const seen = combined.get(need.material_id);
    combined.set(need.material_id, {
      ...need,
      quantity: need.quantity + (seen?.quantity ?? 0),
    });
  }
  return [...combined.values()].filter((n) => n.quantity > 0);
}

/** What is missing to make `times` batches. */
export const shortages = (needs: Need[], times = 1): Shortage[] =>
  combine(needs)
    .map((n) => ({
      material_name: n.material_name,
      unit: n.unit,
      missing: round(n.quantity * times - n.current_stock),
    }))
    .filter((s) => s.missing > 0);

/** How many full batches the stock allows. */
export function possibleBatches(needs: Need[]): number {
  const all = combine(needs);
  if (all.length === 0) return 0;
  // The small addition absorbs noise such as 0.3 / 0.1 = 2.9999999999999996.
  return Math.min(
    ...all.map((n) => Math.floor(n.current_stock / n.quantity + 1e-9)),
  );
}

/** Scales an amount. Counted things such as wrappers round up. */
export const scale = (quantity: number, factor: number, unit: string) =>
  isMeasured(unit)
    ? round(quantity * factor)
    : Math.ceil(round(quantity * factor));

/** Known material cost, and whether every material had one. */
export function batchCost(
  items: { quantity: number; avg_unit_cost: number | null }[],
) {
  return {
    cost: items.reduce(
      (sum, i) => sum + i.quantity * (i.avg_unit_cost ?? 0),
      0,
    ),
    isComplete: items.every((i) => i.avg_unit_cost !== null),
  };
}
