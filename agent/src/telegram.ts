/**
 * Telegram control skeleton (long-polling, no webhook/server needed).
 *
 * Commands (the user's control surface):
 *   /status  latest verdict, caps, spent today, pause state
 *   /caps    show the caps your circuits enforce
 *   /pause   revoke the agent as executor on the Guardian (funds freeze)
 *   /resume  re-authorize the agent as executor
 *
 * /pause and /resume change on-chain state, so they only act when a
 * handler is wired AND the process runs with a user key — in the default
 * agent process they are reported as "wire the user wallet to confirm".
 * Rejection alerts are pushed via sendAlert() from the main loop.
 *
 * Only the configured chat id is served; everyone else is ignored.
 */

export interface TelegramHandlers {
  status: () => Promise<string>;
  caps: () => Promise<string>;
  pause: () => Promise<string>;
  resume: () => Promise<string>;
}

export class TelegramControl {
  private offset = 0;
  private stopped = false;

  constructor(
    private readonly botToken: string,
    private readonly chatId: string,
    private readonly handlers: TelegramHandlers,
  ) {}

  private async api(method: string, body: Record<string, unknown>): Promise<any> {
    const res = await fetch(`https://api.telegram.org/bot${this.botToken}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`telegram ${method}: HTTP ${res.status}`);
    return res.json();
  }

  async sendAlert(text: string): Promise<void> {
    await this.api("sendMessage", { chat_id: this.chatId, text });
  }

  async start(): Promise<void> {
    console.log("[telegram] control polling started");
    while (!this.stopped) {
      try {
        const data = await this.api("getUpdates", { offset: this.offset, timeout: 30 });
        for (const update of data.result ?? []) {
          this.offset = update.update_id + 1;
          const msg = update.message;
          if (!msg || String(msg.chat?.id) !== this.chatId || typeof msg.text !== "string") continue;
          const cmd = msg.text.trim().split(/\s+/)[0]?.toLowerCase();
          const reply =
            cmd === "/status"
              ? await this.handlers.status()
              : cmd === "/caps"
                ? await this.handlers.caps()
                : cmd === "/pause"
                  ? await this.handlers.pause()
                  : cmd === "/resume"
                    ? await this.handlers.resume()
                    : "Commands: /status /caps /pause /resume";
          await this.sendAlert(reply);
        }
      } catch (err) {
        console.error(`[telegram] poll error: ${err instanceof Error ? err.message : String(err)}`);
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  }

  stop(): void {
    this.stopped = true;
  }
}
