# TapeGate — Day 3 run log (Thu 3 Dec 2026, WIB)

Executed from the dedicated agent wallet
`0x2e69A524fdA9fa745AB7Db34b793a5d231390385` on BSC (chain 56, RPC
`https://bsc-dataseed.binance.org`) and X Layer mainnet (chain 196, RPC
`https://xlayerrpc.okx.com`). Every send was simulated first (`cast call`)
and state-verified after mining. Working envelope: the wallet's BSC funding
was 0.09826919 BNB (≈ $55.19 at the live rate); conversions were capped at
$55 total and ≥ 0.008 BNB was kept as BSC gas reserve throughout.

## Starting state (verified on-chain)

| Chain | Asset | Balance |
|---|---|---|
| BSC | BNB | 0.09826919 |
| BSC | USDT (BEP20, 18 dp) | 0 |
| X Layer | OKB | 0.087672745434707772 |
| X Layer | USDT0 | 0 |
| X Layer | WOKB | 0 |
| X Layer | BEM | 0.14880725 |

## Step 1 — BSC conversion: BNB → USDT (PancakeSwap V2)

Live V2 quote: 1 BNB = 561.67 USDT. Swapped **0.089 BNB → 49.992327532552955643
USDT** (≈ $49.99), exactly the simulated output (`getAmountsOut` +
`swapExactETHForTokens` eth_call both agreed to the wei; `amountOutMinimum`
set at 99% of quote).

| Tx | Hash | Result |
|---|---|---|
| swapExactETHForTokens 0.089 BNB → USDT | `0xe1d63e29d17015c962552c65d15b640854c20fe1f72d7a748587b1eda7b3607d` | status 1, BSC block 137104208, gas 121,828 |

Post-swap: USDT 49.992327532552955643; BNB 0.0092630986 (≥ 0.008 reserve ✓).

## Step 2 — Bridge: USDT (BSC) → USDT0 (X Layer) via Meson

Route verification (before any send):

- XY Finance API unreachable from this VM; Celer's legacy endpoint is gone.
  **Meson** verified instead: developer docs list `bnb` (usdt) and `xlayer`
  (usdt); the Meson contract `0x25aB3Efd52e6470681CE037cD546Dc60726948D3`
  (the address returned by Meson's own relayer API, matching the docs'
  truncated `0x25aB3E...6948D3`) has code on both chains.
- On-chain token registry read directly from the Meson contract:
  `getSupportedTokens()` on BSC includes USDT `0x55d398...7955` at index 34;
  on X Layer includes **USDT0 `0x779Ded0c9e1022225f8E0630b35a9b54bE713736` at
  index 10** (`indexOfToken(USDT0) = 10`). Meson therefore delivers real
  USDT0 on X Layer — the exact token the Guardian demo trades.
- Price quote from the relayer: serviceFee 0, lpFee $0.50, **total fee
  $0.50** (≤ $3 cap ✓); encoded swap decodes to amount 49,990,000 (6-dp
  units), in-token index 34, out-token index 10, chains 0x02ca (BNB) →
  0x00c4 (X Layer).

Execution (approve simulated first; `simpleExecuteSwap` simulated via
eth_call before sending):

| # | Tx | Hash | Result |
|---|---|---|---|
| 1 | USDT `approve` → Meson (49.99) | `0x0e5f29889383551762ead010071c32e3184def7ebbcc941e980c08ef7d106297` | status 1, gas 46,206 |
| 2 | Meson `simpleExecuteSwap(encoded)` | `0xb22fae1fed237725d1f0c173fb97ba652a35a2d221dee8a984631814620c0e9b` | status 1, BSC block 137104726, gas 78,156 |
| 3 | Meson release on X Layer (LP) | `0xaa27d802e7f930546bcb4e51de22de330b384612119ae9b9fbbc1db7f11d793f` | **+49.49 USDT0** to the wallet |

Received **49.49 USDT0** = 49.99 − $0.50 fee, ~1 minute after the source
tx. BSC USDT leftover: 0.002327532552955643 (sub-6-dp dust below Meson's
precision — left untouched).

## Step 3 — Live gated swaps through the Guardian (X Layer)

Demo caps replaced the Day-2 smoke values so the gate reads clearly:
**size 20 / slippage 200 bps / daily 100** (whole-token units of tokenIn).

| # | Tx | Hash | Result |
|---|---|---|---|
| 1 | `setCaps(20, 200, 100)` | `0xcd352af037c20df5234ba924de61dd4dacd19a03430d3d159926962b7277fb2e` | status 1, gas 38,731; `capsOf` verified |
| 2 | USDT0 `approve` → Guardian (15 USDT0) | `0x3ab7844a07bce794d6ff04dba7d1fb7ee36ce93f330b7beff393a0d9007fb0f0` | status 1, gas 53,365 |

Quotes were computed from live pool state (`slot0` + in-range liquidity,
Uniswap V3 fee-500 pool `0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082`,
token0 = USDT0 / token1 = WOKB) and each `executeSwap` was simulated via
eth_call before sending; `amountOutMinimum` = 99% of quote (derived
slippage 100 bps ≤ 200 cap).

| Trade | Tx | Result |
|---|---|---|
| (a) 15 USDT0 → WOKB (compliant, size 15 ≤ 20) | `0x66cf0a07600e2d96ac9c5d2c649816909644668bc5f5c3ff779d4ac9b4cea4c4` | **status 1**, block 77493646, gas 1,748,739; received **0.171646505385984105 WOKB** — exactly the simulated output; `TradeChecked` bits = 0, `TradeExecuted` emitted, `spentToday` = 15 |
| (b) 25 USDT0 → WOKB (oversize, size 25 > 20) | `0xf988069dd28561c58fc94ead21c8bb3fd3f9c221f118d6270091ffd7df336cd6` | **status 0 (reverted)**, block 77493692, gas 1,486,541; balances and `spentToday` unchanged. Reverting with **`TapeGateRejected(1)`** proven twice by eth_call replay of the identical calldata — at current state and at block 77493691 (the exact pre-tx state): revert data `0x21ea67e0…0001` (selector `TapeGateRejected(uint32)`, bits = 1 = BIT_SIZE only; projected daily 15 + 25 = 40 ≤ 100 and slippage 100 ≤ 200 both pass, so the size bit fires alone). First send attempt was aborted pre-broadcast by cast's gas estimation hitting the revert (nonce proof: no tx sent); re-sent with an explicit gas limit — no unknown-outcome retry. |
| (c) 0.171646505385984105 WOKB → USDT0 (compliant sell-back) | `0x7fa3de3b68419d064916fff17a78918a1a5f34dd603fe2a61564eacc27fd98df` | **status 1**, block 77493732, gas 1,694,600; received **14.983541 USDT0** — exactly the quote; WOKB approve tx `0x550b8c6233f50fa680b8b94f18bae7c8b327a7c1d57f6979f9f16d19f2fcf5d2` preceded it |

Round-trip demo cost: 49.49 → 49.473541 USDT0 (−0.016459, two 0.05% pool
fees + price drift between the two fills). All three fills are the demo's
on-chain proof: a pass, a rejection, and a pass back — every verdict
produced by the taped-out circuits on the live Guardian.

## Final state (verified on-chain)

| Chain | Asset | Balance |
|---|---|---|
| BSC | BNB | 0.0092568805 (≥ 0.008 reserve ✓) |
| BSC | USDT dust | 0.002327532552955643 |
| X Layer | OKB | 0.087525883969639699 |
| X Layer | USDT0 | **49.473541** |
| X Layer | WOKB | 0 |
| X Layer | BEM | 0.14880725 |
| X Layer | NAND transistors | 72 |

Wallet nonces: BSC 3, X Layer 18. Guardian caps now (20 / 200 bps / 100),
`spentToday` = 15. Total Day-3 spend: 0.089 BNB converted (of the ≈$55
envelope), $0.50 bridge fee, ≈0.000147 OKB X Layer gas, 0.016459 USDT0
round-trip trading cost. No blockers.
