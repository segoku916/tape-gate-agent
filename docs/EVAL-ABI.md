# TapeOut `eval` calling convention — pinned

Verified 2026-12-02 (build Day 1) from three independent angles that agree:

1. **Source**: ViperX's open-source `ITapeOut.sol` / `TapeOutSignal.sol` /
   `TapeOutCircuitGuardian.sol` (github.com/ritesh59697/ViperX), which state
   their selectors were checked against the deployed bytecode.
2. **Live reads**: `cast call` against the X Layer factory and the ViperX
   Risk Guardian processor on mainnet (chain 196) — results below.
3. **Fork tests**: `contracts/test/fork/XLayerFork.t.sol` re-runs the same
   reads through this repo's own interfaces and passes (5/5).

## The interface (processor contract, ERC-721 "Circuits")

```solidity
function eval(uint256 id, bytes inputs) external view returns (bytes outputs);
function tapeout(bytes netlist, uint32 nIn, uint32 nOut) external payable returns (uint256 id);
function circuitInfo(uint256 id) external view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount);
function netlist(uint256 id) external view returns (bytes memory);
function nextId() external view returns (uint256);          // latest assigned id (ids start at 1)
function ownerOf(uint256 id) external view returns (address);
function transistorsContract() external view returns (address);
function TAPEOUT_FEE() external view returns (uint256);     // 0.0013 OKB on X Layer
```

## Input/output encoding (TAP-02 §5)

- Bit `i` of the input word is circuit input `i`, packed **least
  significant bit first**: byte `i/8`, bit `i%8`. A 16-bit value `v` is the
  two bytes `[v & 0xff, v >> 8]`.
- Values must be **saturated** to the circuit width, never truncated
  (truncation would let 65537 reach a 16-bit circuit as 1).
- For a 1-output circuit, the verdict is **output bit 0**: `outputs[0] & 1`.
- Missing input bytes read as 0; extra bits are ignored.
- `eval` is a `view` call: free, no wallet, no gas — anyone can replay any
  verdict.

## TapeGate's two-input comparators

`size_le` / `slippage_le` / `daily_le` have **32 inputs**: value in inputs
0–15, cap in inputs 16–31 (each LSB-first). The cap is an input, so users
change caps without re-taping. `signal_and` has 3 inputs (trend, volatility,
liquidity), output = AND of all three.

## Factory (X Layer mainnet)

```solidity
function createCPU(string name, string symbol, string story, uint256 supplyCap, uint256 mintPrice)
    external returns (address transistors);   // NOT payable post-upgrade
function bem() external view returns (address);        // 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952
function deployFee() external view returns (uint256);  // 10,000,000 = 0.1 BEM (BEM has 8 decimals)
function isCPU(address) external view returns (bool);
function cpuCount() external view returns (uint256);   // 470 on 2026-12-02
function cpuAt(uint256) external view returns (address);
```

`createCPU` pulls `deployFee()` of BEM from the caller (approve first) and
returns the **transistors** contract, not the processor — read the new
processor from `cpuAt(cpuCount() - 1)`.

Transistors (ERC-1155, per processor): token id `NAND() = 0`, `LATCH() = 1`.
Post-upgrade `mint(id, amount)` is not payable: it pulls
`mintPrice() * amount + protocolFee()` of BEM (protocolFee = 1,000,000 =
0.01 BEM per mint call on the ViperX processor; mintPrice is set by the
processor creator — ViperX set 0). `tapeout` burns the caller's NAND/LATCH
balance and charges `TAPEOUT_FEE` (0.0013 OKB) in native OKB.

## Live verification log (2026-12-02, https://xlayerrpc.okx.com)

| Call | Result |
|---|---|
| factory `cpuCount()` | 470 |
| factory `bem()` | 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952 (symbol BEM, 8 decimals) |
| factory `deployFee()` | 10,000,000 (0.1 BEM) |
| ViperX processor `circuitInfo(1..4)` | (16, 1, 0, 38/41/37/42 gates) |
| ViperX processor `TAPEOUT_FEE()` | 0.0013 OKB |
| `eval(1, encode(500))` leverage_le K=2000 | `0x01` (pass) |
| `eval(1, encode(2000))` | `0x01` (at cap passes) |
| `eval(1, encode(2001))` | `0x00` (one above fails) |
| `eval(1, encode(2500))` | `0x00` |
| ViperX transistors `mintPrice()` / `protocolFee()` | 0 / 1,000,000 (0.01 BEM) |

## Netlist format (TAP-02)

Signals: 0 = const 0, 1 = const 1, inputs at 2..2+nIn−1, then each element
appends its output(s). Outputs are the **last** nOut signals. Records:
NAND `0x00` + two u24 big-endian input indices (7 bytes); LATCH `0x01` +
one u24; REF `0x02` + 20-byte processor + u64 circuit id + nIn/nOut bytes +
u24 indices. Non-LATCH elements may only reference already-produced
signals. Our circuits are NAND-only; our encoder/decoder/simulator is in
`circuits/src/tap02.ts` and reproduces all 341 published ViperX test
vectors exactly (`circuits/scripts/conformance.ts`).
