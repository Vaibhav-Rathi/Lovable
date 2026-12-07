/** Header that internal services (api <-> agent <-> sandbox) use to trust each other. */
export const INTERNAL_SECRET_HEADER = "x-internal-secret";

/** Default local ports for each app. (Not 6000: fetch() refuses that port, it is X11's.) */
export const PORTS = {
  web: 3000,
  api: 4000,
  agent: 5000,
  sandbox: 7000,
} as const;

export type ServiceName = keyof typeof PORTS;
