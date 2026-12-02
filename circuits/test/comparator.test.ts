// SPDX-License-Identifier: MIT
/**
 * Truth-table tests for the two-input comparator.
 *
 * The builder is width-parameterised, so small widths are verified
 * EXHAUSTIVELY over every (value, cap) pair; the production 16-bit width is
 * verified on boundary values (equal, ±1 around the cap, all-zeros,
 * all-ones, single-bit patterns) plus a large seeded random sweep — the
 * cases where a mis-wired high bit or an LSB/MSB mix-up would show up.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildLeComparator } from "../src/comparators.ts";
import { encodeNetlist, validateNetlist, simulate, bitsOf } from "../src/tap02.ts";

function evalLe(bits: number, value: number, cap: number): number {
  const b = buildLeComparator(bits);
  const els = validateNetlist(encodeNetlist(b.els), b.nIn, 1);
  const ins = [...bitsOf(value, bits), ...bitsOf(cap, bits)];
  return simulate(els, b.nIn, 1, ins)[0];
}

test("exhaustive truth table at 4 bits (256 pairs)", () => {
  for (let v = 0; v < 16; v++) {
    for (let k = 0; k < 16; k++) {
      assert.equal(evalLe(4, v, k), v <= k ? 1 : 0, `4-bit: ${v} <= ${k}`);
    }
  }
});

test("exhaustive truth table at 8 bits (65536 pairs)", () => {
  for (let v = 0; v < 256; v++) {
    for (let k = 0; k < 256; k++) {
      assert.equal(evalLe(8, v, k), v <= k ? 1 : 0, `8-bit: ${v} <= ${k}`);
    }
  }
});

test("16-bit boundary values: equal, cap-1, cap+1", () => {
  const caps = [0, 1, 2, 3, 100, 255, 256, 257, 1000, 4095, 4096, 20000, 32767, 32768, 65534, 65535];
  for (const k of caps) {
    const values = new Set([0, 1, 65534, 65535, k, k - 1, k + 1].filter((v) => v >= 0 && v <= 65535));
    for (const v of values) {
      assert.equal(evalLe(16, v, k), v <= k ? 1 : 0, `16-bit: ${v} <= ${k}`);
    }
  }
});

test("16-bit overflow edges", () => {
  assert.equal(evalLe(16, 65535, 65535), 1, "max <= max passes");
  assert.equal(evalLe(16, 65535, 0), 0, "max <= 0 fails");
  assert.equal(evalLe(16, 0, 0), 1, "0 <= 0 passes");
  assert.equal(evalLe(16, 0, 65535), 1, "0 <= max passes");
  // A cap of all-ones passes everything (saturation-safe by construction:
  // callers saturate wider values to 65535, which still passes only if the
  // user's cap really is 65535).
  for (const v of [0, 1, 32768, 65535]) assert.equal(evalLe(16, v, 65535), 1);
});

test("16-bit single-bit patterns (mis-wired high bit detector)", () => {
  for (let i = 0; i < 16; i++) {
    const single = 1 << i;
    assert.equal(evalLe(16, single, single), 1, `bit ${i}: equal passes`);
    assert.equal(evalLe(16, single, single - 1), 0, `bit ${i}: value one above cap fails`);
    if (single > 1) assert.equal(evalLe(16, single - 1, single), 1, `bit ${i}: just below cap passes`);
    // A higher set bit in the value must dominate a cap of all lower bits.
    assert.equal(evalLe(16, single, single - 1), 0, `bit ${i}: dominates lower-bits cap`);
  }
});

test("16-bit seeded random sweep (20000 pairs)", () => {
  let s = 0x2f6e2b1;
  const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) % 65536;
  for (let i = 0; i < 20000; i++) {
    const v = rnd();
    const k = rnd();
    assert.equal(evalLe(16, v, k), v <= k ? 1 : 0, `random: ${v} <= ${k}`);
  }
});
