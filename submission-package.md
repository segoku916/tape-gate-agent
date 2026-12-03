<!-- SPDX-License-Identifier: MIT -->
# TapeGate Agent — OKX Build X submission package

**Event:** X Layer TapeOut Accelerate (OKX Build X series)
**Form:** https://web3.okx.com/xlayer/build-x-series — submit before 7 Dec 2026, 23:59 UTC
**Status:** send-ready. The dashboard link is the live DeWEB gateway
(published 3 Dec 2026). The only field still open is **[VIDEO LINK]**,
which depends on Variou's YouTube upload.
Everything else is final text — copy each block into the matching form field.

---

## Project name

TapeGate Agent

## One-liner

A non-custodial spot-rebalancing agent on X Layer whose every trade must first pass the user's own TapeOut circuits — risk limits enforced by immutable on-chain logic gates the agent itself cannot override.

## Product / service description

TapeGate Agent watches a user's chosen X Layer pair (default WOKB/USDT0 on Uniswap V3), computes simple strategy signals (trend, volatility, pool liquidity) off-chain, and rebalances the user's wallet toward a target allocation. Before any swap executes, a Solidity Guardian contract evaluates the trade against four TapeOut circuits taped out on the project's own processor on X Layer mainnet:

- `size_le` (circuit #1) — trade size ≤ the user's per-trade cap
- `slippage_le` (circuit #2) — quoted slippage ≤ the user's cap in bps
- `daily_le` (circuit #3) — cumulative spend today + trade size ≤ the user's daily cap (the Guardian tracks the counter; the circuit does the comparison)
- `signal_and` (circuit #4) — trend OK **and** volatility OK **and** liquidity OK → GO

All four are real NAND netlists (628 gates total) evaluated through the processor's `eval`. The caps are circuit *inputs*, so users set and change their own limits without any re-tape-out. If any circuit outputs 0, the Guardian reverts with `TapeGateRejected(bits)` — a diagnostic bitmask naming the failed check (1 size · 2 slippage · 4 daily · 8 signal) — no funds move, and the rejection names exactly which gate stopped the trade. The agent code implements Telegram alert and command handlers as the control surface (rejection alerts naming the gate; set caps, pause, resume, status), and a live dashboard shows every verdict. To be precise about what the mainnet proof below exercised: the live trades were executed via scripts driving the Guardian directly — the Guardian-enforced, circuit-checked trades are the proven core; the Telegram handlers are implemented in the agent code but no production bot was configured for the demo. Anyone — user, judge, auditor — can re-run the same `eval` calls for free and reproduce every verdict. The agent literally cannot trade outside the rules its user taped out.

This is already proven on mainnet, not mocked: on 3 Dec 2026 the Guardian executed a compliant 15 USDT0 → WOKB swap, rejected an oversize 25 USDT0 swap on-chain with `TapeGateRejected(1)`, and executed the sell-back — every fill matching its pre-trade simulation to the wei (tx hashes in the TapeOut section below).

Unlike a custodial trading vault, TapeGate is non-custodial spot rebalancing: funds stay in the user's wallet, the swap output goes straight back to the user, and revoking the agent's executor authorization is the pause button.

## Target users — and how we reach them

**Who:** X Layer / OKX Wallet retail users holding OKB and stablecoins who rebalance manually today and are afraid of runaway bots; and small agent builders who want a ready-made, verifiable guardrail layer instead of hand-rolled risk checks.

**Reach:** (1) OKX Web3 / X Layer community channels and the TapeOut ecosystem, whose weekly reports actively showcase new circuit and DeWEB projects; (2) a DeWEB-hosted live demo anyone can open in a browser and verify against the chain; (3) an X thread walking through the real on-chain rejection — a trade stopped by a circuit is a screenshot-able, independently verifiable event, and that verifiability is the marketing.

## Revenue model

Free while in beta (the demo runs on the project's own wallet with small amounts). Post-hackathon: (a) a 0.1% fee on executed rebalances routed through the Guardian, waived below a size threshold; (b) a "Guardrail Templates" pack for other agent builders — pre-designed, documented circuit sets (conservative / balanced / aggressive) taped out per customer; (c) later, a pro tier for multi-wallet / multi-pair monitoring.

## Why users pay — and why they stay

The circuits are immutable and *theirs*: switching away means re-taping their safety rules somewhere else. Every verdict is independently verifiable on-chain, which compounds trust over time — competitors' bots ask for trust, TapeGate's cannot cheat. The Telegram control interface and the always-on verdict dashboard keep the product present without demanding attention. The moat is verifiable restraint.

## TapeOut usage (circuit project — processor address + circuit IDs)

- **TapeOut factory (X Layer):** 0x1f09daefa827f02cbb40967cc91b259763760761
- **TapeGate processor:** 0xB57A16b229594393D6aed95FD3279442c470De8d
- **Circuits on this processor:** #1 `size_le` (32-in/1-out, 208 NAND gates) · #2 `slippage_le` (32-in/1-out, 208 gates) · #3 `daily_le` (32-in/1-out, 208 gates) · #4 `signal_and` (3-in/1-out, 4 gates)
- **Transistors (TGATE, ERC-1155):** 0x169F50e4aC4cDD78d3C0D14B074cfBeF029Bf1A3 — 700 NAND minted, 628 burned in tape-out, 72 spare
- **TapeGateGuardian:** 0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0 — evaluates all four circuits via `processor.eval` before routing any swap to Uniswap V3 SwapRouter02 (0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA); demo pair WOKB/USDT0 fee-500 pool 0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082
- **DeWEB (TAP-10):** the verdict dashboard was **published as a TAP-10 DeWEB site on 3 Dec 2026** and is live at https://1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org/ — hosted in the container of circuit #1 (container 0xC8888e01dAf0E3386EDD8E1986527067b7535620, opened for the 0.08 OKB opener fee). The published content's SHA-256 (fdea6d857064d3a92a60ea02313c7d5f24603bff02c01a40ef4cf408f9a233ad) matches the manifest in the repo (`deweb/`), and the on-chain read-back of the published file is byte-identical to the packaged dashboard.
- **Example transactions (X Layer mainnet, 3 Dec 2026):**
  - Processor created: 0xaa30aa244fd26773f1f023e3d45b3d1c8f64e26cd32dc012267e11511e97caf9
  - Guardian deployed: 0x9dc347b963d2c8b23df343aeb74e830ef69365596a12a89971d3e70440d66f4d
  - PASS — 15 USDT0 → 0.171646505385984105 WOKB: 0x66cf0a07600e2d96ac9c5d2c649816909644668bc5f5c3ff779d4ac9b4cea4c4
  - REJECTED — 25 USDT0 oversize, reverted `TapeGateRejected(1)`: 0xf988069dd28561c58fc94ead21c8bb3fd3f9c221f118d6270091ffd7df336cd6
  - PASS — sell-back 0.171647 WOKB → 14.983541 USDT0: 0x7fa3de3b68419d064916fff17a78918a1a5f34dd603fe2a61564eacc27fd98df

## What was built during the event (2–7 Dec 2026)

Built new during the event: the entire TapeOut layer — a TAP-02 netlist generator and simulator (truth-table-proven, conformance-checked against the published TapeOut reference vectors), the four circuits, the processor creation and tape-out on X Layer mainnet; the TapeGateGuardian contract (18 unit tests running the real netlists in Solidity, 5 fork tests against live X Layer state); the X Layer port of the agent (chain config, WOKB/USDT0 handling, OKB gas management, BSC→X Layer funding via PancakeSwap + Meson bridge); the circuit-verdict UX (diagnostic-bitmask decoding, live verdict dashboard, DeWEB TAP-10 packaging); and the live mainnet demonstration itself (funding, tape-out, deployment, gated swaps including a deliberate on-chain rejection).

Reused from the author's earlier hackathon projects, declared as such: the agent loop skeleton, market-data polling, SMA strategy shape, and Telegram/dashboard patterns (from HSKSwap Agent, HashKey Chain Horizon, and HL Paper Trader, Even Realities).

## Links

- **Repository:** https://github.com/segoku916/tape-gate-agent
- **Dashboard (live verdicts, reads X Layer mainnet):** https://1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org/
- **Demo video (1:43):** [VIDEO LINK]
- **Receiving wallet (self-custodial, X Layer):** 0x2e69A524fdA9fa745AB7Db34b793a5d231390385

---

## YouTube upload — title

TapeGate Agent — The Trading Bot That Cannot Break Your Rules (X Layer TapeOut)

## YouTube upload — description

Trading bots ask you to trust their code. TapeGate Agent moves the rules out of the bot entirely: the user's risk limits are TapeOut circuits — immutable NAND netlists on X Layer mainnet — and a Guardian contract runs processor.eval() on all four before any swap. One failed check and the trade reverts on-chain with TapeGateRejected(bits), naming the gate that stopped it.

This video replays the real mainnet runs of 3 Dec 2026: the tape-out of four circuits (628 NAND gates), the Guardian deployment, and three live gated swaps — a compliant fill, an oversize swap rejected on-chain by the size circuit, and the sell-back. Every hash is real and checkable on OKLink.

Processor: 0xB57A16b229594393D6aed95FD3279442c470De8d (circuits #1 size_le · #2 slippage_le · #3 daily_le · #4 signal_and)
Guardian: 0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0
PASS trade: https://www.oklink.com/xlayer/tx/0x66cf0a07600e2d96ac9c5d2c649816909644668bc5f5c3ff779d4ac9b4cea4c4
REJECTED trade: https://www.oklink.com/xlayer/tx/0xf988069dd28561c58fc94ead21c8bb3fd3f9c221f118d6270091ffd7df336cd6
Sell-back: https://www.oklink.com/xlayer/tx/0x7fa3de3b68419d064916fff17a78918a1a5f34dd603fe2a61564eacc27fd98df

Code: https://github.com/segoku916/tape-gate-agent
Built for the X Layer TapeOut Accelerate hackathon (OKX Build X).

#XLayer #TapeOut #OKX #AIagents #DeFi
