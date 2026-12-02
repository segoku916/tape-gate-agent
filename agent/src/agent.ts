import { createPublicClient, createWalletClient, defineChain, http, parseUnits, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadConfig, type AgentConfig } from "./config.js";
import { readPoolState, type PoolState } from "./pool.js";
import { ThreeSignalStrategy, type StrategyDecision } from "./strategy.js";
import { checkTradeOnChain, executeSwapOnChain, readCaps, readSpentToday } from "./guardian.js";
import { decodeBits, preflightCircuits } from "./tapeout.js";
import { VerdictLog } from "./verdicts.js";
import { TelegramControl } from "./telegram.js";
import { startDashboard } from "./dashboard.js";

/**
 * TapeGate Agent — main loop.
 *
 * Each poll: read the WOKB/USDT0 pool, compute the three strategy signals,
 * and on a crossover build a rebalance trade. Before anything executes,
 * the trade is judged twice (both are read calls, both free):
 *   1. directly against the TapeOut circuits (processor.eval), and
 *   2. through the Guardian's checkTrade, which evals the same circuits
 *      on-chain against the user's caps and daily spend.
 * Only a 0-bit verdict can execute, and only with --execute + PRIVATE_KEY:
 * the Guardian re-evals everything inside the transaction and reverts
 * with the diagnostic bitmask if any check fails. Default is dry-run.
 *
 * Usage: node dist/agent.js [--execute] [--iterations N] [--interval MS]
 */

const xLayer = defineChain({
  id: 196,
  name: "X Layer",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: { default: { http: ["https://xlayerrpc.okx.com"] } },
  blockExplorers: { default: { name: "OKLink", url: "https://www.oklink.com/xlayer" } },
});

interface CliOptions {
  execute: boolean;
  iterations: number;
  intervalMs?: number;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { execute: false, iterations: 0 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--execute") opts.execute = true;
    else if (arg === "--iterations") {
      const v = argv[++i];
      if (v === undefined) throw new Error("--iterations requires a value");
      opts.iterations = Number.parseInt(v, 10);
    } else if (arg === "--interval") {
      const v = argv[++i];
      if (v === undefined) throw new Error("--interval requires a value");
      opts.intervalMs = Number.parseInt(v, 10);
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return opts;
}

function ts(): string {
  return new Date().toISOString();
}

interface TradeIntent {
  tokenIn: `0x${string}`;
  tokenOut: `0x${string}`;
  amountIn: bigint;
  quotedAmountOut: bigint;
  amountOutMinimum: bigint;
  /** Whole-token units of tokenIn — the size the circuits judge. */
  sizeUnits: bigint;
  slippageBps: bigint;
}

function buildIntent(cfg: AgentConfig, state: PoolState, decision: StrategyDecision): TradeIntent {
  const quoteWhole = BigInt(cfg.tradeAmountQuote);
  const slip = BigInt(cfg.slippageBps);
  const quoteDecimals = state.token0.toLowerCase() === cfg.quoteTokenAddress.toLowerCase()
    ? state.decimals0
    : state.decimals1;
  if (decision.direction === "BUY") {
    // Spend quote (USDT0, 6 dp) to buy the trade token at spot.
    const amountIn = parseUnits(cfg.tradeAmountQuote, quoteDecimals);
    const quoted = BigInt(Math.floor(Number(cfg.tradeAmountQuote) / state.tradePriceInQuote * 1e18));
    return {
      tokenIn: cfg.quoteTokenAddress,
      tokenOut: cfg.tradeTokenAddress,
      amountIn,
      quotedAmountOut: quoted,
      amountOutMinimum: (quoted * (10000n - slip)) / 10000n,
      sizeUnits: quoteWhole,
      slippageBps: slip,
    };
  }
  // SELL: sell the trade-token amount worth tradeAmountQuote at spot.
  const wokbWhole = Number(cfg.tradeAmountQuote) / state.tradePriceInQuote;
  const amountIn = BigInt(Math.floor(wokbWhole * 1e18));
  const quoted = parseUnits(cfg.tradeAmountQuote, quoteDecimals);
  return {
    tokenIn: cfg.tradeTokenAddress,
    tokenOut: cfg.quoteTokenAddress,
    amountIn,
    quotedAmountOut: quoted,
    amountOutMinimum: (quoted * (10000n - slip)) / 10000n,
    sizeUnits: BigInt(Math.floor(wokbWhole)),
    slippageBps: slip,
  };
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = loadConfig();
  if (opts.intervalMs !== undefined) cfg.pollIntervalMs = opts.intervalMs;
  if (opts.execute && !cfg.privateKey) throw new Error("--execute requires PRIVATE_KEY in the environment");

  const client = createPublicClient({ chain: xLayer, transport: http(cfg.rpcUrl) });
  const chainId = await client.getChainId();
  if (chainId !== cfg.chainId) throw new Error(`RPC chain id ${chainId} != configured ${cfg.chainId}`);

  let wallet: WalletClient | undefined;
  if (opts.execute && cfg.privateKey) {
    wallet = createWalletClient({
      account: privateKeyToAccount(cfg.privateKey),
      chain: xLayer,
      transport: http(cfg.rpcUrl),
    });
  }

  const strategy = new ThreeSignalStrategy(
    cfg.shortWindow,
    cfg.longWindow,
    cfg.maxVolatility,
    BigInt(cfg.minLiquidity),
  );
  const log = new VerdictLog();
  startDashboard(cfg.dashboardPort, log, { processor: cfg.processorAddress, guardian: cfg.guardianAddress });

  let telegram: TelegramControl | undefined;
  if (cfg.telegramBotToken && cfg.telegramChatId) {
    telegram = new TelegramControl(cfg.telegramBotToken, cfg.telegramChatId, {
      status: async () => {
        const latest = log.latest();
        return latest
          ? `Last verdict ${latest.at}: ${latest.direction}, bits=${latest.bits ?? "n/a"}, action=${latest.action}. ${latest.reason}`
          : "No verdicts yet.";
      },
      caps: async () => {
        if (!cfg.guardianAddress) return "Guardian not deployed yet — caps live there once it is.";
        const caps = await readCaps(client, cfg);
        const spent = await readSpentToday(client, cfg);
        return caps.set
          ? `Your circuit-enforced caps: size <= ${caps.sizeCap}, slippage <= ${caps.slippageCapBps} bps, daily <= ${caps.dailyCap} (spent today: ${spent}).`
          : "No caps set yet. Set them with setCaps on the Guardian.";
      },
      pause: async () =>
        "To pause: revoke the agent as executor — call setExecutor(agent, false) on the Guardian from your wallet, or revoke the token approval. The agent cannot move funds without both.",
      resume: async () =>
        "To resume: call setExecutor(agent, true) on the Guardian from your wallet and make sure the token approval is in place.",
    });
    void telegram.start();
  }

  console.log(
    `[${ts()}] TapeGate agent starting | chain=${chainId} pool=${cfg.poolAddress} ` +
      `guardian=${cfg.guardianAddress ?? "not configured"} processor=${cfg.processorAddress ?? "not configured"} ` +
      `mode=${opts.execute ? "EXECUTE" : "dry-run"} poll=${cfg.pollIntervalMs}ms`,
  );

  let iteration = 0;
  for (;;) {
    iteration++;
    try {
      const state = await readPoolState(client, cfg);
      const decision = strategy.push(state.tradePriceInQuote, state.liquidity);
      console.log(
        `[${ts()}] block=${state.blockNumber} price=${state.tradePriceInQuote.toFixed(4)} USDT0/WOKB ` +
          `liq=${state.liquidity.toString()} decision=${decision.direction} signals=` +
          `${decision.trendOk ? 1 : 0}/${decision.volatilityOk ? 1 : 0}/${decision.liquidityOk ? 1 : 0} (${decision.reason})`,
      );

      if (decision.direction !== "HOLD") {
        const intent = buildIntent(cfg, state, decision);
        let bits: number | null = null;
        let failed: string[] = [];
        let action: "none" | "dry-run" | "executed" | "rejected" = "dry-run";
        let txHash: string | undefined;

        if (cfg.guardianAddress && cfg.processorAddress) {
          const caps = await readCaps(client, cfg);
          const spent = await readSpentToday(client, cfg);
          if (!caps.set) throw new Error("user caps are not set on the Guardian");
          const pre = await preflightCircuits(client, cfg, {
            sizeUnits: intent.sizeUnits,
            sizeCap: caps.sizeCap,
            slippageBps: intent.slippageBps,
            slippageCapBps: caps.slippageCapBps,
            projectedDaily: spent + intent.sizeUnits,
            dailyCap: caps.dailyCap,
            trendOk: decision.trendOk,
            volatilityOk: decision.volatilityOk,
            liquidityOk: decision.liquidityOk,
          });
          bits = await checkTradeOnChain(client, cfg, {
            sizeUnits: intent.sizeUnits,
            slippageBps: intent.slippageBps,
            trendOk: decision.trendOk,
            volatilityOk: decision.volatilityOk,
            liquidityOk: decision.liquidityOk,
          });
          if (pre.bits !== bits) {
            console.error(`[${ts()}] WARNING: direct eval bits=${pre.bits} != guardian bits=${bits}`);
          }
          failed = decodeBits(bits);
        }

        if (bits !== null && bits !== 0) {
          action = "rejected";
          console.log(`[${ts()}] REJECTED by your circuits (bits=${bits}): ${failed.join("; ")}`);
          await telegram?.sendAlert(
            `TapeGate: trade BLOCKED by your own circuits (bits=${bits}): ${failed.join("; ")}`,
          ).catch(() => undefined);
        } else if (opts.execute && wallet && bits === 0) {
          txHash = await executeSwapOnChain(wallet, client, cfg, {
            tokenIn: intent.tokenIn,
            tokenOut: intent.tokenOut,
            amountIn: intent.amountIn,
            amountOutMinimum: intent.amountOutMinimum,
            quotedAmountOut: intent.quotedAmountOut,
            trendOk: decision.trendOk,
            volatilityOk: decision.volatilityOk,
            liquidityOk: decision.liquidityOk,
          });
          action = "executed";
          console.log(`[${ts()}] EXECUTED tx=${txHash}`);
          await telegram?.sendAlert(`TapeGate: rebalance executed. tx=${txHash}`).catch(() => undefined);
        }

        log.add({
          at: ts(),
          blockNumber: state.blockNumber.toString(),
          direction: decision.direction,
          price: state.tradePriceInQuote,
          signals: {
            trendOk: decision.trendOk,
            volatilityOk: decision.volatilityOk,
            liquidityOk: decision.liquidityOk,
          },
          bits,
          failedChecks: failed,
          action,
          txHash,
          reason: decision.reason,
        });
      }
    } catch (err) {
      console.error(`[${ts()}] poll error: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (opts.iterations > 0 && iteration >= opts.iterations) break;
    await new Promise((resolve) => setTimeout(resolve, cfg.pollIntervalMs));
  }
  console.log(`[${ts()}] agent stopped after ${iteration} iteration(s)`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
