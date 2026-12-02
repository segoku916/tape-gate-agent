// SPDX-License-Identifier: MIT
/** Exhaustive truth table for the 3-signal consensus circuit. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSignalAnd } from "../src/comparators.ts";
import { encodeNetlist, validateNetlist, simulate } from "../src/tap02.ts";

test("signal_and: exhaustive over all 8 input combinations", () => {
  const b = buildSignalAnd();
  const els = validateNetlist(encodeNetlist(b.els), b.nIn, 1);
  for (let mask = 0; mask < 8; mask++) {
    const ins = [(mask >> 0) & 1, (mask >> 1) & 1, (mask >> 2) & 1];
    const want = mask === 0b111 ? 1 : 0;
    assert.equal(simulate(els, b.nIn, 1, ins)[0], want, `inputs ${ins.join("")}`);
  }
});
