/** `GET /api/v1/system/health` (admins): everything the status page shows. */
export interface HealthCheck {
  status: "ok" | "down";
  ms: number;
  note: string;
}

export interface LatencyPoint {
  /** Start of the five-minute bucket, in seconds since the epoch. */
  t: number;
  count: number;
  p50: number;
  p95: number;
}

export interface UptimeDay {
  day: string;
  checks: number;
  /** Share of that day's checks that found everything working; null when nobody was watching. */
  ratio: number | null;
}

export interface Incident {
  incident_id: string;
  title: string;
  state: "investigating" | "resolved";
  body: string;
  started_at: string | null;
  ended_at: string | null;
}

export interface PeerHost {
  host: string;
  follows: number;
  last_activity: string | null;
}

/** A job the server runs by itself, on a timer. */
export interface HealthJob {
  id: string;
  enabled: boolean;
  running: boolean;
  every_minutes: number | null;
  last_run: string | null;
  next_run: string | null;
  /** The last try did not finish. */
  failing: boolean;
  failed_at: string | null;
}

export interface MachineUse {
  /** Percent, 0 to 100. The amounts are missing on servers from before they were sent. */
  cpu: number;
  memory: number;
  disk: number;
  cpu_count?: number | null;
  memory_used_bytes?: number;
  memory_total_bytes?: number;
  disk_used_bytes?: number;
  disk_total_bytes?: number;
}

export interface InstanceHealth {
  status: "ok" | "degraded";
  version: string;
  instance: string | null;
  uptime_s: number;
  checks: Record<string, HealthCheck>;
  latency: { p50: number; p95: number; samples: number; window_seconds: number; series: LatencyPoint[] };
  resources: MachineUse | null;
  uptime_days: UptimeDay[];
  uptime_percent: number | null;
  incidents: Incident[];
  peers: PeerHost[];
  realtime?: { connections: number };
  // Missing on older servers, and null when the server could not read them.
  storage_use?: { used_bytes: number; limit_bytes: number | null; nearly_full: boolean } | null;
  jobs?: HealthJob[];
  backup?: { enabled: boolean; mode: string; last_at: string | null; every_hours: number } | null;
  deliveries?: { waiting: number; failed: number } | null;
}

/** `GET /healthz`: the small answer anyone can ask. */
export interface PublicHealth {
  status: "ok" | "degraded";
}
