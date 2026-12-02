import { parseAbi, toHex, type PublicClient } from "viem";
import type { AgentConfig } from "./config.js";

/**
 * TapeOut eval client — the off-chain twin of contracts/src/TapeOutSignal.sol.
 *
 * Calling convention (pinned 2026-12-02 against the live protocol, see
 * docs/EVAL-ABI.md):
 *   processor.eval(uint256 circuitId, bytes inputs) -> bytes outputs
 * Inputs are bit-packed LSB-first (TAP-02 §5): bit i of the input word is
 * circuit input i. Values SATURATE to the circuit width, never truncate.
 * For a 1-output circuit, output bit 0 (outputs[0] & 1) is the verdict.
 *
 * eval is a read call: free, no wallet, no gas. Anyone can replay any
 * verdict — the helpers here also build the OKLink link and the exact
 * `cast call` command for a verdict so judges can reproduce it.
 */

export const processorAbi = parseAbi([
  "function eval(uint256 id, bytes inputs) view returns (bytes outputs)",
  "function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)",
  "function nextId() view returns (uint256)",
  "function TAPEOUT_FEE() view returns (uint256)",
]);

export function saturate(value: bigint, nIn: number): bigint {
  const top = (1n << BigInt(nIn)) - 1n;
  return value > top ? top : value;
}

/** Encode one value of width nIn as eval input bytes (LSB-first). */
export function encodeValue(value: bigint, nIn: number): `0x${string}` {
  const v = saturate(value, nIn);
  const len = Math.ceil(nIn / 8);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = Number((v >> BigInt(8 * i)) & 0xffn);
  return toHex(bytes);
}

/** Encode a two-input comparator call: value in inputs 0..bits-1, cap in inputs bits..2*bits-1. */
export function encodePair(value: bigint, cap: bigint, bits = 16): `0x${string}` {
  const v = saturate(value, bits);
  const c = saturate(cap, bits);
  return encodeValue(v | (c << BigInt(bits)), 2 * bits);
}

/** Encode the 3-signal consensus inputs: trend | volatility<<1 | liquidity<<2. */
export function encodeSignals(trendOk: boolean, volatilityOk: boolean, liquidityOk: boolean): `0x${string}` {
  const v = (trendOk ? 1 : 0) | (volatilityOk ? 2 : 0) | (liquidityOk ? 4 : 0);
  return toHex(new Uint8Array([v]));
}

export interface EvalResult {
  passed: boolean;
  inputs: `0x${string}`;
  outputs: `0x${string}`;
  /** Human-replayable reference: explorer link + the exact cast command. */
  replay: string;
}

export async function evalCircuit(
  client: PublicClient,
  cfg: AgentConfig,
  circuitId: number,
  inputs: `0x${string}`,
): Promise<EvalResult> {
  if (!cfg.processorAddress) throw new Error("TAPEGATE_PROCESSOR_ADDRESS is not configured");
  const outputs = await client.readContract({
    address: cfg.processorAddress,
    abi: processorAbi,
    functionName: "eval",
    args: [BigInt(circuitId), inputs],
  });
  const firstByte = outputs.length >= 4 ? Number.parseInt(outputs.slice(2, 4), 16) : 0;
  return {
    passed: (firstByte & 1) === 1,
    inputs,
    outputs,
    replay:
      `https://www.oklink.com/xlayer/address/${cfg.processorAddress} | ` +
      `cast call ${cfg.processorAddress} "eval(uint256,bytes)(bytes)" ${circuitId} ${inputs} --rpc-url ${cfg.rpcUrl}`,
  };
}

/** The four pre-flight circuit checks, mirroring the Guardian's on-chain ones. */
export async function preflightCircuits(
  client: PublicClient,
  cfg: AgentConfig,
  args: {
    sizeUnits: bigint;
    sizeCap: bigint;
    slippageBps: bigint;
    slippageCapBps: bigint;
    projectedDaily: bigint;
    dailyCap: bigint;
    trendOk: boolean;
    volatilityOk: boolean;
    liquidityOk: boolean;
  },
): Promise<{ bits: number; results: Record<string, EvalResult> }> {
  const [size, slippage, daily, signal] = await Promise.all([
    evalCircuit(client, cfg, cfg.circuitIds.size, encodePair(args.sizeUnits, args.sizeCap)),
    evalCircuit(client, cfg, cfg.circuitIds.slippage, encodePair(args.slippageBps, args.slippageCapBps)),
    evalCircuit(client, cfg, cfg.circuitIds.daily, encodePair(args.projectedDaily, args.dailyCap)),
    evalCircuit(client, cfg, cfg.circuitIds.signal, encodeSignals(args.trendOk, args.volatilityOk, args.liquidityOk)),
  ]);
  let bits = 0;
  if (!size.passed) bits |= 1;
  if (!slippage.passed) bits |= 2;
  if (!daily.passed) bits |= 4;
  if (!signal.passed) bits |= 8;
  return { bits, results: { size, slippage, daily, signal } };
}

/** Decode a Guardian diagnostic bitmask into human-readable failed checks. */
export function decodeBits(bits: number): string[] {
  const failed: string[] = [];
  if (bits & 1) failed.push("size check failed (trade size above your per-trade cap)");
  if (bits & 2) failed.push("slippage check failed (quoted slippage above your cap)");
  if (bits & 4) failed.push("daily check failed (daily spend cap would be exceeded)");
  if (bits & 8) failed.push("signal check failed (strategy consensus circuit said NO)");
  return failed;
}
