<!-- SPDX-License-Identifier: MIT -->
# TapeGate Agent

**A non-custodial spot-rebalancing agent on X Layer whose every trade must
first pass the user's own TapeOut circuits.** Risk limits and the go/no-go
signal are enforced by immutable on-chain logic gates that the agent itself
cannot override — with Telegram control and a live verdict dashboard.

Built for the **X Layer TapeOut Accelerate** hackathon (OKX Build X series).

## How it works

```
pool price ──> strategy (trend / volatility / liquidity signals)
                    │
                    ▼
        ┌──────────────────────── TapeGateGuardian ────────────────────────┐
        │  processor.eval(size_le)      trade size  <= user's cap          │
        │  processor.eval(slippage_le)  slippage    <= user's cap          │
        │  processor.eval(daily_le)     spent today <= user's daily cap    │
        │  processor.eval(signal_and)   trend AND vol AND liquidity        │
        └──────────────────────────────┬───────────────────────────────────┘
                       all pass │              │ any fails
                                ▼              ▼
                  Uniswap V3 SwapRouter02   revert TapeGateRejected(bits)
                  (output straight to user) + Telegram alert naming the gate
```

- The circuits are **generic two-input comparators**: the cap is a circuit
  *input*, so the user's limits are theirs to change — no re-tape-out.
- One circuit sits inside the strategy decision itself (`signal_and`).
- Funds never leave the user's wallet except into the swap itself; the
  agent is only an authorized executor, revocable at any time (that
  revocation **is** the pause button).
- Every verdict is reproducible by anyone: `eval` is a free read call.
  See [docs/EVAL-ABI.md](docs/EVAL-ABI.md) for the pinned calling
  convention and the live verification log.

## Repository layout

| Directory | What |
|---|---|
| `circuits/` | TAP-02 netlist generator + simulator (TypeScript, zero deps). Generates the 4 circuits, proves their truth tables, cross-checks the simulator against ViperX's published vectors. |
| `contracts/` | `TapeGateGuardian` (Solidity/Foundry), the `TapeOutSignal` encoder, and mocks — including a Solidity TAP-02 evaluator so tests run the *real* netlists. Fork tests pin the ABI against live X Layer state. |
| `agent/` | The agent: market loop, three-signal strategy, Guardian client, Telegram control, verdict dashboard (TypeScript + viem). Adapted from the HSKSwap Agent pattern. |
| `docs/` | `EVAL-ABI.md` — the TapeOut calling convention, verified three ways. |

## The four circuits (generated, not yet taped out — Day 2)

| Circuit | Inputs | Passes when | Gates |
|---|---|---|---|
| `size_le` | value, cap (16-bit each) | trade size <= per-trade cap | 208 NAND |
| `slippage_le` | value, cap | quoted slippage (bps) <= slippage cap | 208 NAND |
| `daily_le` | value, cap | spent today + size <= daily cap | 208 NAND |
| `signal_and` | 3 bits | trend AND volatility AND liquidity | 4 NAND |

## Verified X Layer addresses (chain 196)

| Contract | Address |
|---|---|
| TapeOut factory | `0x1f09daefa827f02cbb40967cc91b259763760761` |
| BEM token | `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952` |
| Uniswap V3 factory | `0x4B2ab38DBF28D31D467aA8993f6c2585981D6804` |
| Uniswap V3 SwapRouter02 | `0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA` |
| WOKB/USDT0 pool (fee 500) | `0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082` |
| TapeGate processor | *(Day 2 — after tape-out)* |
| TapeGateGuardian | *(Day 3 — after deployment)* |
| TapeGate agent wallet | `0x2e69A524fdA9fa745AB7Db34b793a5d231390385` |

## Run the tests

```bash
# Circuits: truth tables (exhaustive at 4/8 bits, boundaries + 20k random
# pairs at 16 bits), format tests, and the ViperX-vector conformance check
cd circuits && npm test && npm run conformance

# Contracts: unit tests run the real generated netlists through the
# Guardian via a Solidity TAP-02 evaluator (18 tests)
cd contracts && forge install foundry-rs/forge-std && forge test --match-path "test/TapeGateGuardian.t.sol"

# Contracts: fork tests against live X Layer mainnet state (5 tests)
forge test --match-path "test/fork/*" --fork-url https://xlayerrpc.okx.com

# Agent: typecheck + dry-run against the live pool
cd agent && npm install && npm run build
node dist/agent.js --iterations 2
```

## Reuse vs new work (honest split)

**Reused** (declared, from the author's earlier hackathon projects):
agent loop skeleton, market-data polling, SMA strategy shape, Telegram /
dashboard patterns — from HSKSwap Agent (HashKey Chain Horizon) and
HL Paper Trader (Even Realities).

**New in this event (3–7 Dec)**: the entire TapeOut layer (netlist
generator, 4 circuits, tape-out), the Guardian contract, the X Layer port,
the circuit-verdict UX (diagnostic bitmask in Telegram + dashboard,
public eval-replay), and the DeWEB dashboard packaging.

## Status

Day 1 (2 Dec): eval ABI pinned and reproduced live; netlist generator +
simulator + tests green; Guardian compiles with 18/18 unit tests and 5/5
fork tests green; agent scaffold runs against the live pool. Tape-out and
deployment wait for the agent wallet to be funded with a small OKB + BEM
balance on X Layer. See [BUILDLOG.md](BUILDLOG.md).

## License

MIT — see [LICENSE](LICENSE).
