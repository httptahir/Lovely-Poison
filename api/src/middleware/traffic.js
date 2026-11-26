import { query } from "../db.js";

// Counts API hits per hour (buffered in memory, flushed every 30s) → "peak traffic hours".
let buffer = new Map();
const errors = { total: 0, serverErrors: 0 };

export function trafficCounter(req, res, next) {
  const hour = new Date();
  hour.setMinutes(0, 0, 0);
  const key = hour.toISOString();
  buffer.set(key, (buffer.get(key) || 0) + 1);
  errors.total++;
  res.on("finish", () => { if (res.statusCode >= 500) errors.serverErrors++; });
  next();
}

export function errorRate() {
  return errors.total ? Number(((errors.serverErrors / errors.total) * 100).toFixed(2)) : 0;
}

export async function flushTraffic() {
  if (!buffer.size) return;
  const batch = buffer;
  buffer = new Map();
  try {
    for (const [hour, hits] of batch) {
      await query(
        `insert into public.traffic_hourly (hour, hits) values ($1, $2)
         on conflict (hour) do update set hits = public.traffic_hourly.hits + excluded.hits`,
        [hour, hits]
      );
    }
  } catch (err) {
    console.warn("Traffic flush failed:", err.message);
    for (const [hour, hits] of batch) buffer.set(hour, (buffer.get(hour) || 0) + hits);
  }
}

export function startTrafficFlusher() {
  const timer = setInterval(flushTraffic, 30_000);
  timer.unref();
  return timer;
}
