import { parseAbi, type PublicClient, type WalletClient } from "viem";
import type { AgentConfig } from "./config.js";

/**
 * TapeGateGuardian client: reads the user's on-chain caps and daily spend,
 * runs the Guardian's own checkTrade view (which evals the four TapeOut
 * circuits on-chain), and — in execute mode only — submits executeSwap.
 */

export const guardianAbi = parseAbi([
  "function capsOf(address user) view returns (uint256 sizeCap, uint256 slippageCapBps, uint256 dailyCap, bool set)",
  "function spentToday(address user) view returns (uint256)",
  "function isExecutor(address user, address executor) view returns (bool)",
  "function checkTrade(address user, uint256 sizeUnits, uint256 slippageBps, bool trendOk, bool volatilityOk, bool liquidityOk) view returns (uint32 diagnosticBits)",
  "function executeSwap(address user, address tokenIn, address tokenOut, uint24 fee, uint256 amountIn, uint256 amountOutMinimum, uint256 quotedAmountOut, bool trendOk, bool volatilityOk, bool liquidityOk) returns (uint256 amountOut)",
  "function setCaps(uint256 sizeCap, uint256 slippageCapBps, uint256 dailyCap)",
  "function setExecutor(address executor, bool allowed)",
  "error TapeGateRejected(uint32 diagnosticBits)",
]);

export interface UserCaps {
  sizeCap: bigint;
  slippageCapBps: bigint;
  dailyCap: bigint;
  set: boolean;
}

export async function readCaps(client: PublicClient, cfg: AgentConfig): Promise<UserCaps> {
  if (!cfg.guardianAddress) throw new Error("GUARDIAN_ADDRESS is not configured");
  const [sizeCap, slippageCapBps, dailyCap, set] = await client.readContract({
    address: cfg.guardianAddress,
    abi: guardianAbi,
    functionName: "capsOf",
    args: [cfg.userAddress],
  });
  return { sizeCap, slippageCapBps, dailyCap, set };
}

export async function readSpentToday(client: PublicClient, cfg: AgentConfig): Promise<bigint> {
  if (!cfg.guardianAddress) throw new Error("GUARDIAN_ADDRESS is not configured");
  return client.readContract({
    address: cfg.guardianAddress,
    abi: guardianAbi,
    functionName: "spentToday",
    args: [cfg.userAddress],
  });
}

/** The Guardian's own verdict: it evals the four circuits inside the call. */
export async function checkTradeOnChain(
  client: PublicClient,
  cfg: AgentConfig,
  args: { sizeUnits: bigint; slippageBps: bigint; trendOk: boolean; volatilityOk: boolean; liquidityOk: boolean },
): Promise<number> {
  if (!cfg.guardianAddress) throw new Error("GUARDIAN_ADDRESS is not configured");
  const bits = await client.readContract({
    address: cfg.guardianAddress,
    abi: guardianAbi,
    functionName: "checkTrade",
    args: [cfg.userAddress, args.sizeUnits, args.slippageBps, args.trendOk, args.volatilityOk, args.liquidityOk],
  });
  return Number(bits);
}

export async function executeSwapOnChain(
  wallet: WalletClient,
  client: PublicClient,
  cfg: AgentConfig,
  args: {
    tokenIn: `0x${string}`;
    tokenOut: `0x${string}`;
    amountIn: bigint;
    amountOutMinimum: bigint;
    quotedAmountOut: bigint;
    trendOk: boolean;
    volatilityOk: boolean;
    liquidityOk: boolean;
  },
): Promise<`0x${string}`> {
  if (!cfg.guardianAddress) throw new Error("GUARDIAN_ADDRESS is not configured");
  if (!wallet.account) throw new Error("wallet client has no account");
  const hash = await wallet.writeContract({
    address: cfg.guardianAddress,
    abi: guardianAbi,
    functionName: "executeSwap",
    args: [
      cfg.userAddress,
      args.tokenIn,
      args.tokenOut,
      cfg.feeTier,
      args.amountIn,
      args.amountOutMinimum,
      args.quotedAmountOut,
      args.trendOk,
      args.volatilityOk,
      args.liquidityOk,
    ],
    account: wallet.account,
    chain: null,
  });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`executeSwap reverted on-chain: ${hash}`);
  return hash;
}
