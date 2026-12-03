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

## Day 2 — Thu 3 Dec 2026 (tape-out + Guardian deployment)

Full record with every tx hash: [day2-run-log.md](day2-run-log.md).

- **Funding**: Variou withdrew 0.11793309 OKB from OKX to the agent wallet
  (verified on-chain). Demo principal settled at 50 USDT0, funded later at
  the live-swap stage.
- **BEM route confirmed on X Layer itself** (the Day-1 open item):
  Uniswap V3 BEM/WOKB 1% pool `0x2ccf8aa17f5df9fb5d51c9de12135a913ff29f7a`,
  verified by reading the pool/factory contracts directly (DexScreener
  indexes no X Layer BEM pairs; GeckoTerminal's listing was confirmed
  on-chain before use). Swapped 0.025 OKB → **0.25880725 BEM** via
  SwapRouter02 (native OKB wrapped by the router); received exactly the
  simulated amount.
- **Processor created**: `createCPU` (mintPrice 0 accepted, as expected
  from the ViperX precedent) → processor
  `0xB57A16b229594393D6aed95FD3279442c470De8d`, transistors
  `0x169F50e4aC4cDD78d3C0D14B074cfBeF029Bf1A3`. BEM spent: 0.1 deployFee.
- **Transistors**: one `mint(0, 700)` call → 700 NAND for a flat 0.01 BEM
  protocol fee (per-call, not per-gate — minting in one call matters).
- **All 4 circuits taped out**: size_le = 1, slippage_le = 2, daily_le = 3,
  signal_and = 4; 628 NAND burned, 72 spare. `circuitInfo` matches the
  Day-1 netlists; on-chain `netlist(1)` is byte-identical to the local
  artifact; direct `eval` smoke tests pass below/at/above cap.
- **Guardian deployed** at `0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0`
  (forge script; simulated address == CREATE prediction == deployed
  address), wired via `setCircuits(processor, 1, 2, 3, 4)`.
- **Live verdicts through the Guardian**: with demo caps (1000 / 200 bps /
  5000), `checkTrade` returns 0 for a compliant trade and exactly bits
  1 / 2 / 5 / 8 for size / slippage / size+daily / signal breaches; an
  eth_call simulation of `executeSwap` oversize reverts
  `TapeGateRejected(1)` before any funds move.
- **Final balances**: 0.087672745434707772 OKB (above the 0.08 reserve
  floor), 0.14880725 BEM, 72 NAND.
- Not done: live trading swaps (Day 3, needs the 50 USDT0 principal);
  demo caps from the smoke test are placeholders for the real demo caps.

## Day 3 — Thu 3 Dec 2026 (funding conversion + LIVE gated swaps)

Full record with every tx hash: [day3-run-log.md](day3-run-log.md).

- **Funding**: Variou sent 0.09826919 BNB (≈ $55 envelope) to the agent
  wallet on BSC. Converted ≈ $50 of it, capped at the $55 envelope, keeping
  ≥ 0.008 BNB reserve: PancakeSwap V2 swap 0.089 BNB → **49.992327 USDT**
  (live rate 561.67 USDT/BNB; received exactly the simulated output).
- **Bridge (the Day-2 open item, resolved)**: XY unreachable and Celer's
  legacy API gone; **Meson verified on-chain** — its contract
  `0x25aB3Efd52e6470681CE037cD546Dc60726948D3` registry read directly:
  BSC USDT = index 34, X Layer **USDT0 = index 10**, so Meson delivers real
  USDT0 (not the canonical Tether token). Fee $0.50 total. Bridged 49.99
  USDT → **49.49 USDT0 received in ~1 minute** (source tx
  `0xb22fae…c0e9b`, release tx `0xaa27d8…93f`).
- **Demo caps set for real**: `setCaps(20, 200 bps, 100)` — a ~$20
  per-trade size cap so the gate's verdicts read clearly on-chain.
- **LIVE gated swaps through the Guardian — the demo's on-chain proof**:
  - (a) 15 USDT0 → WOKB, compliant: **filled**, exactly the simulated
    0.171646505385984105 WOKB, `TradeChecked` bits = 0 (`0x66cf0a…4c4`).
  - (b) 25 USDT0 → WOKB, oversize: **reverted on-chain** (`0xf98806…cd6`,
    status 0); eth_call replay of the identical calldata at the exact
    pre-tx block proves the revert is **`TapeGateRejected(1)`** — the size
    circuit alone fired (daily/slippage/signals all passed). No funds moved.
  - (c) WOKB → USDT0 sell-back: **filled**, exactly the quoted 14.983541
    USDT0 (`0x7fa3de…8df`).
  - Every fill matched its pre-send simulation to the wei; round-trip cost
    0.016459 USDT0.
- **Final balances**: BSC 0.0092568805 BNB + 0.002328 USDT dust; X Layer
  0.0875258840 OKB, **49.473541 USDT0**, 0 WOKB, 0.14880725 BEM, 72 NAND.
- Not done: dashboard/DeWEB packaging, demo video, submission (deadline
  7 Dec 23:59 UTC, provisional).

## Day 4 — Thu 3 Dec 2026 (dashboard, DeWEB package, video, submission package — ahead of schedule)

Executed early at Variou's instruction ("eksekusi sekarang saja") so the
remaining days are buffer. Nothing was submitted; nothing was uploaded.

- **Dashboard** (`dashboard/index.html`): a single self-contained static
  page (no external assets, no libraries — a hand-rolled JSON-RPC client),
  GitHub Pages-ready. It reads LIVE X Layer state via public RPC
  (xlayerrpc.okx.com, rpc.xlayer.tech fallback): `circuitInfo(1–4)` +
  `nextId()` on the processor, `circuits()` / `capsOf(wallet)` /
  `dayIndex()` / `spentOnDay()` on the Guardian, and balances (OKB,
  USDT0, WOKB — read via the pool's `token1()`, BEM, spare NAND). The
  Day-3 verdict trail (fill / `TapeGateRejected(1)` / sell-back) is shown
  with OKLink links. Verified: JS syntax-checked, served locally (HTTP
  200), and every read the page performs was exercised against the live
  chain first (caps 20 / 200 bps / 100, spentToday 15, circuit shapes
  32/1/0/208 ×3 and 3/1/0/4, balances matching the Day-3 final state).
- **DeWEB (TAP-10) package** (`deweb/`): the dashboard packaged as a
  single-file DeWEB site + `deweb.manifest.json` (SHA-256
  fdea6d85…a233ad, 15,303 bytes — one ~24 KB chunk). The publish fee was
  checked on-chain first: X Layer container opener
  `0x536adD8F30f03b69f6fbF29d425A816A0dC50106`, `FEE()` read live =
  **0.08 OKB exactly**; container for circuit #1 =
  `0xC8888e01dAf0E3386EDD8E1986527067b7535620`, `isOpened` = false.
  **Publish HELD**: the fee alone is 91.4 % of the wallet's 0.0875258840
  OKB and would leave 0.007526 OKB before `open()` gas and the
  SiteRegistry upload transaction(s) — inside a 0.0025 OKB margin of the
  ≥0.005 OKB reserve floor, with no working headroom left for the
  remaining event days. Full math + the later publish path in
  `deweb/PUBLISH.md`. **OKB spent on Day 4: 0.**
- **Demo video** (`demo-video.mp4`): rendered programmatically
  (`video/build_video.py`, PIL + ffmpeg, SettleAgent pattern) from the
  real Day-2/Day-3 records only — problem → circuits taped out → Guardian
  wired → compliant fill → oversize **rejected** → sell-back, with the
  real tx hashes. ffprobe-verified: **102.5 s (1:43), 1920×1080, h264**,
  silent. Frames visually checked (an early cut had two cards
  overflowing their borders; fixed and re-rendered).
- **Submission package** (`submission-package.md`): complete OKX Build X
  form text, send-ready — product description, target users + reach,
  revenue model, why users pay/stay, TapeOut usage (processor + circuit
  IDs + Guardian + example txs), built-during-the-event statement, repo
  link, and the YouTube title + description. Only `[VIDEO LINK]` and
  `[DASHBOARD LINK]` remain open — they depend on Variou's upload/hosting
  choices. The form itself is **not** submitted; that is Variou's review
  step (target 7 Dec evening WIB; deadline 7 Dec 23:59 UTC).
- README status section updated for Days 3–4. Note: this working copy has
  no `.git` (the GitHub repo lives elsewhere), so no local commits were
  made and nothing was pushed.

## Day 4 (continued) — Thu 3 Dec 2026: DeWEB PUBLISHED (funded from demo USDT0)

- Variou's explicit go (~09:11 WIB): fund the publish from the demo
  principal instead of a fresh OKB top-up. Full record:
  `deweb-publish-log.md`.
- **Swap:** 7.5 USDT0 → 0.085817546273932494 WOKB via SwapRouter02 on the
  WOKB/USDT0 fee-500 pool (simulated first: out = the fill to the wei;
  `amountOutMinimum` = 0.085), then `WOKB.withdraw` → native OKB.
  Post-swap OKB 0.173338940783347720; USDT0 left 41.973541.
  Txs: approve `0x20d0cc…94e1c`, swap `0xcba471…84299`,
  withdraw `0xdcb05e…5de1`.
- **Publish:** opener `FEE()` re-read immediately before sending =
  0.08 OKB exactly (unchanged). `open(processor, 1)` with 0.08 OKB
  (tx `0xfeb68c…47c4`) → container
  `0xC8888e01dAf0E3386EDD8E1986527067b7535620` opened; then one
  `putFile` on the X Layer SiteRegistry
  `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6` wrote `index.html`
  (15,303 bytes, one chunk, tx `0x336758…0598`, gas 3,623,100).
- **Verified:** `isOpened` = true on opener and registry;
  `fileInfo` = (15,303, "text/html; charset=utf-8", SHA-256
  fdea6d85…a233ad, 1 chunk); `read()` back is **byte-identical** to
  `deweb/index.html`; gateway form
  `1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org` resolves
  (HTTP 200, official gateway bootstrap). The [DASHBOARD LINK] slot in
  the submission package can now use that gateway address.
- **Final balances:** OKB **0.093263133659557364** (reserve floor
  cleared), USDT0 41.973541, BEM 0.14880725, NAND 72. Publish cost:
  0.08 OKB fee + ≈0.0000758 OKB gas.
