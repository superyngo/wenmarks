// The request pace (spec §7.4): a token bucket of 120 a minute, and a second one of 60 a minute
// that `/tags` calls also draw from. The response headers correct it: `x-ratelimit-limit` sets the
// rate (the M0 probe saw 240), and `x-ratelimit-remaining: 0` holds every request until
// `x-ratelimit-reset`. A 429 is the core's to handle: it waits and asks again.

const BURST = 10;

class Bucket {
  private tokens = BURST;
  private last = 0;
  constructor(private perMinute: number) {}

  setRate(perMinute: number): void {
    if (perMinute > 0) this.perMinute = perMinute;
  }

  /// Milliseconds to wait before one token is free at `now`, after which it is taken.
  take(now: number): number {
    this.tokens = Math.min(BURST, this.tokens + ((now - this.last) * this.perMinute) / 60_000);
    this.last = now;
    if (this.tokens >= 1) {
      this.tokens -= 1;
      return 0;
    }
    const wait = ((1 - this.tokens) * 60_000) / this.perMinute;
    this.tokens = 0;
    this.last = now + wait;
    return wait;
  }
}

export class Limiter {
  private general = new Bucket(120);
  private tags = new Bucket(60);
  private holdUntil = 0;

  /// Milliseconds to wait before sending a request to `path`.
  delay(path: string, now: number): number {
    const hold = Math.max(0, this.holdUntil - now);
    const tags = path.startsWith("/tags") ? this.tags.take(now + hold) : 0;
    return hold + Math.max(tags, this.general.take(now + hold));
  }

  /// Reads the rate-limit headers of a response to `path`.
  observe(path: string, headers: Record<string, string>): void {
    const limit = Number(headers["x-ratelimit-limit"]);
    if (Number.isFinite(limit)) (path.startsWith("/tags") && limit <= 60 ? this.tags : this.general).setRate(limit);
    const reset = Number(headers["x-ratelimit-reset"]) * 1000;
    if (headers["x-ratelimit-remaining"] === "0" && Number.isFinite(reset)) this.holdUntil = reset;
  }
}
