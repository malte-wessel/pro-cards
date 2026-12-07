// The weather outside (pure): the weather entity (a forecast), and the sensors of the weather
// station by what they measure. Found by domain, device class, unit and the integration's own
// words (translation keys), never by name: the station is the device that measures wind, rain or
// pressure, its area the outside; a part neither has is read from the weather entity's
// attributes (its value now, no history). A pin in the options wins over every rule.
import { domainOf } from "../color.ts";
import { logOnce } from "../kinds/discover.ts";
import { areaOfEntity, type HomeIndex } from "./index.ts";

// what a weather view shows of the outside, each a sensor
export const WEATHER_ROLES = [
  "temperature",
  "humidity",
  "wind",
  "gust",
  "wind_direction",
  "rain_rate",
  "rain_today",
  "pressure",
  "uv_index",
  "dew_point",
] as const;
export type WeatherRole = (typeof WEATHER_ROLES)[number];

// the options' pins: the weather entity, and a sensor (or none) per role
export type WeatherPins = { entity?: string | false } & Partial<
  Record<WeatherRole, string | false>
>;

export interface Outdoor {
  weather: string | null;
  // which forecasts the weather entity gives
  daily: boolean;
  hourly: boolean;
  sensors: Partial<Record<WeatherRole, string>>;
}

// what a station measures beside temperature and humidity: a device with two of these is one
const STATION_CLASSES = new Set([
  "wind_speed",
  "speed",
  "wind_direction",
  "precipitation",
  "precipitation_intensity",
  "atmospheric_pressure",
  "pressure",
]);
// a rain rate without a device class (a derivative of the rain): its unit says it
const RAIN_RATE_UNITS = new Set(["mm/h", "in/h"]);
// the weather entity's forecasts (its supported features)
const FORECAST_DAILY = 1;
const FORECAST_HOURLY = 2;

export const outdoorOf = (index: HomeIndex, pins: WeatherPins = {}): Outdoor => {
  const { hass } = index;
  const st = (id: string) => hass.states[id];
  const dc = (id: string) => String(st(id)?.attributes?.device_class ?? "");
  const unit = (id: string) => String(st(id)?.attributes?.unit_of_measurement ?? "");
  const key = (id: string) => hass.entities?.[id]?.translation_key ?? "";
  const shown = (id: string) => {
    const e = hass.entities?.[id];
    return !!st(id) && !e?.hidden && !e?.entity_category;
  };
  const said: string[] = [];

  // ----- the weather entity: one that is there and forecasts by the hour, in the order Home
  // Assistant added them (the forecast of the home comes with the onboarding)
  const features = (id: string) => Number(st(id)?.attributes?.supported_features ?? 0);
  const weathers = Object.keys(hass.entities ?? {}).filter(
    (id) => domainOf(id) === "weather" && shown(id),
  );
  const there = (id: string) => !["unavailable", "unknown"].includes(st(id)?.state ?? "");
  const weather =
    pins.entity === false
      ? null
      : (pins.entity ??
        weathers.find((id) => there(id) && features(id) & FORECAST_HOURLY) ??
        weathers.find(there) ??
        weathers[0] ??
        null);
  if (weather && pins.entity === undefined) said.push(`weather ${weather}`);

  // ----- the station: the device that measures most of wind, rain and pressure (two at least)
  let station: string | null = null;
  let best = 1;
  for (const [device, ids] of index.byDevice) {
    const classes = new Set(ids.filter((id) => domainOf(id) === "sensor" && shown(id)).map(dc));
    const n = [...classes].filter((c) => STATION_CLASSES.has(c)).length;
    if (n > best) {
      best = n;
      station = device;
    }
  }
  const own = station ? (index.byDevice.get(station) ?? []).filter(shown) : [];
  const area = own.map((id) => areaOfEntity(hass, id)).find((a) => a) ?? null;
  // where a role is looked for: the station's own sensors, then the rest of its area (the outside)
  const outside = area ? (index.inArea.get(area) ?? []).filter((id) => !own.includes(id)) : [];
  // (in the order Home Assistant added them: an integration adds a station's sensors in its own
  // order, the wind before its gusts)
  const order = new Map(Object.keys(hass.entities ?? {}).map((id, i) => [id, i]));
  const pools = [own, outside].map((ids) =>
    ids
      .filter((id) => domainOf(id) === "sensor")
      .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0)),
  );

  const speed = (id: string) => dc(id) === "wind_speed" || dc(id) === "speed";
  const DEW = /dew/;
  const FEEL = /feel|apparent|chill|heat_index|dew/;
  const GUST = /gust|max/;
  const find: Record<WeatherRole, (id: string) => boolean> = {
    temperature: (id) => dc(id) === "temperature" && !FEEL.test(key(id)),
    humidity: (id) => dc(id) === "humidity",
    wind: (id) => speed(id) && !GUST.test(key(id)),
    gust: (id) => speed(id) && GUST.test(key(id)),
    wind_direction: (id) => dc(id) === "wind_direction" || (!dc(id) && unit(id) === "°"),
    rain_rate: (id) =>
      dc(id) === "precipitation_intensity" || (!dc(id) && RAIN_RATE_UNITS.has(unit(id))),
    // (only one its integration says is the day's: a station's rain counter runs on for years)
    rain_today: (id) => dc(id) === "precipitation" && /today|daily|day/.test(key(id)),
    pressure: (id) => dc(id) === "atmospheric_pressure" || dc(id) === "pressure",
    uv_index: (id) => /uv/.test(key(id)) || unit(id) === "UV index",
    dew_point: (id) => dc(id) === "temperature" && DEW.test(key(id)),
  };
  const sensors: Partial<Record<WeatherRole, string>> = {};
  for (const role of WEATHER_ROLES) {
    const pin = pins[role];
    if (pin === false) continue;
    if (pin) {
      sensors[role] = pin;
      continue;
    }
    for (const pool of pools) {
      const hit = pool.find(find[role]);
      if (hit) {
        sensors[role] = hit;
        said.push(`${role} ${hit}`);
        break;
      }
    }
  }
  // gusts the integration does not name: a second speed beside the wind, on the station itself
  if (!sensors.gust && pins.gust !== false && sensors.wind) {
    const second = pools[0].find((id) => speed(id) && id !== sensors.wind);
    if (second) {
      sensors.gust = second;
      said.push(`gust ${second}`);
    }
  }
  if (said.length)
    logOnce(
      `pro-cards strategy: weather – ${said.join(", ")} (pin weather.<part> to choose another)`,
    );
  return {
    weather,
    daily: !!weather && (features(weather) & FORECAST_DAILY) > 0,
    hourly: !!weather && (features(weather) & FORECAST_HOURLY) > 0,
    sensors,
  };
};
