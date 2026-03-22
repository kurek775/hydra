/* In-memory sliding-window rate limiter — no external dependencies required */

/* Each key maps to an array of request timestamps (epoch ms) */
const windows = new Map<string, number[]>();

/* Periodically clean up stale entries to prevent memory leaks */
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const MAX_WINDOW_MS = 60 * 60 * 1000;

if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, timestamps] of windows) {
      const recent = timestamps.filter((t) => now - t < MAX_WINDOW_MS);
      if (recent.length === 0) {
        windows.delete(key);
      } else {
        windows.set(key, recent);
      }
    }
  }, CLEANUP_INTERVAL_MS).unref?.();
}

/* Rate limit result — allowed indicates whether the request should proceed */
interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds?: number;
}

/* Check whether a request identified by key is within the rate limit window */
export function checkRateLimit(
  key: string,
  windowMs: number,
  maxAttempts: number
): RateLimitResult {
  const now = Date.now();
  const timestamps = windows.get(key) ?? [];
  const windowStart = now - windowMs;
  const recent = timestamps.filter((t) => t >= windowStart);

  if (recent.length >= maxAttempts) {
    const oldestInWindow = recent[0];
    const retryAfterSeconds = Math.ceil(
      (oldestInWindow + windowMs - now) / 1000
    );
    return { allowed: false, retryAfterSeconds };
  }

  recent.push(now);
  windows.set(key, recent);
  return { allowed: true };
}

/* Pre-configured rate limiters for auth endpoints */
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const REGISTER_WINDOW_MS = 60 * 60 * 1000;
const REGISTER_MAX_ATTEMPTS = 5;

/* Check login rate limit — 10 attempts per 15 minutes per IP */
export function checkLoginRateLimit(ip: string): RateLimitResult {
  return checkRateLimit(`login:${ip}`, LOGIN_WINDOW_MS, LOGIN_MAX_ATTEMPTS);
}

/* Check registration rate limit — 5 attempts per hour per IP */
export function checkRegisterRateLimit(ip: string): RateLimitResult {
  return checkRateLimit(
    `register:${ip}`,
    REGISTER_WINDOW_MS,
    REGISTER_MAX_ATTEMPTS
  );
}
