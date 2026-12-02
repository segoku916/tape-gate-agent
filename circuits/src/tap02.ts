// SPDX-License-Identifier: MIT
/**
 * TAP-02 circuit netlist format and evaluation semantics — independent
 * implementation from the TapeOut TAP-02 specification (CC0), cross-checked
 * against the vectors published with ViperX's open-source circuits
 * (see scripts/conformance.ts).
 *
 * Signal numbering (TAP-02 §2):
 *   signal 0 = constant 0, signal 1 = constant 1,
 *   signals 2 .. 2+nIn-1 = circuit inputs,
 *   each element then appends its output signal(s) in order.
 * The circuit outputs are the LAST nOut signals (TAP-02 §4).
 *
 * Element record encoding:
 *   NAND  0x00, then two u24 big-endian input signal indices (7 bytes total)
 *   LATCH 0x01, then one u24 big-endian input signal index (4 bytes total)
 *   REF   0x02, then 20-byte processor address, u64 BE circuit id,
 *         1-byte nIn, 1-byte nOut, then nIn u24 BE input indices
 *
 * Bit packing (TAP-02 §5): bit i lives in byte i/8 at bit i%8 (LSB first).
 * Missing input bytes read as 0; extra bits are ignored.
 */

export const OP_NAND = 0x00;
export const OP_LATCH = 0x01;
export const OP_REF = 0x02;

export interface Element {
  op: number;
  /** Input signal indices. NAND: [a, b]; LATCH: [d]; REF: one per sub-input. */
  ins: number[];
  /** REF only: 20-byte processor address. */
  cpu?: Uint8Array;
  /** REF only: sub-circuit id. */
  cid?: number;
  /** Number of output signals this element produces (1 except REF). */
  nOut: number;
  /** Index of the first signal this element produces. */
  firstOut: number;
}

function u24be(n: number): [number, number, number] {
  if (!Number.isInteger(n) || n < 0 || n >= 1 << 24) {
    throw new Error(`signal index out of u24 range: ${n}`);
  }
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

export function encodeNetlist(elements: Element[]): Uint8Array {
  const out: number[] = [];
  for (const e of elements) {
    out.push(e.op);
    if (e.op === OP_REF) {
      if (!e.cpu || e.cpu.length !== 20) throw new Error("REF element needs a 20-byte cpu address");
      out.push(...e.cpu);
      const cid = e.cid ?? 0;
      for (let i = 7; i >= 0; i--) out.push(Math.floor(cid / 2 ** (8 * i)) % 256);
      out.push(e.ins.length, e.nOut);
    }
    for (const s of e.ins) out.push(...u24be(s));
  }
  return new Uint8Array(out);
}

export function decodeNetlist(data: Uint8Array, nIn: number): Element[] {
  const els: Element[] = [];
  let p = 0;
  let next = 2 + nIn;
  const take = (k: number): Uint8Array => {
    if (p + k > data.length) throw new Error(`truncated record at byte ${p}`);
    const b = data.slice(p, p + k);
    p += k;
    return b;
  };
  const u24 = (): number => {
    const b = take(3);
    return (b[0] << 16) | (b[1] << 8) | b[2];
  };
  while (p < data.length) {
    const op = take(1)[0];
    let e: Element;
    if (op === OP_NAND) {
      e = { op, ins: [u24(), u24()], nOut: 1, firstOut: next };
    } else if (op === OP_LATCH) {
      e = { op, ins: [u24()], nOut: 1, firstOut: next };
    } else if (op === OP_REF) {
      const cpu = take(20);
      const cidBytes = take(8);
      let cid = 0;
      for (const b of cidBytes) cid = cid * 256 + b;
      const ni = take(1)[0];
      const no = take(1)[0];
      const ins: number[] = [];
      for (let i = 0; i < ni; i++) ins.push(u24());
      e = { op, ins, cpu, cid, nOut: no, firstOut: next };
    } else {
      throw new Error(`unknown opcode 0x${op.toString(16)} at byte ${p - 1}`);
    }
    next += e.nOut;
    els.push(e);
  }
  return els;
}

/**
 * Well-formedness per TAP-02 §3 (combinational subset): every non-LATCH
 * element may only reference signals produced before it; the circuit must
 * produce at least nOut signals beyond the inputs.
 */
export function validateNetlist(data: Uint8Array, nIn: number, nOut: number): Element[] {
  const els = decodeNetlist(data, nIn);
  const nSignals = 2 + nIn + els.reduce((a, e) => a + e.nOut, 0);
  if (nSignals >= 1 << 24) throw new Error("more than 2^24 signals");
  if (nSignals - 2 - nIn < nOut) throw new Error("too few signals for outputs");
  for (const e of els) {
    for (const s of e.ins) {
      const limit = e.op === OP_LATCH ? nSignals : e.firstOut;
      if (s >= limit) {
        throw new Error(`signal ${s} referenced by element at ${e.firstOut} is not available`);
      }
    }
    if (e.op === OP_REF) throw new Error("REF elements are not supported by this validator");
  }
  return els;
}

/**
 * One combinational beat (TAP-02 §4) for NAND-only circuits.
 * Returns the circuit's output bits (the last nOut signals).
 */
export function simulate(
  elements: Element[],
  nIn: number,
  nOut: number,
  inputBits: number[],
): number[] {
  if (inputBits.length !== nIn) throw new Error(`expected ${nIn} input bits, got ${inputBits.length}`);
  const a: number[] = [0, 1, ...inputBits.map((b) => (b ? 1 : 0))];
  for (const e of elements) {
    if (e.op !== OP_NAND) {
      throw new Error("simulator supports NAND-only (combinational) circuits");
    }
    a.push(1 - (a[e.ins[0]] & a[e.ins[1]]));
  }
  return a.slice(a.length - nOut);
}

/** Pack bits LSB-first into bytes (TAP-02 §5). */
export function packBits(bits: number[]): Uint8Array {
  const out = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((v, i) => {
    if (v) out[i >> 3] |= 1 << (i & 7);
  });
  return out;
}

/** Unpack n bits from bytes; missing bytes read as 0 (TAP-02 §5). */
export function unpackBits(data: Uint8Array, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    out.push(i >> 3 < data.length ? (data[i >> 3] >> (i & 7)) & 1 : 0);
  }
  return out;
}

/** Bits of an unsigned value, least significant bit first. */
export function bitsOf(value: number, width: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < width; i++) out.push(Math.floor(value / 2 ** i) % 2);
  return out;
}

export function toHex(data: Uint8Array): string {
  return "0x" + [...data].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function fromHex(hex: string): Uint8Array {
  const h = hex.startsWith("0x") ? hex.slice(2) : hex;
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}
