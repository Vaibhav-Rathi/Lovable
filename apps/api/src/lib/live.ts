// Live updates for the browser (decision "A": event by event).
//
//   agent ──HTTP──▶ api copy #1 ──PUBLISH project:<id>──▶ Redis ──▶ every api copy ──SSE──▶ browsers
//
// Whichever api copy receives the agent's event publishes it to Redis; every api copy
// is subscribed and forwards it to the browsers connected to IT. So it works with 1 or 10 copies.
import { EventEmitter } from "node:events";
import type { StreamEvent } from "@repo/shared";
import type { Response } from "express";
import { Redis } from "ioredis";
import { env } from "../env.js";
import { redis } from "./queue.js";

const CHANNEL = "project:";

const local = new EventEmitter();
local.setMaxListeners(0); // many browser tabs may watch the same project

// A connection in "subscribe mode" can't run other commands, so it gets its own.
const subscriber = new Redis(env.REDIS_URL);
void subscriber.psubscribe(`${CHANNEL}*`);
subscriber.on("pmessage", (_pattern, channel, raw) => {
  local.emit(channel.slice(CHANNEL.length), JSON.parse(raw) as StreamEvent);
});

/** Send an event to everyone watching this project (on every api copy). */
export function publish(projectId: string, event: StreamEvent) {
  return redis.publish(CHANNEL + projectId, JSON.stringify(event)).catch((err) => {
    console.error("[api] publish failed", err);
    return 0;
  });
}

/** Listen to a project's events. Returns a function that stops listening. */
export function subscribe(projectId: string, listener: (event: StreamEvent) => void) {
  local.on(projectId, listener);
  return () => local.off(projectId, listener);
}

// Open SSE connections, so shutdown can close them (otherwise the server never finishes closing).
export const openStreams = new Set<Response>();

export async function closeLive() {
  for (const res of openStreams) res.end();
  openStreams.clear();
  await subscriber.quit();
}
