import { z } from "zod";

/** Every service exposes GET /health and returns this shape. */
export const healthResponseSchema = z.object({
  service: z.enum(["api", "agent", "sandbox"]),
  status: z.literal("ok"),
  time: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
