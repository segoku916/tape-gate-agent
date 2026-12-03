# TapeGate — Day 2 run log (Thu 3 Dec 2026, WIB)

Executed from the dedicated agent wallet
`0x2e69A524fdA9fa745AB7Db34b793a5d231390385` on X Layer mainnet (chain 196,
RPC `https://xlayerrpc.okx.com`). Every send was simulated/previewed first
(`cast call` / forge script simulation) and state-verified after mining.
No live trading swaps were executed (demo USDT0 principal is a later step).

## Starting state (verified on-chain ~05:55 WIB, block 77483153)

| Asset | Balance |
|---|---|
| OKB | 0.11793309 |
| BEM | 0 |
| NAND (transistors id 0) | 0 |
| Wallet nonce | 0 |

## Step 1 — BEM acquisition

Route search: DexScreener indexes **no** X Layer BEM pairs; GeckoTerminal
listed a BEM/WOKB Uniswap V3 pool. Verified the pool **directly on-chain**
(not the indexer label): pool `0x2ccf8aa17f5df9fb5d51c9de12135a913ff29f7a`
has factory = Uniswap V3 factory `0x4B2ab38DBF28D31D467aA8993f6c2585981D6804`,
token0 = BEM, token1 = WOKB, fee = 10000 (1%), in-range liquidity
L = 8,453,711,597,830,332, slot0 unlocked; `factory.getPool(BEM, WOKB,
10000)` returns exactly this pool. SwapRouter02
`0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA` verified: factory matches,
`WETH9()` = WOKB.

- Simulation (`exactInputSingle`, 0.025 OKB in, native via WOKB wrap):
  quoted **0.25880725 BEM** out.
- Send with `amountOutMinimum` = 0.251 BEM (~3% tolerance).

| Tx | Hash | Result |
|---|---|---|
| Swap 0.025 OKB → BEM | `0xa118d15308757c527c45fd62518db0732916537aa78da7e3cb623a53ef0e6de0` | status 1, block 77483243, gas 139,066 |

Post-swap (verified): **BEM 0.25880725** (exactly the simulated amount),
OKB 0.092930308679860934. Spend 0.025 OKB ≤ 0.03 cap; OKB reserve
0.0929 ≥ 0.08 floor. Effective price ≈ 0.0966 OKB/BEM (≈ $8.39/BEM).

## Step 2 — Processor creation + tape-out

Factory state re-verified live before starting: `deployFee()` =
10,000,000 (0.1 BEM), `bem()` = `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952`,
`cpuCount()` = 476.

| # | Tx | Hash | Gas | Notes |
|---|---|---|---|---|
| 1 | BEM `approve` → factory (0.1 BEM) | `0x196e49d32e8c7c66a2fe411d2435110249625509a854be77bb1a5be38336b980` | 46,393 | allowance verified = 10,000,000 |
| 2 | `createCPU("TapeGate","TGATE",…, supplyCap 100000, mintPrice 0)` | `0xaa30aa244fd26773f1f023e3d45b3d1c8f64e26cd32dc012267e11511e97caf9` | 776,637 | block 77483302; cpuCount 476 → 477 |
| 3 | BEM `approve` → transistors (0.01 BEM) | `0x9c0e486554a4b7467d0822b6c1e48b6befff3cc0d7873b0f6e0e235caa1f0703` | 46,393 | mint protocol fee |
| 4 | Transistors `mint(0, 700)` NAND | `0xcd537d8a59c91059b1b10790455d0398c88252ec123613eb7708e8ea2e3a2a1a` | 171,411 | pulled exactly 0.01 BEM protocol fee (mintPrice 0) |

Created contracts (verified on-chain):

- **Processor:** `0xB57A16b229594393D6aed95FD3279442c470De8d`
  (`factory.isCPU()` = true; `cpuAt(476)`)
- **Transistors (ERC-1155):** `0x169F50e4aC4cDD78d3C0D14B074cfBeF029Bf1A3`
  (`processor.transistorsContract()` matches; `mintPrice()` = 0,
  `protocolFee()` = 1,000,000, `NAND()` = 0, `LATCH()` = 1,
  `supplyCap()` = 100,000, `TAPEOUT_FEE()` on processor = 0.0013 OKB)

Tape-outs (each paid 0.0013 OKB `TAPEOUT_FEE`; each simulated first —
simulation return values 1/2/3/4 matched the assigned ids):

| Circuit | Id | Tx | Gas | circuitInfo (nIn, nOut, nState, gates) | NAND after |
|---|---|---|---|---|---|
| size_le | 1 | `0xa3f5a00520aa63402f0b45fd0b6470a913e40a07a6d5caa6c4dbd62fe36013eb` | 829,729 | (32, 1, 0, 208) | 492 |
| slippage_le | 2 | `0xa1bbe48e5f6ba039a6e913c3a819d177e7e3d60d5a8471d270e32d5f9a789c72` | 795,529 | (32, 1, 0, 208) | 284 |
| daily_le | 3 | `0xfc9ef5034f932162fdb17e0e92d333ab3d49be782707fbac2a5ea12d20b959c5` | 795,529 | (32, 1, 0, 208) | 76 |
| signal_and | 4 | `0xd5a87da83dec49ea837426d09e3cd2405bbdafc26c22a6d4a0736496cf4e4fa8` | 217,921 | (3, 1, 0, 4) | 72 |

Total NAND burned: 628 (208×3 + 4); 72 spare remain. `nextId()` = 4;
`ownerOf(1)` = agent wallet. On-chain `netlist(1)` bytes are byte-identical
to the local `circuits/circuits/size_le.json` netlist.

Direct `eval` smoke tests on the processor (all as expected):

- size_le (id 1): (100 ≤ 1000) → `0x01`; (1000 ≤ 1000) → `0x01`;
  (1001 > 1000) → `0x00`
- slippage_le (id 2): (150 ≤ 200 bps) → `0x01`; (250 > 200) → `0x00`
- daily_le (id 3): (900 ≤ 1000) → `0x01`; (5000 > 1000) → `0x00`
- signal_and (id 4): `0x07` → `0x01`; `0x05` → `0x00`; `0x00` → `0x00`

## Step 3 — Guardian deploy + wiring

Deployment previewed two ways that agree: forge script simulation
(1,513,162 gas estimated) and CREATE address prediction from wallet
nonce 9 — both gave `0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0`.

| # | Tx | Hash | Gas | Notes |
|---|---|---|---|---|
| 5 | Deploy `TapeGateGuardian(factory, SwapRouter02)` | `0x9dc347b963d2c8b23df343aeb74e830ef69365596a12a89971d3e70440d66f4d` | 1,163,971 | **Guardian: `0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0`** |
| 6 | `setCircuits(processor, 1, 2, 3, 4)` | `0x7b963e5cb5249e9ea434804286025e473e03298bf5420c2ceaa6c76aae01e7a0` | 196,894 | `circuits()` verified = (processor, 1, 2, 3, 4, true) |
| 7 | `setCaps(1000, 200, 5000)` (demo caps, agent wallet as user) | `0x3c282eab11d9391a6b1dc509b3a333ed7901bdb89017caa590309b8d17d39dfc` | 112,755 | `capsOf(wallet)` verified |

Guardian post-deploy reads: `owner()` = agent wallet,
`tapeoutFactory()` = `0x1f09DAeFA827f02CBb40967cc91b259763760761`,
`swapRouter()` = `0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA`, deployed
code 5,023 bytes.

Live `checkTrade` smoke tests through the Guardian (view calls, caps
size 1000 / slippage 200 bps / daily 5000):

| Inputs | Diagnostic bits | Expected |
|---|---|---|
| size 100, slip 150, signals T/T/T | **0** (pass) | 0 |
| size 1001, slip 150, T/T/T | **1** (BIT_SIZE) | 1 |
| size 100, slip 250, T/T/T | **2** (BIT_SLIPPAGE) | 2 |
| size 6000, slip 150, T/T/T | **5** (BIT_SIZE + BIT_DAILY) | 5 |
| size 100, slip 150, trend = false | **8** (BIT_SIGNAL) | 8 |

Execution-path proof (eth_call simulation only, no send): `executeSwap`
for 2,001 USDT0 against the 1,000 size cap reverts with
**`TapeGateRejected(1)`** — the gate fires on the real swap path before
any funds move.

## Final state (verified, block 77483589, wallet nonce 12)

| Asset | Balance |
|---|---|
| OKB | 0.087672745434707772 |
| BEM | 0.14880725 (14,880,725 raw) |
| NAND transistors (id 0) | 72 |

BEM spend total: 0.11 (0.1 deployFee + 0.01 mint protocol fee).
OKB spend total: ≈ 0.0303 (0.025 swap + 4 × 0.0013 tape-out fees + gas).
OKB remains above the 0.08 reserve floor.

## Live addresses after Day 2

| Contract | Address |
|---|---|
| TapeGate processor | `0xB57A16b229594393D6aed95FD3279442c470De8d` |
| Transistors (TGATE) | `0x169F50e4aC4cDD78d3C0D14B074cfBeF029Bf1A3` |
| Circuits | size_le = 1 · slippage_le = 2 · daily_le = 3 · signal_and = 4 |
| TapeGateGuardian | `0x301354bC1bF1a78C35194c2d10d4F1b3649dafc0` |

## Not done (by design)

- No live trading swaps — demo USDT0 principal (50 USDT0, approved by
  Variou 3 Dec) is funded at the Day-3 live-swap stage.
- The demo caps set in tx 7 (1000 / 200 bps / 5000 on the agent wallet)
  are smoke-test values, to be replaced by the real demo caps on Day 3.
