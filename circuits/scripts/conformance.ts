// SPDX-License-Identifier: MIT
/**
 * Cross-implementation conformance check: run OUR TAP-02 simulator over the
 * published ViperX circuit artifacts (netlists + stored test vectors) and
 * confirm our simulator reproduces every stored output. This validates our
 * encoder/decoder/simulator against an independent implementation of the
 * same specification — the same netlists that run on X Layer mainnet.
 *
 * Usage: node scripts/conformance.ts [path-to-viperx-circuits-dir]
 * Default: ../../refs/ViperX/contracts/tapeout/circuits (local reference clone)
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodeNetlist, simulate, unpackBits, fromHex } from "../src/tap02.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const dir =
  process.argv[2] ?? join(HERE, "..", "..", "..", "refs", "ViperX", "contracts", "tapeout", "circuits");

let totalVectors = 0;
let files = 0;
for (const name of readdirSync(dir).filter((f) => f.endsWith(".json"))) {
  const art = JSON.parse(readFileSync(join(dir, name), "utf8"));
  if (!art.netlist || !art.inputs || !art.outputs) continue;
  const els = decodeNetlist(fromHex(art.netlist), art.nIn);
  art.inputs.forEach((inputHex: string, i: number) => {
    const ins = unpackBits(fromHex(inputHex), art.nIn);
    const got = simulate(els, art.nIn, art.nOut, ins);
    const want = unpackBits(fromHex(art.outputs[i]), art.nOut);
    if (JSON.stringify(got) !== JSON.stringify(want)) {
      console.error(`MISMATCH ${name} vector ${i}: got ${got}, want ${want}`);
      process.exit(1);
    }
    totalVectors++;
  });
  files++;
  console.log(`${name}: ${art.inputs.length} vectors OK (nIn=${art.nIn}, gates=${art.gates})`);
}
console.log(`conformance: ${totalVectors} vectors across ${files} published circuits reproduced exactly`);
