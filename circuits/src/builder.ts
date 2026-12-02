// SPDX-License-Identifier: MIT
/**
 * NAND netlist builder. Signal indices follow TAP-02 §2 numbering:
 * 0 = constant 0, 1 = constant 1, inputs at 2..2+nIn-1, then each NAND
 * element appends exactly one new signal.
 *
 * Every composite gate (INV/AND/OR/XOR) is built from NANDs only, so the
 * emitted netlist contains nothing but 0x00 records.
 */
import { OP_NAND, type Element } from "./tap02.ts";

export const CONST0 = 0;
export const CONST1 = 1;

export class Builder {
  readonly els: Element[] = [];
  readonly nIn: number;

  constructor(nIn: number) {
    this.nIn = nIn;
  }

  /** Signal index of circuit input i. */
  inp(i: number): number {
    if (i < 0 || i >= this.nIn) throw new Error(`input ${i} out of range (nIn=${this.nIn})`);
    return 2 + i;
  }

  nand(a: number, b: number): number {
    const idx = 2 + this.nIn + this.els.length;
    this.els.push({ op: OP_NAND, ins: [a, b], nOut: 1, firstOut: idx });
    return idx;
  }

  inv(a: number): number {
    return this.nand(a, a);
  }

  and(a: number, b: number): number {
    return this.inv(this.nand(a, b));
  }

  or(a: number, b: number): number {
    return this.nand(this.inv(a), this.inv(b));
  }

  xor(a: number, b: number): number {
    const t = this.nand(a, b);
    return this.nand(this.nand(a, t), this.nand(b, t));
  }

  xnor(a: number, b: number): number {
    return this.inv(this.xor(a, b));
  }

  /**
   * TAP-02 takes the circuit outputs as the LAST signals, so the designated
   * output must be produced by the final element. If it is not, append a
   * double inversion (logically a no-op) to move it to the end.
   */
  finish(output: number): number {
    const last = 2 + this.nIn + this.els.length - 1;
    if (output !== last) {
      return this.inv(this.inv(output));
    }
    return output;
  }

  get gateCount(): number {
    return this.els.length;
  }
}
