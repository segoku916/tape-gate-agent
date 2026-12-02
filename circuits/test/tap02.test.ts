// SPDX-License-Identifier: MIT
/** Format-level tests: packing, encode/decode round-trips, §3 validation. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  packBits,
  unpackBits,
  encodeNetlist,
  decodeNetlist,
  validateNetlist,
  bitsOf,
} from "../src/tap02.ts";
import { buildLeComparator, buildSignalAnd } from "../src/comparators.ts";

test("pack/unpack round-trip, LSB first", () => {
  const bits = bitsOf(2000, 16); // 2000 = 0x07D0, the ViperX leverage boundary value
  const packed = packBits(bits);
  assert.equal(packed.length, 2);
  assert.equal(packed[0], 0xd0);
  assert.equal(packed[1], 0x07);
  assert.deepEqual(unpackBits(packed, 16), bits);
});

test("unpack reads missing bytes as 0", () => {
  assert.deepEqual(unpackBits(new Uint8Array([0x01]), 16), [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

test("encode/decode round-trip preserves every element", () => {
  for (const b of [buildLeComparator(16), buildSignalAnd()]) {
    const bytes = encodeNetlist(b.els);
    const decoded = decodeNetlist(bytes, b.nIn);
    assert.equal(decoded.length, b.els.length);
    decoded.forEach((e, i) => {
      assert.equal(e.op, b.els[i].op);
      assert.deepEqual(e.ins, b.els[i].ins);
      assert.equal(e.firstOut, b.els[i].firstOut);
    });
    // 7 bytes per NAND record.
    assert.equal(bytes.length, b.els.length * 7);
  }
});

test("validator rejects a forward reference (signal not yet produced)", () => {
  // One NAND reading signal 99, which does not exist in a 2-input circuit.
  const bad = new Uint8Array([0x00, 0x00, 0x00, 0x63, 0x00, 0x00, 0x02]);
  assert.throws(() => validateNetlist(bad, 2, 1), /not available/);
});

test("generated circuits are well-formed with output as the last signal", () => {
  for (const b of [buildLeComparator(16), buildSignalAnd()]) {
    const els = validateNetlist(encodeNetlist(b.els), b.nIn, 1);
    const last = els[els.length - 1];
    assert.equal(last.firstOut, 2 + b.nIn + els.length - 1);
  }
});
