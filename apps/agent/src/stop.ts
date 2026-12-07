// The Stop button. api sets a Redis key; we poll it while a run is going on.
// When it appears, we abort whatever we're waiting for (usually the LLM) and wrap up.
import { stopFlagKey } from "@repo/shared";
import { Redis } from "ioredis";
import { env } from "./env.js";

const redis = new Redis(env.REDIS_URL);

const POLL_MS = 1_500;

export async function stopRequested(projectId: string) {
  return (await redis.exists(stopFlagKey(projectId))) === 1;
}

/** Gives an AbortSignal that fires as soon as the user presses Stop. Call dispose() when done. */
export function watchForStop(projectId: string) {
  const controller = new AbortController();
  const timer = setInterval(() => {
    stopRequested(projectId)
      .then((stop) => {
        if (stop) controller.abort(new Error("Stopped by the user"));
      })
      .catch(() => {}); // Redis hiccup: just check again next time
  }, POLL_MS);

  return {
    signal: controller.signal,
    dispose: () => clearInterval(timer),
  };
}

export const closeStopWatcher = () => redis.quit();
