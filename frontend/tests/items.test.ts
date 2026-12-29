import assert from "node:assert/strict";
import { test } from "node:test";
import { searchItems } from "../src/utils/items.ts";
import { batchCost } from "../src/utils/production.ts";

const items = [
  { name: "Coconut", current_stock: 5 },
  { name: "Olive", current_stock: 1 },
  { name: "Argan", current_stock: 5 },
];
const names = (...args: [string, "name" | "low" | "high"]) =>
  searchItems(items, ...args).map((i) => i.name);

test("searches and sorts items", () => {
  assert.deepEqual(names("", "name"), ["Argan", "Coconut", "Olive"]);
  assert.deepEqual(names("", "low"), ["Olive", "Argan", "Coconut"]);
  assert.deepEqual(names("", "high"), ["Argan", "Coconut", "Olive"]);
  assert.deepEqual(names(" oLi ", "name"), ["Olive"]);
  assert.equal(items[0].name, "Coconut");
});

test("estimates what a batch costs, and whether that is everything", () => {
  const known = { quantity: 100, avg_unit_cost: 0.5 };
  assert.deepEqual(batchCost([known]), { cost: 50, isComplete: true });
  assert.deepEqual(batchCost([known, { quantity: 1, avg_unit_cost: null }]), {
    cost: 50,
    isComplete: false,
  });
});
