import assert from "node:assert/strict";
import { test } from "node:test";
import { formatAmount, toBase, toUnits } from "../src/utils/units.ts";

const kg = { unit: "g", display_unit: "kg" };
const g = { unit: "g", display_unit: null };

test("shows amounts in the chosen unit without losing a gram", () => {
  assert.equal(formatAmount(7351, kg), "7.351 kg");
  assert.equal(formatAmount(500, kg), "0.5 kg");
  assert.equal(formatAmount(7351, g), "7,351 g");
  assert.equal(formatAmount(3, { unit: "條" }), "3 條");
});

test("reads amounts typed in the chosen unit", () => {
  assert.equal(toBase(1.005, kg), 1005);
  assert.equal(toBase(1.005, g), 1.005);
});

test("keeps weight in g and volume in mL", () => {
  assert.deepEqual(toUnits("kg"), kg);
  assert.deepEqual(toUnits("g"), g);
  assert.deepEqual(toUnits("L"), { unit: "mL", display_unit: "L" });
  assert.deepEqual(toUnits("條"), { unit: "條", display_unit: null });
});
