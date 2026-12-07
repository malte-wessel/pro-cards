// The weather view's cards (LAYOUT.md: a mosaic): the weather card (now, the next hours and days),
// the sun's day and where it stands over the house, the last day of temperature, wind and rain,
// rain, pressure and wind as posters, and the rest as small tiles; each only where the house has
// it, the mosaic closing up around what is not there. The header says the outside in badges.
import type { CardConfigBase } from "../shared/ha.ts";
import type { HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import { outdoorOf, type Outdoor, type WeatherRole } from "../shared/strategy/weather.ts";
import { mosaicSection, type MosaicItem } from "./compile.ts";
import { st } from "./strings.ts";

type Config = CardConfigBase;
type Key = Parameters<typeof st>[1];

export const outdoor = (index: HomeIndex) => outdoorOf(index, index.options.weather);

// the unit of a weather entity's attribute (its own `*_unit` attribute)
const UNIT_ATTRS: Record<string, string> = {
  temperature: "temperature_unit",
  dew_point: "temperature_unit",
  pressure: "pressure_unit",
  wind_speed: "wind_speed_unit",
};
const attrUnit = (hass: StrategyHass, weather: string, attr: string) =>
  attr === "humidity"
    ? "%"
    : String(hass.states[weather]?.attributes?.[UNIT_ATTRS[attr] ?? ""] ?? "") || undefined;

// a role's value: its sensor, else the weather entity's attribute of the same (its value now, no
// history); null where neither has it
const valueOf = (
  hass: StrategyHass,
  o: Outdoor,
  role: WeatherRole,
  attr: string | null,
): Config | null => {
  const sensor = o.sensors[role];
  if (sensor) return { entity: sensor };
  if (!attr || !o.weather || hass.states[o.weather]?.attributes?.[attr] === undefined) return null;
  const unit = attrUnit(hass, o.weather, attr);
  return { entity: o.weather, attribute: attr, ...(unit && { unit }) };
};

// the header's badges: the temperature, the wind and today's rain
export const outdoorBadges = (index: HomeIndex): Config[] => {
  const { hass } = index;
  const o = outdoor(index);
  const badges: [WeatherRole, string | null, string][] = [
    ["temperature", "temperature", "mdi:thermometer"],
    ["wind", "wind_speed", "mdi:weather-windy"],
    ["rain_today", null, "mdi:weather-rainy"],
  ];
  return badges.flatMap(([role, attr, icon]) => {
    const v = valueOf(hass, o, role, attr);
    return v ? [{ ...v, icon, decimals: role === "temperature" ? 1 : 0 }] : [];
  });
};

// the small tiles: what has no poster of its own, three to a stack
const SMALL: [WeatherRole, string, Key, string][] = [
  ["uv_index", "uv_index", "uv_index", "mdi:sun-wireless"],
  ["humidity", "humidity", "humidity", "mdi:water-percent"],
  ["dew_point", "dew_point", "dew_point", "mdi:thermometer-water"],
  ["pressure", "pressure", "pressure", "mdi:gauge"],
  ["wind", "wind_speed", "wind", "mdi:weather-windy"],
];

export const weatherSection = (index: HomeIndex): Config => {
  const { hass } = index;
  const o = outdoor(index);
  const s = o.sensors;
  const items: MosaicItem[] = [];

  // the weather card: now, the next six hours, the next days (the forecasts it gives)
  const forecast = (mode: "hourly" | "daily") => ({
    type: "forecast",
    mode,
    layout: "horizontal",
    ...(mode === "hourly" ? { hours: 6 } : { days: 5 }),
    title: st(hass, mode === "hourly" ? "next_hours" : "next_days"),
    divider: true,
    show: [],
    icon_size: 32,
  });
  const top = o.weather ? 2 + (o.hourly ? 2 : 0) + (o.daily ? 3 : 0) : 4;
  if (o.weather)
    items.push({
      card: {
        type: "custom:weather-card-pro",
        entity: o.weather,
        sections: [
          { type: "hero" },
          ...(o.hourly ? [forecast("hourly")] : []),
          ...(o.daily ? [forecast("daily")] : []),
        ],
      },
      wide: { w: 2, h: top },
      phone: { w: 2, h: top },
    });

  // the sun's day, and where it stands over the house
  if (hass.states["sun.sun"])
    items.push({
      card: { type: "custom:poster-card-pro", kind: "sun" },
      wide: { w: 1, h: top },
      phone: { w: 1, h: 4 },
    });
  items.push({
    card: { type: "custom:sun-azimuth-card-pro", show_summary: false, camera: 280 },
    wide: { w: 1, h: top },
    phone: { w: 1, h: 4 },
  });

  // the last day of temperature, wind and rain (sensors only: a weather entity keeps no history of
  // its own here)
  const history = (
    [
      ["temperature", "temperature"],
      ["wind", "wind"],
      ["rain_rate", "rain"],
    ] as [WeatherRole, Key][]
  ).flatMap(([role, name]) =>
    s[role]
      ? [
          {
            entity: s[role],
            name: st(hass, name),
            ...(role === "temperature" && { decimals: 1 }),
            visual: { type: "strip", hours: 24, bucket: 30 },
          },
        ]
      : [],
  );
  if (history.length) {
    const h = [0, 3, 5, 6][history.length];
    items.push({
      card: {
        type: "custom:tile-group-card-pro",
        title: st(hass, "last_24h"),
        icon: "mdi:chart-timeline",
        tiles: history,
      },
      wide: { w: 2, h },
      phone: { w: 2, h },
    });
  }

  // rain, pressure and wind as posters, where a sensor says them
  const poster = (card: Config): MosaicItem => ({
    card: { type: "custom:poster-card-pro", ...card },
    wide: { w: 1, h: 3 },
    phone: { w: 1, h: 3 },
  });
  if (s.rain_rate)
    items.push(
      poster({
        entity: s.rain_rate,
        kind: "rain",
        name: st(hass, "rain"),
        visual: { type: "flow", variant: "drops" },
        ...((s.wind || s.wind_direction) && {
          inputs: {
            ...(s.wind && { wind: s.wind }),
            ...(s.wind_direction && { direction: s.wind_direction }),
          },
        }),
      }),
    );
  if (s.pressure)
    items.push(
      poster({
        entity: s.pressure,
        name: st(hass, "pressure"),
        decimals: 0,
        color: "indigo",
        visual: { type: "sparkline", hours: 24 },
      }),
    );
  if (s.wind)
    items.push(
      poster({
        entity: s.wind,
        kind: "wind",
        name: st(hass, "wind"),
        visual: { type: "flow", variant: "lines" },
        ...((s.wind_direction || s.gust) && {
          inputs: {
            ...(s.wind_direction && { direction: s.wind_direction }),
            ...(s.gust && { gust: s.gust }),
          },
        }),
      }),
    );

  // the rest as small tiles: what has no poster above, from a sensor or the weather entity
  const small = SMALL.filter(([role]) => !(role === "pressure" && s.pressure))
    .filter(([role]) => !(role === "wind" && s.wind))
    .flatMap(([role, attr, name, icon]) => {
      const v = valueOf(hass, o, role, attr);
      return v
        ? [
            {
              type: "custom:tile-card-pro",
              ...v,
              name: st(hass, name),
              icon,
              // (a weather entity's tile is its condition and forecast: here only the value)
              status: false,
              secondary: false,
              visual: false,
              ...(role === "uv_index" && { unit: "", decimals: 1 }),
            },
          ]
        : [];
    });
  for (let i = 0; i < small.length; i += 3) {
    const tiles = small.slice(i, i + 3);
    items.push({
      card: {
        type: "custom:layout-card-pro",
        rows: tiles.map(() => "1fr"),
        cards: tiles,
      },
      wide: { w: 1, h: 3 },
      phone: { w: 1, h: 3 },
    });
  }

  return mosaicSection(items);
};
