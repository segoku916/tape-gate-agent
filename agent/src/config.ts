/**
 * TapeGate Agent configuration — env-driven, with defaults taken from the
 * verified X Layer mainnet deployment (chain 196):
 *   - TapeOut factory 0x1f09DAeFA827f02CBb40967cc91b259763760761 (470 processors)
 *   - Uniswap V3 factory / SwapRouter02 (official X Layer deployment)
 *   - WOKB/USDT0 fee-500 pool 0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082
 *     (deepest in-range liquidity of the four fee tiers, verified 2026-12-02;
 *     spot ≈ 87.2 USDT0 per WOKB at verification time)
 *
 * No secrets live in this file. The agent private key is read from the
 * PRIVATE_KEY environment variable only, and only used in --execute mode.
 * The TapeGate processor / circuit IDs / Guardian address are filled in
 * after the Day-2 tape-out and deployment; until then the agent runs its
 * pre-flight checks against the Guardian in read-only mode once configured,
 * or in pure dry-run without them.
 */

export interface AgentConfig {
  rpcUrl: string;
  rpcFallbackUrl: string;
  /** X Layer mainnet chain id. */
  chainId: number;
  tapeoutFactoryAddress: `0x${string}`;
  /** TapeGate's own TapeOut processor (set after Day-2 tape-out). */
  processorAddress?: `0x${string}`;
  circuitIds: { size: number; slippage: number; daily: number; signal: number };
  /** TapeGateGuardian deployment (set after Day-3 deployment). */
  guardianAddress?: `0x${string}`;
  uniswapFactoryAddress: `0x${string}`;
  routerAddress: `0x${string}`;
  poolAddress: `0x${string}`;
  feeTier: number;
  /** Token bought/sold by the strategy (WOKB). */
  tradeTokenAddress: `0x${string}`;
  /** Quote token (USDT0, 6 decimals). */
  quoteTokenAddress: `0x${string}`;
  pollIntervalMs: number;
  shortWindow: number;
  longWindow: number;
  /** Rebalance trade size in whole quote-token units (e.g. "10" = 10 USDT0). */
  tradeAmountQuote: string;
  /** Slippage tolerance for amountOutMinimum, in basis points. */
  slippageBps: number;
  /** Minimum pool liquidity (raw L) for the liquidity signal to pass. */
  minLiquidity: string;
  /** Max rolling volatility (relative stdev) for the volatility signal. */
  maxVolatility: number;
  /** The user wallet whose funds the agent rebalances (never the agent's). */
  userAddress: `0x${string}`;
  /** Agent (executor) address — authorized by the user on the Guardian. */
  agentAddress: `0x${string}`;
  telegramBotToken?: string;
  telegramChatId?: string;
  dashboardPort: number;
  privateKey?: `0x${string}`;
}

function asAddress(value: string | undefined, fallback?: string): `0x${string}` | undefined {
  const v = (value ?? fallback)?.trim();
  if (v === undefined || v === "") return undefined;
  if (!/^0x[0-9a-fA-F]{40}$/.test(v)) throw new Error(`Invalid EVM address in config: ${v}`);
  return v as `0x${string}`;
}

function reqAddress(value: string | undefined, fallback: string): `0x${string}` {
  const a = asAddress(value, fallback);
  if (!a) throw new Error("address required");
  return a;
}

function asPrivateKey(value: string | undefined): `0x${string}` | undefined {
  if (value === undefined || value.trim() === "") return undefined;
  const v = value.trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(v)) {
    throw new Error("Invalid PRIVATE_KEY in environment (expected 0x + 64 hex chars)");
  }
  return v as `0x${string}`;
}

function asInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") return fallback;
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Invalid ${name}: ${value}`);
  return n;
}

function asFloat(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value.trim() === "") return fallback;
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Invalid ${name}: ${value}`);
  return n;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AgentConfig {
  return {
    rpcUrl: env.XLAYER_RPC_URL?.trim() || "https://xlayerrpc.okx.com",
    rpcFallbackUrl: env.XLAYER_RPC_FALLBACK_URL?.trim() || "https://rpc.xlayer.tech",
    chainId: asInt(env.XLAYER_CHAIN_ID, 196, "XLAYER_CHAIN_ID"),
    tapeoutFactoryAddress: reqAddress(
      env.TAPEOUT_FACTORY_ADDRESS,
      "0x1f09DAeFA827f02CBb40967cc91b259763760761",
    ),
    processorAddress: asAddress(env.TAPEGATE_PROCESSOR_ADDRESS),
    circuitIds: {
      size: asInt(env.CIRCUIT_SIZE_ID, 1, "CIRCUIT_SIZE_ID"),
      slippage: asInt(env.CIRCUIT_SLIPPAGE_ID, 2, "CIRCUIT_SLIPPAGE_ID"),
      daily: asInt(env.CIRCUIT_DAILY_ID, 3, "CIRCUIT_DAILY_ID"),
      signal: asInt(env.CIRCUIT_SIGNAL_ID, 4, "CIRCUIT_SIGNAL_ID"),
    },
    guardianAddress: asAddress(env.GUARDIAN_ADDRESS),
    uniswapFactoryAddress: reqAddress(
      env.UNISWAP_FACTORY_ADDRESS,
      "0x4B2ab38DBF28D31D467aA8993f6c2585981D6804",
    ),
    routerAddress: reqAddress(env.SWAP_ROUTER_ADDRESS, "0x4f0C28f5926AFDA16bf2506D5D9e57Ea190f9bcA"),
    poolAddress: reqAddress(env.POOL_ADDRESS, "0xe3BE6A0137f1b0602Fc1a4841686f43B340a5082"),
    feeTier: asInt(env.FEE_TIER, 500, "FEE_TIER"),
    tradeTokenAddress: reqAddress(env.TRADE_TOKEN_ADDRESS, "0xe538905cf8410324e03A5A23C1c177a474D59b2b"),
    quoteTokenAddress: reqAddress(env.QUOTE_TOKEN_ADDRESS, "0x779Ded0c9e1022225f8E0630b35a9b54bE713736"),
    pollIntervalMs: asInt(env.POLL_INTERVAL_MS, 15_000, "POLL_INTERVAL_MS"),
    shortWindow: asInt(env.SHORT_WINDOW, 5, "SHORT_WINDOW"),
    longWindow: asInt(env.LONG_WINDOW, 20, "LONG_WINDOW"),
    tradeAmountQuote: env.TRADE_AMOUNT_QUOTE?.trim() || "10",
    slippageBps: asInt(env.SLIPPAGE_BPS, 100, "SLIPPAGE_BPS"),
    minLiquidity: env.MIN_LIQUIDITY?.trim() || "1000000000000000",
    maxVolatility: asFloat(env.MAX_VOLATILITY, 0.02, "MAX_VOLATILITY"),
    userAddress: reqAddress(env.USER_ADDRESS, "0x2e69A524fdA9fa745AB7Db34b793a5d231390385"),
    agentAddress: reqAddress(env.AGENT_ADDRESS, "0x2e69A524fdA9fa745AB7Db34b793a5d231390385"),
    telegramBotToken: env.TELEGRAM_BOT_TOKEN?.trim() || undefined,
    telegramChatId: env.TELEGRAM_CHAT_ID?.trim() || undefined,
    dashboardPort: asInt(env.DASHBOARD_PORT, 8080, "DASHBOARD_PORT"),
    privateKey: asPrivateKey(env.PRIVATE_KEY),
  };
}
