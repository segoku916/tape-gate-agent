# TapeGate — DeWEB publish log (Thu 3 Dec 2026, WIB)

Executed from the dedicated agent wallet
`0x2e69A524fdA9fa745AB7Db34b793a5d231390385` on X Layer mainnet
(chain 196, RPC `https://xlayerrpc.okx.com`), on Variou's explicit go
(3 Dec ~09:11 WIB) to fund the publish from the demo USDT0 instead of a
fresh OKB top-up. Every send was simulated first (`cast call`) and
state-verified after mining. The opener `FEE()` was re-read immediately
before the open send: **0.08 OKB exactly, unchanged** — the abort
condition (fee > 0.08) never triggered.

## Starting state (verified on-chain, block 77494906)

| Asset | Balance |
|---|---|
| OKB (native) | 0.087525883969639699 |
| USDT0 | 49.473541 |
| BEM | 0.14880725 |
| NAND transistors (id 0) | 72 |

Wallet nonce 18. Opener `isOpened(processor, 1)` = false;
`accountOf(processor, 1)` = `0xC8888e01dAf0E3386EDD8E1986527067b7535620`.

## Step 1 — Swap USDT0 → OKB (Uniswap V3, WOKB/USDT0 fee-500 pool)

Pool `0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082` read live before the
swap: token0 = USDT0 `0x779Ded0c9e1022225f8E0630b35a9b54bE713736`,
token1 = WOKB `0xe538905cf8410324e03A5A23C1c177a474D59b2b`, fee 500,
tick 231615 (implied OKB ≈ $87.41), liquidity 63,602,506,421,850,999.
`exactInputSingle` simulated via eth_call before sending:
**7.5 USDT0 → 85,817,546,273,932,494 WOKB** (≥ 0.085 target ✓); the real
send used `amountOutMinimum` = 0.085 OKB exactly and filled at the
simulated amount to the wei. SwapRouter02
`0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA`. The received WOKB was
unwrapped (`WOKB.withdraw`) into native OKB in the same step.

| # | Tx | Hash | Result |
|---|---|---|---|
| 1 | USDT0 `approve` → SwapRouter02 (7.5 USDT0) | `0x20d0cc8cc94f1d13ecafcba1c05da345291cacbb8c37a0a7a2486ed5c8294e1c` | status 1, block 77495029, gas 53,365 |
| 2 | `exactInputSingle` 7.5 USDT0 → WOKB | `0xcba471c67a4e535de33cc089eedb32bdc3c75ab566198f96ac18d539b8384299` | status 1, block 77495048, gas 136,631; received **0.085817546273932494 WOKB** |
| 3 | WOKB `withdraw(85817546273932494)` → native OKB | `0xdcb05e6d2c5b501cf794a3c0e00f87d2a3263cb5718246a173c7a6f56f5b5de1` | status 1, block 77495070, gas 34,477 |

Post-Step-1 state (verified): OKB **0.173338940783347720**,
USDT0 **41.973541**, WOKB 0, nonce 21. USDT0 spent: exactly 7.5
(≤ 8 hard cap ✓); OKB gained: +0.085817546273932494 minus ≈0.0000045
gas across the three sends.

## Step 2 — Publish DeWEB (TAP-10)

Path exactly per `deweb/PUBLISH.md`:

| # | Tx | Hash | Result |
|---|---|---|---|
| 4 | Opener `open(processor, 1)`, value 0.08 OKB | `0xfeb68c4a64d069a8d9f66f7f04df112bcaa26c2c3d4ddf56875d8da7ebab47c4` | status 1, block 77495112, gas 167,256; returned the container `0xC8888e01dAf0E3386EDD8E1986527067b7535620` |
| 5 | SiteRegistry `putFile(container, "index.html", "text/html; charset=utf-8", sha256, 15,303 bytes)` | `0x336758fb5a5d067c2879fe6dfa00d265d6accac1bce4440d9a7e7c65d08c0598` | status 1, block 77495152, gas 3,623,100 (per-chunk contract deployment, ~200 gas/byte) |

Opener: `0x536adD8F30f03b69f6fbF29d425A816A0dC50106`. SiteRegistry
(X Layer proxy): `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`.
Container: `0xC8888e01dAf0E3386EDD8E1986527067b7535620`.
Processor: `0xB57A16b229594393D6aed95FD3279442c470De8d`, circuit #1
(`size_le`). The 15,303-byte file fits one 24,000-byte chunk, so a
single `putFile` completed the upload — no `appendChunk` needed.

## Step 3 — Verification (all on-chain, after mining)

- `opener.isOpened(processor, 1)` = **true** ✓
- `SiteRegistry.isOpenedContainer(container)` = **true** ✓; container
  code size 173 bytes (ERC-6551 account deployed) ✓
- `SiteRegistry.fileInfo(container, "index.html")` = size **15,303**,
  contentType **"text/html; charset=utf-8"**, sha256
  **0xfdea6d857064d3a92a60ea02313c7d5f24603bff02c01a40ef4cf408f9a233ad**
  (= the manifest hash), chunkCount **1** ✓
- `SiteRegistry.read(container, "index.html")` returned 15,303 bytes,
  **byte-identical** to `deweb/index.html` (SHA-256 re-computed off the
  read-back: fdea6d85…a233ad) ✓
- `pathCount(container)` = 1; `paths(container)` = ["index.html"] ✓
- Gateway form recorded in PUBLISH.md —
  `https://1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org/` —
  resolves with HTTP 200 and serves the official TapeKit gateway
  bootstrap (the service-worker shell that reads the chain client-side
  and serves the verified on-chain bytes). A non-JS fetch cannot render
  past the bootstrap; the authoritative content proof is the on-chain
  read-back above.
- Published site (gateway form): **1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org**

## Final state (verified on-chain, block 77495217)

| Asset | Balance |
|---|---|
| OKB (native) | **0.093263133659557364** (≥ 0.005 reserve ✓) |
| USDT0 | 41.973541 |
| BEM | 0.14880725 |
| NAND transistors (id 0) | 72 |

Wallet nonce 23 (5 sends this run). Total cost of the publish step:
0.08 OKB fee + ≈0.0000758 OKB gas (open 167,256 + putFile 3,623,100 at
20,000,001 wei/gas). The DeWEB dashboard is live on-chain under circuit
#1's container; no blockers.
