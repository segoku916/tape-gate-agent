# TapeGate Agent — build log

## Day 1 — Wed 2 Dec 2026 (started a day early; concept's "Day 1" = verification day)

### Verified (evidence in hand)

- **TapeOut `eval` ABI pinned three ways** — ViperX open-source interfaces,
  live `cast call` reads, and this repo's fork tests (5/5) all agree:
  `eval(uint256,bytes) view returns (bytes)`, LSB-first bit packing,
  saturate-never-truncate, verdict = `outputs[0] & 1`. Full record in
  [docs/EVAL-ABI.md](docs/EVAL-ABI.md).
- **Live factory state**: 470 processors; BEM = 0x60e6…3952 (8 decimals);
  processor creation costs `deployFee` = 0.1 BEM pulled in BEM (not OKB);
  transistors mint on a mintPrice-0 processor costs a flat 0.01 BEM
  protocol fee per mint call; `TAPEOUT_FEE` = 0.0013 OKB per tape-out.
- **eval reproduced against ViperX's live circuits**: leverage circuit
  (K=2000) returns 1 for 500 and 2000, 0 for 2001 and 2500.
- **Our TAP-02 simulator is spec-conformant**: it reproduces all 341
  published ViperX test vectors (5 circuits) exactly
  (`circuits/scripts/conformance.ts`).
- **Circuits**: 4 netlists generated — 3 two-input 16-bit comparators
  (208 NAND gates each) + 3-input AND (4 gates). Tests: exhaustive truth
  tables at 4 and 8 bits (65,536 pairs at 8 bits), 16-bit boundaries
  (equal / cap±1 / all-ones / single-bit patterns), 20,000 seeded random
  pairs — 12/12 pass. Two bugs were caught and fixed during Day 1 by
  these tests: an unsound LSB-first flag recurrence (replaced with the
  prefix-comparison scan) and two test-authoring errors.
- **Guardian contract**: compiles (solc 0.8.24, via_ir); 18/18 unit tests
  pass with the mock processor evaluating the REAL generated netlists in
  Solidity; 5/5 fork tests pass against live X Layer state, including the
  shape-discipline check (ViperX's 16-input circuits are refused by
  TapeGate's 32-input slots, loudly).
- **Demo pair pinned**: WOKB/USDT0 fee-500 pool
  0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082 has the deepest in-range
  liquidity (L = 63,891,033,719,085,886); spot ≈ 87.19 USDT0/WOKB. The
  fee-100 pool exists but has zero in-range liquidity.
- **Agent scaffold**: strict-TypeScript clean; dry-run against the live
  pool reads block/price/liquidity correctly (price 87.1914, liquidity
  matching the direct cast read to the digit).
- **Wallet**: fresh dedicated TapeGate wallet created,
  0x2e69A524fdA9fa745AB7Db34b793a5d231390385, balance 0 OKB / 0 BEM.
  Key lives only in `keys/agent-wallet.key` (mode 600, gitignored).

### Assumed / not yet verified

- BEM acquisition route on X Layer (swap/bridge) — to confirm on Day 2;
  the wallet needs ~0.2 BEM + ~0.1 OKB before tape-out.
- Processor creation end-to-end (only the factory reads are verified;
  `createCPU` itself has not been executed — needs funding).
- Whether `mintPrice = 0` is accepted for a new processor (ViperX's
  processor has 0, so it should be; will confirm at creation).
- QuoterV2 address on X Layer not pinned yet; the agent currently quotes
  from pool spot price (scaffold simplification, flagged in code).
- Telegram bot token / chat id not configured yet (skeleton only).
- DeWEB (TAP-10) packaging not started (planned Day 5 per concept).

### Deviations from concept.md

- None of substance. The concept's Day-1 list is complete; the netlist
  generator, Guardian, and agent scaffold (concept Days 2–3) are already
  built locally, ahead of schedule. Tape-out itself remains Day 2 because
  it needs the funded wallet.
- One design refinement vs the concept text: the Guardian derives the
  circuit-judged trade size on-chain from `amountIn` and the token's own
  `decimals()`, so the size check is bound to the real amount rather than
  to an agent-declared number.
