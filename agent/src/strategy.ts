/**
 * Three-signal strategy for TapeGate. The three boolean outputs are exactly
 * the inputs of the on-chain `signal_and` TapeOut circuit — the circuit,
 * not this code, has the final say on GO/NO-GO:
 *
 *   trendOk      short SMA >= long SMA (momentum not against us)
 *   volatilityOk rolling relative stdev of recent prices <= maxVolatility
 *   liquidityOk  pool active liquidity >= minLiquidity
 *
 * The rebalance direction comes from the SMA crossover (adapted from the
 * HSKSwap Agent's transparent rules strategy): BUY the trade token on a
 * bullish cross, SELL on a bearish cross, HOLD otherwise.
 */

export type Direction = "BUY" | "SELL" | "HOLD";

export interface StrategyDecision {
  direction: Direction;
  trendOk: boolean;
  volatilityOk: boolean;
  liquidityOk: boolean;
  /** All three signals — the input word of the signal_and circuit. */
  consensus: boolean;
  reason: string;
  price: number;
  shortSma: number | null;
  longSma: number | null;
  volatility: number | null;
  samples: number;
}

export class ThreeSignalStrategy {
  private readonly prices: number[] = [];
  private prevShort: number | null = null;
  private prevLong: number | null = null;

  constructor(
    private readonly shortWindow: number,
    private readonly longWindow: number,
    private readonly maxVolatility: number,
    private readonly minLiquidity: bigint,
  ) {
    if (shortWindow < 1 || longWindow <= shortWindow) {
      throw new Error("Require 1 <= shortWindow < longWindow");
    }
  }

  private sma(window: number): number | null {
    if (this.prices.length < window) return null;
    const slice = this.prices.slice(this.prices.length - window);
    return slice.reduce((a, b) => a + b, 0) / window;
  }

  private rollingVolatility(window: number): number | null {
    if (this.prices.length < window) return null;
    const slice = this.prices.slice(this.prices.length - window);
    const mean = slice.reduce((a, b) => a + b, 0) / window;
    if (mean === 0) return null;
    const variance = slice.reduce((a, p) => a + (p - mean) ** 2, 0) / window;
    return Math.sqrt(variance) / mean;
  }

  push(price: number, poolLiquidity: bigint): StrategyDecision {
    this.prices.push(price);
    const shortSma = this.sma(this.shortWindow);
    const longSma = this.sma(this.longWindow);
    const volatility = this.rollingVolatility(this.longWindow);
    const samples = this.prices.length;

    const warmed = shortSma !== null && longSma !== null;
    const trendOk = warmed && (shortSma as number) >= (longSma as number);
    const volatilityOk = volatility !== null && volatility <= this.maxVolatility;
    const liquidityOk = poolLiquidity >= this.minLiquidity;
    const consensus = trendOk && volatilityOk && liquidityOk;

    let direction: Direction = "HOLD";
    let reason = "warming up";
    if (warmed && this.prevShort !== null && this.prevLong !== null) {
      if (this.prevShort <= this.prevLong && (shortSma as number) > (longSma as number)) {
        direction = "BUY";
        reason = `bullish crossover: short SMA ${shortSma?.toFixed(6)} crossed above long SMA ${longSma?.toFixed(6)}`;
      } else if (this.prevShort >= this.prevLong && (shortSma as number) < (longSma as number)) {
        direction = "SELL";
        reason = `bearish crossover: short SMA ${shortSma?.toFixed(6)} crossed below long SMA ${longSma?.toFixed(6)}`;
      } else {
        reason = `no crossover (trend ${trendOk ? "OK" : "down"}, vol ${volatilityOk ? "OK" : "high"}, liq ${liquidityOk ? "OK" : "thin"})`;
      }
    }

    this.prevShort = shortSma;
    this.prevLong = longSma;
    return {
      direction,
      trendOk,
      volatilityOk,
      liquidityOk,
      consensus,
      reason,
      price,
      shortSma,
      longSma,
      volatility,
      samples,
    };
  }
}
