/**
 * In-memory verdict log: every strategy decision and circuit verdict the
 * agent produces, newest last. The dashboard serves this; Telegram alerts
 * are fired from it. (Day-4 work: persist to disk / index on-chain events.)
 */

export interface VerdictRecord {
  at: string;
  blockNumber: string;
  direction: string;
  price: number;
  signals: { trendOk: boolean; volatilityOk: boolean; liquidityOk: boolean };
  /** Guardian/circuit diagnostic bits: 0 = pass. Null when not evaluated. */
  bits: number | null;
  failedChecks: string[];
  action: "none" | "dry-run" | "executed" | "rejected";
  txHash?: string;
  reason: string;
}

export class VerdictLog {
  private readonly records: VerdictRecord[] = [];

  constructor(private readonly capacity = 500) {}

  add(record: VerdictRecord): void {
    this.records.push(record);
    if (this.records.length > this.capacity) this.records.shift();
  }

  all(): VerdictRecord[] {
    return [...this.records];
  }

  latest(): VerdictRecord | undefined {
    return this.records[this.records.length - 1];
  }
}
