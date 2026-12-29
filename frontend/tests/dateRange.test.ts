import assert from "node:assert/strict";
import { test } from "node:test";
import { isInDayRange } from "../src/utils/dateRange.ts";

// Node applies a changed TZ at run time, so this works on every platform.
process.env.TZ = "Asia/Taipei";

const day = "2026-01-10";

test("a one-day range covers the whole local day", () => {
  assert.equal(isInDayRange("2026-01-10T00:00:00+08:00", day, day), true);
  assert.equal(isInDayRange("2026-01-10T07:00:00+08:00", day, day), true);
  assert.equal(isInDayRange("2026-01-10T23:59:59+08:00", day, day), true);
  assert.equal(isInDayRange("2026-01-09T23:59:59+08:00", day, day), false);
  assert.equal(isInDayRange("2026-01-11T00:00:00+08:00", day, day), false);
});

test("empty bounds are open", () => {
  assert.equal(isInDayRange("2026-01-10T07:00:00+08:00", "", ""), true);
  assert.equal(isInDayRange("2026-01-10T07:00:00+08:00", day, ""), true);
  assert.equal(isInDayRange("2026-01-11T07:00:00+08:00", "", day), false);
});
