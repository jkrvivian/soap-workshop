import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesCustomer } from "../src/utils/search.ts";

test("finds customers by name or phone", () => {
  const wang = { name: "王小姐 Amy", phone: "0912-345-678" };
  for (const query of ["", "王", "amy", "0912345", "345-678"])
    assert.equal(matchesCustomer(wang, query), true, query);
  for (const query of ["李", "999"])
    assert.equal(matchesCustomer(wang, query), false, query);
  assert.equal(matchesCustomer({ name: "李", phone: null }, "0912"), false);
});
