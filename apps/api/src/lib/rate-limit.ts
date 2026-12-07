// Counting attempts in Redis (shared by every api copy, survives restarts).
// "Fixed window": a counter that resets itself when its time window ends.
import { redis } from "./queue.js";
import { HttpError } from "./http-error.js";

const k = (key: string) => `ratelimit:${key}`;

function tooMany(seconds: number): never {
  const wait = seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${Math.max(1, seconds)}s`;
  throw new HttpError(429, `Too many attempts. Try again in ${wait}.`);
}

/** Count one attempt; throw 429 once there were more than `limit` in `windowSec`. */
export async function hit(key: string, limit: number, windowSec: number) {
  const [[, count]] = (await redis
    .multi()
    .incr(k(key))
    .expire(k(key), windowSec, "NX") // start the window on the first attempt only
    .exec()) as [[unknown, number], unknown];
  if (count > limit) tooMany(await redis.ttl(k(key)));
}

/** Throw 429 if the counter is already at `limit` (without counting this attempt). */
export async function assertUnder(key: string, limit: number) {
  const count = Number(await redis.get(k(key)));
  if (count >= limit) tooMany(await redis.ttl(k(key)));
}

export const resetLimit = (key: string) => redis.del(k(key));
