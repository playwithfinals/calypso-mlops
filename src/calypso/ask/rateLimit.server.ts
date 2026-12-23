// Simple per-minute rate limit for the AI endpoints so a script can't use
// up the AI credits. Counts are kept in memory per server instance, so
// it's best effort.

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function allowRequest(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): boolean {
  const b = buckets.get(key);
  if (!b || now >= b.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
    }
    return true;
  }
  if (b.count >= limit) return false;
  b.count++;
  return true;
}

// The visitor's address as the hosting edge reports it.
export function clientKey(request: Request | undefined): string {
  const h = request?.headers;
  const ip =
    h?.get("cf-connecting-ip") ||
    h?.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h?.get("x-real-ip");
  return ip || "unknown";
}

export function resetRateLimits() {
  buckets.clear();
}

// Best-effort protection on each server instance, not a billing ceiling.
// Keep visit counters bounded in time; missing tags share an address bucket.
export function askLimitError(ip: string, session: string | null | undefined, now = Date.now()): string | null {
  if (!allowRequest(`ask:${ip}`, 3, 60_000, now) ||
      !allowRequest("ask:all", 10, 60_000, now)) {
    return "That's a lot of questions at once. Give it a minute and try again.";
  }
  if (!allowRequest(`ask:visit:${ip}:${session || "untagged"}`, 5, 24 * 60 * 60_000, now)) {
    return "You've reached the 5-question limit for this visit. You can still explore the map, graphs and downloads.";
  }
  return null;
}
