// SPDX-License-Identifier: MIT
/**
 * TapeGate circuit designs.
 *
 * Unlike constant comparators (threshold baked into the netlist), TapeGate's
 * comparators take BOTH operands as circuit inputs, so the user's cap is an
 * input — settable at runtime, no re-tape-out when the user changes a cap.
 *
 * Comparator input layout (nIn = 2 * bits):
 *   inputs 0 .. bits-1        value bits, LSB first
 *   inputs bits .. 2*bits-1   cap bits, LSB first
 * Output: 1 when value <= cap, else 0.
 *
 * Algorithm: LSB-to-MSB prefix scan. le_i means "the low i+1 bits of value,
 * read as a number, are <= the low i+1 bits of cap". Per bit i
 * (x = value bit, k = cap bit):
 *   x=0, k=1 -> le' = 1            (this bit already decides it)
 *   x=1, k=0 -> le' = 0            (this bit already decides it)
 *   x=k      -> le' = le           (defer to the lower bits)
 *   le' = (NOT x AND k) OR ((x XNOR k) AND le)
 * After the top bit, le is the full comparison. (This is the two-operand
 * form of the scan ViperX's constant comparators use.)
 */
import { Builder, CONST1 } from "./builder.ts";

export function buildLeComparator(bits: number): Builder {
  if (!Number.isInteger(bits) || bits < 1 || bits > 32) {
    throw new Error("bits must be between 1 and 32");
  }
  const b = new Builder(2 * bits);
  let le: number = CONST1;
  for (let i = 0; i < bits; i++) {
    const x = b.inp(i);
    const k = b.inp(bits + i);
    const decided = b.and(b.inv(x), k);
    const deferred = b.and(b.xnor(x, k), le);
    le = b.or(decided, deferred);
  }
  b.finish(le);
  return b;
}

/**
 * Signal-consensus circuit: 3 binary inputs, output 1 only when all three
 * are 1. This puts a TapeOut circuit inside the strategy decision itself:
 * trend OK AND volatility OK AND liquidity OK -> GO.
 */
export function buildSignalAnd(): Builder {
  const b = new Builder(3);
  const ab = b.and(b.inp(0), b.inp(1));
  b.finish(b.and(ab, b.inp(2)));
  return b;
}
