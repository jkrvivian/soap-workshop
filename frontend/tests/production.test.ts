import assert from "node:assert/strict";
import { test } from "node:test";
import { possibleBatches, scale, shortages } from "../src/utils/production.ts";
import { daysBetween, toDay } from "../src/utils/format.ts";

const need = (id: number, stock: number, quantity: number) => ({
  material_id: id,
  material_name: `m${id}`,
  unit: "g",
  current_stock: stock,
  quantity,
});

test("counts full batches and what the next one is missing", () => {
  const needs = [need(1, 1000, 400), need(2, 5000, 100)];
  assert.equal(possibleBatches(needs), 2);
  assert.deepEqual(shortages(needs, 2), []);
  assert.deepEqual(shortages(needs, 3), [
    { material_name: "m1", unit: "g", missing: 200 },
  ]);
  assert.equal(possibleBatches([need(1, 0.3, 0.1)]), 3);
  assert.equal(possibleBatches([]), 0);
});

test("adds up a material used in two stages", () => {
  const needs = [need(1, 100, 60), need(1, 100, 60)];
  assert.equal(possibleBatches(needs), 0);
  assert.equal(shortages(needs)[0].missing, 20);
});

test("scales weights exactly and counted things upwards", () => {
  assert.equal(scale(100, 0.255, "g"), 25.5);
  assert.equal(scale(10, 1.05, "張"), 11);
  assert.equal(scale(10, 0.7, "張"), 7);
  assert.equal(scale(10, 1.05, "條"), 11); // a unit the user added
});

test("counts calendar days", () => {
  assert.equal(daysBetween("2026-12-29", "2027-01-28"), 30);
  assert.equal(daysBetween("2026-12-29", "2026-12-28"), -1);
  assert.equal(toDay(new Date(2026, 0, 5, 0, 30)), "2026-01-05");
});
