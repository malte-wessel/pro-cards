// Forecast helpers (pure): feature checks, windows, series for the plots and per-day summaries.
import type { ForecastEntry, HassEntity, WeatherForecastType } from "../ha.ts";
import type { Point } from "../history.ts";
import { zonedParts } from "../calendar.ts";
import { WEATHER_FEATURE } from "./constants.ts";

export const supportsForecast = (st: HassEntity | undefined, type: WeatherForecastType) =>
  ((Number(st?.attributes?.supported_features) || 0) & WEATHER_FEATURE[type]) !== 0;

// the forecast type a daily section subscribes to: daily, else twice daily collapsed to days
export const dailyTypeOf = (st: HassEntity | undefined): "daily" | "twice_daily" | null =>
  supportsForecast(st, "daily")
    ? "daily"
    : supportsForecast(st, "twice_daily")
      ? "twice_daily"
      : null;

export const timeOf = (e: ForecastEntry) => new Date(e.datetime).getTime();
export const hourStart = (t: number) => t - (t % 3600e3);
// the hourly window: from the start of the current hour, `hours` ahead
export const hourlyWindow = (now: number, hours: number) => {
  const t0 = hourStart(now);
  return { t0, t1: t0 + hours * 3600e3 };
};

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v)
    ? v
    : typeof v === "string" && v !== "" && Number.isFinite(Number(v))
      ? Number(v)
      : null;

// one numeric key of the forecast as a series the entity plots can draw
export const forecastPoints = (
  fc: readonly ForecastEntry[] | null | undefined,
  key: keyof ForecastEntry,
): Point[] => {
  if (!fc) return [];
  const out: Point[] = [];
  for (const e of fc) {
    const t = timeOf(e),
      v = num(e[key]);
    if (!Number.isFinite(t) || v === null) continue;
    out.push({ t, v, s: String(v) });
  }
  return out.sort((a, b) => a.t - b.t);
};

// the hourly entries inside [t0, t1)
export const hoursIn = (fc: readonly ForecastEntry[] | null | undefined, t0: number, t1: number) =>
  (fc || [])
    .filter((e) => {
      const t = timeOf(e);
      return t >= t0 && t < t1;
    })
    .sort((a, b) => timeOf(a) - timeOf(b));

// a night period stamped before noon is stamped at its middle (SMHI, Met Office: noon and
// midnight), not at its start (NWS, Google, Xiaomi: the morning and the evening), and is the
// night of the evening before
export const nightAtMiddle = (e: ForecastEntry, tz: string) =>
  e.is_daytime === false && zonedParts(timeOf(e), tz).h < 12;

// the periods of a twice-daily forecast from the one under way, `days` days of a day and a night
// each. A period runs from its start to the next one's: its stamp, or, where the forecast stamps
// its periods' middles, halfway from the stamp before. A night's temperature is its low:
// `templow` where the integration sends one (SMHI sends a period's high and low, Met Office a
// range), else `temperature` (NWS, Google), as daysOf reads a night.
export const periodsFrom = (
  fc: readonly ForecastEntry[],
  now: number,
  days: number,
  tz: string,
): ForecastEntry[] => {
  const sorted = fc
    .filter((e) => Number.isFinite(timeOf(e)))
    .map((e) =>
      e.is_daytime === false && typeof e.templow === "number"
        ? { ...e, temperature: e.templow }
        : e,
    )
    .sort((a, b) => timeOf(a) - timeOf(b));
  const middles = sorted.some((e) => nightAtMiddle(e, tz));
  const startOf = (i: number) => {
    const at = timeOf(sorted[i]);
    if (!middles) return at;
    // the first period: as far before its stamp as the next one is after it
    const before = i > 0 ? timeOf(sorted[i - 1]) : 2 * at - timeOf(sorted[i + 1] ?? sorted[i]);
    return (before + at) / 2;
  };
  let first = 0;
  while (first + 1 < sorted.length && startOf(first + 1) <= now) first++;
  return sorted.slice(first, first + 2 * days);
};

export interface Day {
  // a day: the local midnight of its date (daysOf); an hour: its start
  t: number;
  condition: string | null;
  hi: number | null;
  lo: number | null;
  precipitation: number | null;
  probability: number | null;
  wind: number | null;
  // an hour's own `is_daytime` when the forecast carries it (hours only: a day is collapsed)
  daytime?: boolean | null;
}

const dayOf = (e: ForecastEntry): Day => ({
  t: timeOf(e),
  condition: e.condition ?? null,
  hi: num(e.temperature),
  lo: num(e.templow),
  precipitation: num(e.precipitation),
  probability: num(e.precipitation_probability),
  wind: num(e.wind_speed),
});

// the calendar day an entry of a `daily` forecast is for: a stamp at exactly midnight UTC names
// that UTC date (integrations that work in UTC stamp their days so: in New York, Tuesday's 00:00Z
// is still Monday evening), any other stamp the local date it falls on. Not for a twice-daily
// forecast: its stamps are times (NWS starts a night at 19:00 in New York, which is 00:00Z)
export const entryDate = (t: number): Date => {
  const d = new Date(t);
  return t % 86400e3 === 0
    ? new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    : new Date(d.getFullYear(), d.getMonth(), d.getDate());
};

// the days of a daily forecast; a twice-daily forecast is collapsed per local date (high from
// the day entry, low from the night entry, rain summed, probability the maximum).
// The one place that says which date an entry belongs to: a day's `t` is that date's local
// midnight, whatever the stamp was
export const daysOf = (
  fc: readonly ForecastEntry[] | null | undefined,
  type: "daily" | "twice_daily",
  n: number,
): Day[] => {
  if (!fc) return [];
  const sorted = [...fc].sort((a, b) => timeOf(a) - timeOf(b));
  if (type === "daily")
    return sorted.map((e) => ({ ...dayOf(e), t: entryDate(timeOf(e)).getTime() })).slice(0, n);
  const days = new Map<number, Day>();
  for (const e of sorted) {
    const d = dayOf(e);
    const key = new Date(d.t).setHours(0, 0, 0, 0);
    const cur = days.get(key);
    const day = e.is_daytime !== false;
    if (!cur) {
      days.set(key, {
        ...d,
        t: key,
        hi: day ? d.hi : null,
        lo: day ? d.lo : (d.lo ?? d.hi),
      });
      continue;
    }
    if (day) {
      cur.hi = cur.hi === null ? d.hi : Math.max(cur.hi, d.hi ?? cur.hi);
      // the day entry's condition describes the day; a night-first day keeps the night's until then
      cur.condition = d.condition ?? cur.condition;
    } else {
      const lo = d.lo ?? d.hi;
      cur.lo = cur.lo === null ? lo : lo === null ? cur.lo : Math.min(cur.lo, lo);
    }
    if (d.precipitation !== null) cur.precipitation = (cur.precipitation ?? 0) + d.precipitation;
    if (d.probability !== null) cur.probability = Math.max(cur.probability ?? 0, d.probability);
    if (d.wind !== null) cur.wind = Math.max(cur.wind ?? 0, d.wind);
  }
  return [...days.values()].map((d) => ({ ...d, hi: d.hi ?? d.lo, lo: d.lo ?? d.hi })).slice(0, n);
};

// a row of a forecast section: a day (high and low) or an hour (the temperature as `hi`)
export type ForecastRow = Day;
// the next `n` hours from the start of the current hour as rows
export const hoursOf = (
  fc: readonly ForecastEntry[] | null | undefined,
  now: number,
  n: number,
): ForecastRow[] => {
  const { t0, t1 } = hourlyWindow(now, n);
  return hoursIn(fc, t0, t1).map((e) => ({ ...dayOf(e), lo: null, daytime: e.is_daytime ?? null }));
};

// the temperature span the daily bars share
export const dailyRange = (days: readonly Day[]): { min: number; max: number } | null => {
  let min = Infinity,
    max = -Infinity;
  for (const d of days) {
    if (d.lo !== null) min = Math.min(min, d.lo);
    if (d.hi !== null) max = Math.max(max, d.hi);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  if (max - min < 1) max = min + 1;
  return { min, max };
};

// whether a day (daysOf) is today
export const isToday = (t: number, now: number) =>
  new Date(t).toDateString() === new Date(now).toDateString();
// today's day of a daily forecast: its first two days, as an integration pushes a new forecast
// only when it updates, so for a while after midnight the first is still yesterday's
export const todayOf = (
  fc: readonly ForecastEntry[] | null | undefined,
  type: "daily" | "twice_daily",
  now: number,
): Day | null => daysOf(fc, type, 2).find((d) => isToday(d.t, now)) ?? null;
