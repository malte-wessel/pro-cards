import {
  groupEntitiesFromForm,
  groupEntitiesToForm,
  sectionFromForm,
  sectionSchema,
  sectionToForm,
  WEATHER_LABELS,
  weatherFromForm,
  weatherSchema,
  weatherToForm,
} from "../../src/weather/editor.ts";
import { hasString } from "../../src/shared/i18n.ts";
import { docExamples, withNested } from "./docs-examples.ts";
import { describe, it, expect, vi } from "vitest";
import { WeatherCard } from "../../src/weather-card.ts";
import { resetDeprecatedKeys } from "../../src/shared/card.ts";
import { normalizeWeatherCardConfig, wantedForecasts } from "../../src/weather/config.ts";
import { PICTURED, pictureSvg } from "../../src/shared/weather/pictures.ts";
import { conditionIcon, conditionText, isNight } from "../../src/shared/weather/conditions.ts";
import {
  dailyRange,
  dailyTypeOf,
  periodsFrom,
  daysOf,
  forecastPoints,
  hourlyWindow,
  hoursIn,
  hoursOf,
  supportsForecast,
} from "../../src/shared/weather/forecast.ts";
import type {
  ForecastEntry,
  HaFormSchema,
  HassEntity,
  HomeAssistant,
} from "../../src/shared/ha.ts";

const W = "weather.home";
const st = (attributes: Record<string, unknown>, state = "sunny") =>
  ({ entity_id: W, state, attributes }) as unknown as HassEntity;
const hass = (states: Record<string, HassEntity>, language = "en") =>
  ({ states, locale: { language } }) as unknown as HomeAssistant;

describe("weather-card config", () => {
  it("is registered and needs a weather entity", () => {
    expect(customElements.get("weather-card-pro")).toBe(WeatherCard);
    expect(window.customCards?.some((c) => c.type === "weather-card-pro")).toBe(true);
    expect(() => normalizeWeatherCardConfig(null)).toThrow(/invalid config/);
    expect(() => normalizeWeatherCardConfig({})).toThrow(/weather entity/);
    expect(() => normalizeWeatherCardConfig({ entity: "sensor.a" })).toThrow(/weather entity/);
  });
  it("is a tile without sections and carries the card's items first", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      name: "Home",
      color: "amber",
      rules: [{ state: "rainy", color: "blue", tint_card: true }],
      temperature_rules: [{ below: 5, color: "indigo", status: "Cold" }],
      tap_action: "none",
    });
    expect(c).toMatchObject({ layout: "tile", hasHeader: false, sections: [], groups: [] });
    expect(c.entities.map((e) => e.valueSrc)).toEqual([
      { kind: "state" },
      { kind: "attribute", key: "temperature" },
      { kind: "attribute", key: "precipitation" },
      { kind: "attribute", key: "precipitation_probability" },
      { kind: "attribute", key: "wind_speed" },
    ]);
    expect(c.entities[c.condIdx]).toMatchObject({
      name: "Home",
      color: "amber",
      rules: [{ state: "rainy", tintCard: true }],
      tap: { action: "none" },
    });
    expect(c.entities[c.tempIdx].rules).toMatchObject([
      { below: 5, color: "indigo", label: "Cold" },
    ]);
    // the tile shows no forecast, the hero does
    expect(wantedForecasts(c)).toEqual({ hourly: false, daily: false, twiceDaily: false });
    expect(
      wantedForecasts(normalizeWeatherCardConfig({ entity: W, sections: [{ type: "hero" }] })),
    ).toEqual({ hourly: false, daily: true, twiceDaily: false });
    expect(normalizeWeatherCardConfig({ entity: W, title: "x" })).toMatchObject({
      layout: "tile",
      hasHeader: true,
    });
  });
  it("rejects unknown section types; a section without type is a group like the sections card", () => {
    expect(() => normalizeWeatherCardConfig({ entity: W, sections: [{ type: "hourly" }] })).toThrow(
      /sections\[0\].type must be one of hero \| row/,
    );
    expect(() => normalizeWeatherCardConfig({ entity: W, sections: [{ title: "x" }] })).toThrow(
      /sections\[0\] needs a 'type' or 'entities'/,
    );
    expect(() =>
      normalizeWeatherCardConfig({
        entity: W,
        sections: [{ layout: "hero", entities: ["humidity"] }],
      }),
    ).toThrow(/sections\[0\].layout must be one of row \| list/);
    const c = normalizeWeatherCardConfig({
      entity: W,
      sections: [{ entities: ["humidity"] }, { layout: "row", entities: ["wind_speed"] }],
    });
    expect(c.sections[0]).toMatchObject({ kind: "entities", group: { layout: "list" } });
    expect(c.sections[1]).toMatchObject({ kind: "entities", group: { layout: "row" } });
  });
  it("hero sections take name / secondary overrides and their own rules", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      rules: [{ state: "rainy", color: "blue" }],
      sections: [
        { type: "hero" },
        {
          type: "hero",
          title: "Garden",
          name: "Garden",
          secondary: "x",
          temperature_rules: [{ above: 0, color: "red" }],
        },
      ],
    });
    expect(c.layout).toBe("sections");
    expect(c.sections[0]).toEqual({
      visibility: null,
      kind: "hero",
      title: null,
      name: null,
      secondary: null,
      condIdx: 0,
      tempIdx: 1,
      divider: false,
      iconSize: 56,
      icons: { base: "hass", map: {} },
    });
    expect(c.sections[1]).toMatchObject({
      kind: "hero",
      title: "Garden",
      name: "Garden",
      secondary: "x",
      condIdx: 5,
      tempIdx: 6,
    });
    // the section's pair: the card's condition rules (not overridden) and its own temperature rules
    expect(c.entities[5].rules).toMatchObject([{ state: "rainy" }]);
    expect(c.entities[6].rules).toMatchObject([{ above: 0, color: "red" }]);
    expect(c.entities[6].valueSrc).toEqual({ kind: "attribute", key: "temperature" });
  });
  it("group sections are entity groups whose entries may name weather attributes", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      sections: [
        {
          type: "row",
          title: "Now",
          entities: [
            "humidity",
            "apparent_temperature",
            "something_else",
            "sensor.uv_index",
            { attribute: "visibility", decimals: 0 },
            { entity: "sensor.a", name: "A", visual: "ring" },
          ],
        },
        { type: "table", entities: ["pressure"], align: "start" },
        { type: "grid", columns: 3, entities: ["humidity", "wind_speed"] },
        { type: "column", entities: ["cloud_coverage"] },
        { type: "list", divider: true, entities: ["dew_point"] },
      ],
    });
    expect(c.sections.map((s) => s.kind)).toEqual([
      "entities",
      "entities",
      "entities",
      "entities",
      "entities",
    ]);
    const row = c.sections[0];
    if (row.kind !== "entities") throw new Error();
    expect(row.title).toBe("Now");
    expect(row.group).toMatchObject({ layout: "row", align: "stretch", idxs: [5, 6, 7, 8, 9, 10] });
    const [hum, feels, other, uv, vis, a] = row.group.idxs.map((i) => c.entities[i]);
    expect(hum).toMatchObject({
      entity: W,
      valueSrc: { kind: "attribute", key: "humidity" },
      icon: "mdi:water-percent",
      unit: "%",
      nameKey: "weather.attr.humidity",
      item: { showName: true, showValue: true, showIcon: true, namePosition: "below" },
    });
    expect(feels).toMatchObject({ unitAttr: "temperature_unit", unit: null });
    expect(other).toMatchObject({ entity: W, name: "something_else" });
    expect(other.nameKey).toBeUndefined();
    expect(uv).toMatchObject({ entity: "sensor.uv_index", valueSrc: { kind: "state" } });
    expect(vis).toMatchObject({
      entity: W,
      valueSrc: { kind: "attribute", key: "visibility" },
      decimals: 0,
    });
    expect(a).toMatchObject({ entity: "sensor.a", name: "A", visual: "ring" });
    expect(c.groups).toHaveLength(5);
    expect(c.groups[1]).toMatchObject({ layout: "table", align: "start" });
    expect(c.groups[2]).toMatchObject({ layout: "grid", columns: 3 });
    expect(c.groups[4]).toMatchObject({ layout: "list", divider: true });
    expect(() => normalizeWeatherCardConfig({ entity: W, sections: [{ type: "row" }] })).toThrow(
      /entities/,
    );
  });
  it("forecast sections: mode, layout, count, rain figures, rules", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      sections: [
        { type: "forecast" },
        {
          type: "forecast",
          mode: "hourly",
          hours: 99,
          layout: "horizontal",
          show: [],
          divider: true,
        },
        {
          type: "forecast",
          days: 0,
          show: ["precipitation", "nope", "precipitation"],
          rules: [{ state: "rainy", icon: "mdi:umbrella" }],
        },
      ],
    });
    expect(c.sections[0]).toEqual({
      visibility: null,
      kind: "forecast",
      mode: "daily",
      layout: "vertical",
      count: 7,
      show: ["probability"],
      title: null,
      condIdx: 0,
      tempIdx: 1,
      divider: false,
      iconSize: 22,
      icons: { base: "hass", map: {} },
    });
    expect(c.sections[1]).toMatchObject({
      mode: "hourly",
      layout: "horizontal",
      count: 48,
      show: [],
    });
    expect(c.sections[2]).toMatchObject({
      count: 1,
      show: ["precipitation"],
      condIdx: 5,
      tempIdx: 6,
    });
    expect(c.entities[5].rules).toMatchObject([{ state: "rainy", icon: "mdi:umbrella" }]);
    expect(wantedForecasts(c)).toEqual({ hourly: true, daily: true, twiceDaily: false });
    expect(() =>
      normalizeWeatherCardConfig({ entity: W, sections: [{ type: "forecast", mode: "weekly" }] }),
    ).toThrow(/mode must be one of hourly \| daily/);
    expect(() =>
      normalizeWeatherCardConfig({ entity: W, sections: [{ type: "forecast", layout: "grid" }] }),
    ).toThrow(/layout must be one of vertical \| horizontal/);
  });
  it("trend sections: the multi trend options and show entries", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      sections: [
        { type: "trend" },
        {
          type: "trend",
          mode: "hourly",
          hours: 6,
          title: "Soon",
          layout: "lanes",
          x_axis: false,
          y_axis: true,
          show_legend: false,
          show: [
            { quantity: "wind", name: "Breeze", color: "teal" },
            "temperature",
            { quantity: "nope" },
            "wind",
            { quantity: "temperature", color: 3 },
          ],
          temperature_rules: [{ above: 25, color: "red" }],
        },
      ],
    });
    expect(c.sections[0]).toEqual({
      visibility: null,
      kind: "trend",
      mode: "daily",
      count: 7,
      show: [
        { quantity: "temperature", name: null, color: null },
        { quantity: "precipitation", name: null, color: null },
      ],
      layout: "auto",
      xAxis: true,
      yAxis: false,
      showLegend: true,
      title: null,
      condIdx: 0,
      tempIdx: 1,
      divider: false,
    });
    expect(
      normalizeWeatherCardConfig({
        entity: W,
        sections: [{ type: "trend", show: ["wind_speed", "precipitation_probability"] }],
      }).sections[0],
    ).toMatchObject({
      show: [
        { quantity: "wind", name: null, color: null },
        { quantity: "probability", name: null, color: null },
      ],
    });
    expect(c.sections[1]).toMatchObject({
      mode: "hourly",
      count: 6,
      title: "Soon",
      layout: "lanes",
      xAxis: false,
      yAxis: true,
      showLegend: false,
      show: [
        { quantity: "wind", name: "Breeze", color: "teal" },
        { quantity: "temperature", name: null, color: null },
      ],
      tempIdx: 6,
    });
    expect(wantedForecasts(c)).toEqual({ hourly: true, daily: true, twiceDaily: false });
    expect(() =>
      normalizeWeatherCardConfig({ entity: W, sections: [{ type: "trend", layout: "stack" }] }),
    ).toThrow(/layout must be one of auto \| overlay \| lanes/);
  });
  it("icons: the hass pictures by default, mdi, or a map, per card or section; icon sizes", () => {
    const dflt = normalizeWeatherCardConfig({
      entity: W,
      sections: [{ type: "hero" }, { type: "forecast", icons: "mdi" }],
    });
    expect(dflt).toMatchObject({ icons: { base: "hass", map: {} }, iconSize: 36 });
    expect(dflt.sections[0]).toMatchObject({ iconSize: 56, icons: { base: "hass", map: {} } });
    expect(dflt.sections[1]).toMatchObject({ iconSize: 22, icons: { base: "mdi", map: {} } });
    // icon_style reaches the condition item, the card's and a section's own
    const plain = normalizeWeatherCardConfig({
      entity: W,
      icon_style: "plain",
      sections: [{ type: "hero", name: "Now" }],
    });
    expect(plain.entities[0].iconStyle).toBe("plain");
    const hero = plain.sections[0];
    expect("condIdx" in hero && hero.condIdx).toBe(5);
    if ("condIdx" in hero) expect(plain.entities[hero.condIdx].iconStyle).toBe("plain");
    const c = normalizeWeatherCardConfig({
      entity: W,
      icons: { rainy: "/local/rain.svg", sunny: "mdi:x", nope: "mdi:y", cloudy: "" },
      icon_size: 999,
      sections: [
        { type: "hero", icon_size: 1 },
        { type: "forecast", icon_size: "30" },
      ],
    });
    expect(c.icons).toEqual({ base: "hass", map: { rainy: "/local/rain.svg", sunny: "mdi:x" } });
    expect(c.iconSize).toBe(160);
    expect(c.sections[0]).toMatchObject({ iconSize: 12 });
    expect(c.sections[1]).toMatchObject({ iconSize: 30 });
    expect(normalizeWeatherCardConfig({ entity: W, icons: "mdi" }).icons).toEqual({
      base: "mdi",
      map: {},
    });
    // a section merges over the card: its map adds to the card's, a preset keeps the card's map
    const merged = normalizeWeatherCardConfig({
      entity: W,
      icons: { rainy: "mdi:r" },
      sections: [
        { type: "hero", icons: { sunny: "mdi:s" } },
        { type: "forecast", icons: "mdi" },
      ],
    });
    expect(merged.sections[0]).toMatchObject({
      icons: { base: "hass", map: { rainy: "mdi:r", sunny: "mdi:s" } },
    });
    expect(merged.sections[1]).toMatchObject({ icons: { base: "mdi", map: { rainy: "mdi:r" } } });
    expect(() => normalizeWeatherCardConfig({ entity: W, icons: "svg" })).toThrow(/icons must be/);
    expect(() => normalizeWeatherCardConfig({ entity: W, icons: ["hass"] })).toThrow(
      /icons must be/,
    );
  });
  it("puts header entities last", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      header_entities: ["sun.sun"],
      sections: [{ type: "hero" }, { type: "row", entities: ["humidity"] }],
    });
    expect(c.headerIdxs).toEqual([6]);
    expect(c.hasHeader).toBe(true);
  });
  it("sections take visibility conditions that read the weather entity by default", () => {
    const rainy = [{ condition: "state", state: "rainy" }];
    const c = normalizeWeatherCardConfig({
      entity: W,
      sections: [
        { type: "hero", visibility: rainy },
        { type: "row", entities: ["humidity"], visibility: rainy },
        { type: "forecast", mode: "daily" },
      ],
    });
    const expected = [
      { kind: "state", entity: W, attribute: null, values: ["rainy"], negate: false },
    ];
    expect(c.sections.map((s) => s.visibility)).toEqual([expected, expected, null]);
    // an entity section's conditions are the section's, not its group's
    const group = c.sections[1].kind === "entities" ? c.sections[1].group : null;
    expect(group?.visibility).toBeNull();
    expect(() =>
      normalizeWeatherCardConfig({ entity: W, sections: [{ type: "hero", visibility: [{}] }] }),
    ).toThrow("'sections[0].visibility[0]' needs 'condition'");
  });
});

describe("pictures", () => {
  it("composes the Home Assistant pictures from their parts", () => {
    expect(PICTURED.size).toBe(14);
    expect(pictureSvg("exceptional")).toBeNull();
    expect(pictureSvg("nope")).toBeNull();
    const sunny = pictureSvg("sunny")!;
    expect(sunny).toContain('class="sun"');
    expect(sunny).not.toContain("cloud");
    expect(pictureSvg("sunny", true)).toContain('class="moon"');
    const rainy = pictureSvg("rainy")!;
    expect(rainy).toContain("cloud-back");
    expect(rainy).toContain("cloud-front");
    expect(rainy.match(/class="rain"/g)).toHaveLength(4);
    expect(pictureSvg("pouring")!.match(/class="rain"/g)).toHaveLength(6);
    expect(pictureSvg("lightning-rainy")).toContain('class="sun"');
    expect(pictureSvg("snowy-rainy")!.match(/class="snow"/g)).toHaveLength(3);
    expect(pictureSvg("windy")!.match(/cloud-back/g)).toHaveLength(3);
    expect(pictureSvg("partlycloudy", true)).toContain('class="moon"');
    expect(pictureSvg("clear-night")).not.toContain('class="sun"');
  });
});

describe("conditions", () => {
  it("maps conditions to icons with night variants and translated names", () => {
    expect(conditionIcon("rainy")).toBe("mdi:weather-rainy");
    expect(conditionIcon("sunny")).toBe("mdi:weather-sunny");
    expect(conditionIcon("sunny", true)).toBe("mdi:weather-night");
    expect(conditionIcon("partlycloudy", true)).toBe("mdi:weather-night-partly-cloudy");
    expect(conditionIcon("unknown")).toBe("mdi:help-circle-outline");
    expect(conditionText(hass({}), "lightning-rainy")).toBe("Thunderstorms");
    expect(conditionText(hass({}, "de"), "partlycloudy")).toBe("Teilweise bewölkt");
    expect(conditionText(hass({}), "weird")).toBe("weird");
    expect(isNight(hass({ "sun.sun": st({}, "below_horizon") }))).toBe(true);
    expect(isNight(hass({}))).toBe(false);
  });
});

describe("forecast", () => {
  const H = 3600e3;
  const entry = (t: number, extra: Partial<ForecastEntry>): ForecastEntry => ({
    datetime: new Date(t).toISOString(),
    ...extra,
  });
  it("reads the supported forecast types", () => {
    expect(supportsForecast(st({ supported_features: 3 }), "hourly")).toBe(true);
    expect(supportsForecast(st({ supported_features: 1 }), "hourly")).toBe(false);
    expect(dailyTypeOf(st({ supported_features: 3 }))).toBe("daily");
    expect(dailyTypeOf(st({ supported_features: 6 }))).toBe("twice_daily");
    expect(dailyTypeOf(st({ supported_features: 2 }))).toBeNull();
    expect(dailyTypeOf(undefined)).toBeNull();
  });
  it("windows from the current hour and picks the entries inside", () => {
    const now = Date.UTC(2026, 5, 21, 12, 34);
    const { t0, t1 } = hourlyWindow(now, 3);
    expect(t0).toBe(Date.UTC(2026, 5, 21, 12));
    expect(t1).toBe(t0 + 3 * H);
    const fc = [4, 0, 1, 2, 3].map((i) => entry(t0 + i * H, { temperature: 10 + i }));
    expect(hoursIn(fc, t0, t1).map((e) => e.temperature)).toEqual([10, 11, 12]);
    expect(forecastPoints(fc, "temperature").map((p) => p.v)).toEqual([10, 11, 12, 13, 14]);
    expect(forecastPoints([entry(t0, { temperature: null })], "temperature")).toEqual([]);
    expect(forecastPoints(null, "temperature")).toEqual([]);
    expect(hoursOf(fc, now, 2)).toMatchObject([
      { t: t0, hi: 10, lo: null },
      { t: t0 + H, hi: 11, lo: null },
    ]);
    expect(hoursOf(undefined, now, 2)).toEqual([]);
  });
  it("summarises daily and twice-daily forecasts per day", () => {
    const d0 = new Date(2026, 5, 21, 12).getTime();
    const daily = [0, 1, 2].map((i) =>
      entry(d0 + i * 24 * H, {
        temperature: 20 + i,
        templow: 10 + i,
        precipitation_probability: 30,
      }),
    );
    expect(daysOf(daily, "daily", 2)).toMatchObject([
      { hi: 20, lo: 10, probability: 30 },
      { hi: 21, lo: 11 },
    ]);
    const twice = [
      entry(d0, {
        temperature: 20,
        precipitation: 1,
        precipitation_probability: 40,
        is_daytime: true,
        condition: "sunny",
      }),
      entry(d0 + 8 * H, {
        temperature: 9,
        precipitation: 2,
        precipitation_probability: 70,
        is_daytime: false,
        condition: "clear-night",
      }),
      entry(d0 + 24 * H, { temperature: 22, is_daytime: true }),
    ];
    // a day at the midnight of its date, not at its stamp
    const midnight = (d: number) => new Date(2026, 5, d).getTime();
    expect(daysOf(twice, "twice_daily", 5)).toEqual([
      {
        t: midnight(21),
        condition: "sunny",
        hi: 20,
        lo: 9,
        precipitation: 3,
        probability: 70,
        wind: null,
      },
      {
        t: midnight(22),
        condition: null,
        hi: 22,
        lo: 22,
        precipitation: null,
        probability: null,
        wind: null,
      },
    ]);
    expect(dailyRange(daysOf(daily, "daily", 3))).toEqual({ min: 10, max: 22 });
    expect(dailyRange([])).toBeNull();
  });
});

describe("weather forecast night icons", async () => {
  const { nightAt, rowNight } = await import("../../src/shared/weather/conditions.ts");
  const LAT = 51.2277,
    LON = 6.7735; // Düsseldorf
  const at = (iso: string) => new Date(iso).getTime();
  const hass = { config: { latitude: LAT, longitude: LON } } as unknown as HomeAssistant;

  it("knows night from the sun's elevation at a place", () => {
    expect(nightAt(at("2026-06-21T12:00:00+02:00"), LAT, LON)).toBe(false);
    expect(nightAt(at("2026-06-21T23:30:00+02:00"), LAT, LON)).toBe(true);
    expect(nightAt(at("2026-12-21T17:30:00+01:00"), LAT, LON)).toBe(true);
  });

  it("gives a forecast day the day icon and an hour the night icon only while the sun is down", () => {
    const evening = at("2026-06-21T23:00:00+02:00"),
      morning = at("2026-06-22T09:00:00+02:00");
    // a day never takes the night variant, whatever the time
    expect(rowNight(hass, true, { t: evening })).toBe(false);
    // an hour follows the sun at that hour
    expect(rowNight(hass, false, { t: evening, daytime: null })).toBe(true);
    expect(rowNight(hass, false, { t: morning, daytime: null })).toBe(false);
    // the forecast's own is_daytime wins
    expect(rowNight(hass, false, { t: morning, daytime: false })).toBe(true);
    expect(rowNight(hass, false, { t: evening, daytime: true })).toBe(false);
    // no location: day
    expect(rowNight({ config: {} } as unknown as HomeAssistant, false, { t: evening })).toBe(false);
  });
});

describe("the date of a forecast day", async () => {
  const { entryDate, isToday } = await import("../../src/shared/weather/forecast.ts");
  it("reads a stamp at UTC midnight as that UTC date, any other as its local date", () => {
    // the unit tests run in Berlin: UTC midnight is 02:00 there, the same date either way;
    // the e2e tests check New York, where it is the evening before
    expect(entryDate(Date.UTC(2026, 5, 22)).toDateString()).toBe(
      new Date(2026, 5, 22).toDateString(),
    );
    // local midnight (22:00 UTC the day before) and local noon: their local date
    expect(entryDate(new Date(2026, 5, 22).getTime()).getDate()).toBe(22);
    expect(entryDate(new Date(2026, 5, 22, 12).getTime()).getDate()).toBe(22);
    const now = new Date(2026, 5, 22, 10).getTime();
    expect(isToday(entryDate(Date.UTC(2026, 5, 22)).getTime(), now)).toBe(true);
    expect(isToday(entryDate(Date.UTC(2026, 5, 23)).getTime(), now)).toBe(false);
  });
  it("finds today's day while the forecast still starts with yesterday, and none older", async () => {
    const { todayOf } = await import("../../src/shared/weather/forecast.ts");
    const at = (d: number, h: number, temperature: number, templow?: number, day = true) =>
      ({
        datetime: new Date(2026, 5, d, h).toISOString(),
        temperature,
        templow,
        is_daytime: day,
      }) as ForecastEntry;
    const now = new Date(2026, 5, 23, 0, 10).getTime();
    const daily = [at(22, 12, 20, 11), at(23, 12, 14, 9), at(24, 12, 16, 10)];
    expect(todayOf(daily, "daily", now)).toMatchObject({ hi: 14, lo: 9 });
    // a day and a night per date
    const night = (d: number, t: number) => at(d, 18, t, undefined, false);
    const twice = [at(22, 6, 20), night(22, 11), at(23, 6, 14), night(23, 9)];
    expect(todayOf(twice, "twice_daily", now)).toMatchObject({ hi: 14, lo: 9 });
    // two days behind: nothing to show rather than a wrong day
    expect(todayOf(daily.slice(0, 1), "daily", now)).toBeNull();
    expect(todayOf(null, "daily", now)).toBeNull();
  });
});

describe("the daily trend", async () => {
  const { buildTrend, drawTrendSection } = await import("../../src/weather/render/trend.ts");
  type Ctx = Parameters<typeof drawTrendSection>[0];
  type Chart = HTMLElement & {
    _spec?: { series: { pts: { t: number }[] }[] };
    _head?: (t: number) => string | null;
  };
  it("puts each day on its date's midnight, the forecast section's date, across a DST change", () => {
    const cfg = normalizeWeatherCardConfig({
      entity: W,
      sections: [{ type: "trend", mode: "daily", days: 4, show: ["temperature"] }],
    });
    const sec = cfg.sections[0] as Parameters<typeof drawTrendSection>[3];
    // Berlin leaves summer time in the night to Sunday 25 October: that day has 25 hours
    const days = [24, 25, 26, 27].map((d, i) => ({
      t: new Date(2026, 9, d).getTime(),
      condition: i === 2 ? "rainy" : "sunny",
      hi: 10 + i,
      lo: 5,
      precipitation: null,
      probability: null,
      wind: null,
    }));
    const h = hass({ [W]: st({ temperature: 12 }) });
    const ctx = { hass: h, tplResult: new Map(), now: days[0].t } as unknown as Ctx;
    const el = buildTrend(ctx, sec);
    drawTrendSection(ctx, el, cfg, sec, null, days);
    const chart = el.querySelector<Chart>(".trend")!;
    const pts = chart._spec!.series[0].pts;
    expect(pts.map((p) => new Date(p.t).getDate())).toEqual([24, 25, 26, 27]);
    expect(pts.map((p) => new Date(p.t).getHours())).toEqual([0, 0, 0, 0]);
    // the Monday after the change is Monday's: rain
    expect(chart._head!(pts[2].t)).toMatch(/Rain/);
  });
});

describe("the twice-daily trend", async () => {
  const { buildTrend, drawTrendSection } = await import("../../src/weather/render/trend.ts");
  type Ctx = Parameters<typeof drawTrendSection>[0];
  type Chart = HTMLElement & {
    _spec?: { series: { pts: { t: number; v: number }[] }[] };
    _head?: (t: number) => string | null;
  };
  // NWS: a day period from 06:00 with the high, a night period from 18:00 with the low
  const period = (d: number, day: boolean, temperature: number): ForecastEntry => ({
    datetime: new Date(2026, 11, d, day ? 6 : 18).toISOString(),
    condition: day ? "sunny" : "rainy",
    temperature,
    precipitation_probability: day ? 10 : 70,
    is_daytime: day,
  });
  const fc = [
    period(14, false, 31),
    period(15, true, 48),
    period(15, false, 29),
    period(16, true, 45),
    period(16, false, 27),
    period(17, true, 52),
    period(17, false, 40),
  ];
  const cfgOf = (days: number) =>
    normalizeWeatherCardConfig({
      entity: W,
      sections: [
        { type: "trend", mode: "twice_daily", days, show: ["temperature", "probability"] },
      ],
    });

  it("parses on a trend only, and asks for the twice-daily forecast", () => {
    const c = cfgOf(2);
    expect(c.sections[0]).toMatchObject({ kind: "trend", mode: "twice_daily", count: 2 });
    expect(wantedForecasts(c)).toEqual({ hourly: false, daily: false, twiceDaily: true });
    expect(() =>
      normalizeWeatherCardConfig({
        entity: W,
        sections: [{ type: "forecast", mode: "twice_daily" }],
      }),
    ).toThrow("mode must be one of hourly | daily");
  });

  it("plots the periods in order as one temperature line, from the one under way", () => {
    const c = cfgOf(2);
    const sec = c.sections[0] as Parameters<typeof drawTrendSection>[3];
    const h = hass({ [W]: st({ temperature: 40, supported_features: 6 }) });
    // Tuesday 10:00: Monday night is over, Tuesday's day period is under way
    const now = new Date(2026, 11, 15, 10).getTime();
    const ctx = { hass: h, tplResult: new Map(), now } as unknown as Ctx;
    const el = buildTrend(ctx, sec);
    drawTrendSection(ctx, el, c, sec, undefined, undefined, fc);
    const chart = el.querySelector<Chart>(".trend")!;
    const [temp, prob] = chart._spec!.series;
    // two days: four periods, high, low, high, low
    expect(chart._spec!.series).toHaveLength(2);
    expect(temp.pts.map((p) => p.v)).toEqual([48, 29, 45, 27]);
    expect(prob.pts.map((p) => p.v)).toEqual([10, 70, 10, 70]);
    expect(temp.pts.map((p) => new Date(p.t).getHours())).toEqual([6, 18, 6, 18]);
    expect(chart._head!(temp.pts[1].t)).toMatch(/Rain/);
    // the pointer names the periods and their dates, not the hour they start
    const spec = chart._spec as unknown as { timeFmt: (t: number) => string };
    expect(temp.pts.map((p) => spec.timeFmt(p.t))).toEqual([
      "Tuesday, Dec 15",
      "Tuesday night, Dec 15",
      "Wednesday, Dec 16",
      "Wednesday night, Dec 16",
    ]);
  });

  it("starts with the first period when none has begun, and says when there is none", () => {
    const c = cfgOf(1);
    const sec = c.sections[0] as Parameters<typeof drawTrendSection>[3];
    const h = hass({ [W]: st({ temperature: 40 }) });
    const ctx = {
      hass: h,
      tplResult: new Map(),
      now: new Date(2026, 11, 14, 12).getTime(),
    } as unknown as Ctx;
    const el = buildTrend(ctx, sec);
    drawTrendSection(ctx, el, c, sec, undefined, undefined, fc);
    const temp = el.querySelector<Chart>(".trend")!._spec!.series[0];
    expect(temp.pts.map((p) => p.v)).toEqual([31, 48]);
    const none = buildTrend(ctx, sec);
    drawTrendSection(ctx, none, c, sec, undefined, undefined, null);
    expect(none.querySelector<HTMLElement>(".trend")!.style.display).toBe("none");
    expect(none.textContent).toMatch(/forecast/i);
  });

  it("reads a night's low from templow, where the integration sends a period's high and low", () => {
    // SMHI: every period has its high as temperature and its low as templow
    const smhi: ForecastEntry[] = [15, 16, 17].flatMap((d) => [
      {
        datetime: new Date(2026, 11, d, 12).toISOString(),
        temperature: 8,
        templow: 4,
        is_daytime: true,
      },
      {
        datetime: new Date(2026, 11, d + 1, 0).toISOString(),
        temperature: 5,
        templow: -2,
        is_daytime: false,
      },
    ]);
    const c = cfgOf(7);
    const sec = c.sections[0] as Parameters<typeof drawTrendSection>[3];
    const h = hass({ [W]: st({ temperature: 6 }) });
    const ctx = {
      hass: h,
      tplResult: new Map(),
      now: new Date(2026, 11, 15, 9).getTime(),
    } as unknown as Ctx;
    const el = buildTrend(ctx, sec);
    drawTrendSection(ctx, el, c, sec, undefined, undefined, smhi);
    const temp = el.querySelector<Chart>(".trend")!._spec!.series[0];
    // three days where seven were asked for: as far as the forecast goes
    expect(temp.pts.map((p) => p.v)).toEqual([8, -2, 8, -2, 8, -2]);
    // a night stamped at midnight is the evening before's
    const spec = el.querySelector<Chart>(".trend")!._spec as unknown as {
      timeFmt: (t: number) => string;
    };
    expect(spec.timeFmt(temp.pts[1].t)).toBe("Tuesday night, Dec 15");
  });

  describe("the period under way", () => {
    const tz = "UTC";
    const utc = (d: number, h: number, mi = 0) => Date.UTC(2026, 11, d, h, mi);
    const p = (at: number, day: boolean): ForecastEntry => ({
      datetime: new Date(at).toISOString(),
      temperature: day ? 8 : 2,
      is_daytime: day,
    });

    it("begins at its stamp, at any minute", () => {
      // Xiaomi: a day from sunrise, a night from sunset
      const xiaomi = [p(utc(15, 7, 52), true), p(utc(15, 16, 47), false), p(utc(16, 7, 53), true)];
      expect(periodsFrom(xiaomi, utc(15, 16, 46), 1, tz)[0].datetime).toBe(xiaomi[0].datetime);
      expect(periodsFrom(xiaomi, utc(15, 16, 47), 1, tz)[0].datetime).toBe(xiaomi[1].datetime);
    });

    it("runs from halfway to the stamp before where the stamps are the periods' middles", () => {
      // SMHI: days at noon, nights at midnight; at 09:00 the day is under way, not last night
      const smhi = [p(utc(15, 0), false), p(utc(15, 12), true), p(utc(16, 0), false)];
      expect(periodsFrom(smhi, utc(15, 5, 59), 1, tz)[0].datetime).toBe(smhi[0].datetime);
      expect(periodsFrom(smhi, utc(15, 9), 1, tz)[0].datetime).toBe(smhi[1].datetime);
      expect(periodsFrom(smhi, utc(15, 18), 1, tz)[0].datetime).toBe(smhi[2].datetime);
    });
  });

  it("is offered by the trend's editor, not the forecast's", () => {
    const trend = { type: "trend", mode: "twice_daily", days: 5 };
    expect(sectionToForm(trend).mode).toBe("twice_daily");
    expect(sectionFromForm(sectionToForm(trend), trend)).toEqual(trend);
    expect(sectionToForm({ type: "forecast", mode: "twice_daily" }).mode).toBe("daily");
    const modes = (kind: string) => {
      const f = sectionSchema(undefined, { kind, mode: "daily" }).flatMap((x) =>
        "schema" in x ? (x.schema as HaFormSchema[]) : [x],
      );
      const m = f.find((x) => x.name === "mode") as
        { selector: { select: { options: { value: string }[] } } } | undefined;
      return m?.selector.select.options.map((o) => o.value);
    };
    expect(modes("trend")).toEqual(["daily", "twice_daily", "hourly"]);
    expect(modes("forecast")).toEqual(["daily", "hourly"]);
  });

  it("subscribes to the twice-daily forecast beside the daily one", async () => {
    const { snapshot } = await import("../../docs/.vitepress/theme/ha-shim/hass.ts");
    const asked: string[] = [];
    const base = snapshot();
    const h = {
      ...base,
      states: {
        ...base.states,
        [W]: {
          ...base.states[W],
          attributes: { ...base.states[W].attributes, supported_features: 7 },
        },
      },
      connection: {
        subscribeMessage: async (
          cb: (m: unknown) => void,
          msg: { type: string; forecast_type?: string },
        ) => {
          if (msg.type === "weather/subscribe_forecast") asked.push(msg.forecast_type!);
          return () => {};
        },
      },
    } as unknown as HomeAssistant;
    const el = new WeatherCard();
    try {
      el.setConfig({
        entity: W,
        sections: [{ type: "hero" }, { type: "trend", mode: "twice_daily" }],
      });
      document.body.appendChild(el);
      el.hass = h;
      expect(asked.sort()).toEqual(["daily", "twice_daily"]);
    } finally {
      el.remove();
    }
  });
});

describe("what goes in 4.0", () => {
  const warned = (run: () => void) => {
    resetDeprecatedKeys();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      run();
      return warn.mock.calls.map((c) => String(c[0]));
    } finally {
      warn.mockRestore();
    }
  };
  it("reads a rule's text from status, and from label with a warning", () => {
    const c = normalizeWeatherCardConfig({
      entity: W,
      rules: [{ state: "rainy", status: "Wet" }],
      sections: [{ type: "forecast", temperature_rules: [{ below: 0, status: "Frost" }] }],
    });
    expect(c.entities[c.condIdx].rules[0].label).toBe("Wet");
    const sec = c.sections[0];
    expect(sec.kind === "forecast" && c.entities[sec.tempIdx].rules[0].label).toBe("Frost");
    const calls = warned(() => {
      const o = normalizeWeatherCardConfig({
        entity: W,
        rules: [{ state: "rainy", label: "Wet" }],
      });
      expect(o.entities[o.condIdx].rules[0].label).toBe("Wet");
    });
    expect(calls.join()).toMatch(/a rule's label is deprecated and goes in 4.0: write status/);
    expect(() =>
      normalizeWeatherCardConfig({
        entity: W,
        rules: [{ state: "rainy", label: "a", status: "b" }],
      }),
    ).toThrow("rules[0]: label is status: write status only");
  });
  it("says that a rule's colour wins over color from 4.0, where both are written", () => {
    expect(
      warned(() => normalizeWeatherCardConfig({ entity: W, color: "amber", rules: [] })),
    ).toEqual([]);
    expect(
      warned(() =>
        normalizeWeatherCardConfig({
          entity: W,
          color: "amber",
          rules: [{ state: "rainy", color: "blue" }],
        }),
      ).join(),
    ).toMatch(/from 4.0 a matching rule's colour wins over color/);
  });
  it("says that entity sections and their card-level keys go", () => {
    const calls = warned(() =>
      normalizeWeatherCardConfig({
        entity: W,
        columns: 2,
        sections: [{ type: "hero" }, { type: "row", entities: ["humidity"] }],
      }),
    ).join();
    expect(calls).toMatch(/an entity section is deprecated and goes in 4.0: use a tile group/);
    expect(calls).toMatch(/columns is deprecated and goes in 4.0/);
  });
});

describe("hover", () => {
  it("is the card's default for the condition and every section's entities; a section overrides it", () => {
    const c = normalizeWeatherCardConfig({
      entity: "weather.home",
      hover: true,
      sections: [
        { type: "hero" },
        { type: "row", hover: false, entities: ["humidity", { entity: "sensor.uv", hover: true }] },
      ],
    });
    expect(c.entities[c.condIdx].hover).toBe(true);
    const row = c.sections.find((s) => s.kind === "entities");
    expect(row?.kind === "entities" && row.group.idxs.map((i) => c.entities[i].hover)).toEqual([
      false,
      true,
    ]);
    // on by default, as on the tile and the poster
    expect(normalizeWeatherCardConfig({ entity: "weather.home" }).entities[0].hover).toBe(true);
    expect(
      normalizeWeatherCardConfig({ entity: "weather.home", hover: false }).entities[0].hover,
    ).toBe(false);
  });
});

describe("weather-card-pro editor", () => {
  const T = "custom:weather-card-pro";
  const E = "weather.home";

  it("is the card's config element, with a form for each section", () => {
    expect(WeatherCard.getConfigElement().tagName).toBe("WEATHER-CARD-PRO-EDITOR");
    // its sections a list, each in a view of its own
    const flat = (xs: HaFormSchema[]): HaFormSchema[] =>
      xs.flatMap((x) => [x, ...flat(x.schema ?? [])]);
    expect(
      flat(weatherSchema(undefined)).find((x) => x.name === "sections")?.selector,
    ).toMatchObject({
      pro_cards_list: { key: "sections", of: "section" },
    });
  });

  it("writes every docs example back as it was, the card and each section", () => {
    let n = 0;
    for (const { file, cfg } of docExamples())
      for (const c of withNested(cfg)) {
        const card = c as Record<string, unknown>;
        if (card?.type !== T) continue;
        expect(weatherFromForm(weatherToForm(card), card), file).toEqual(card);
        for (const s of (card.sections as Record<string, unknown>[]) ?? [])
          expect(sectionFromForm(sectionToForm(s), s), file).toEqual(s);
        n++;
      }
    expect(n).toBeGreaterThan(5);
  });

  it("writes nothing for a value at its default, and the value otherwise", () => {
    const card = { type: T, entity: E };
    const form = weatherToForm(card);
    expect(form).toMatchObject({ icon_style: "circle", icon_size: 36, icons: "hass" });
    expect(weatherFromForm({ ...form, icons: "mdi", icon_size: 48 }, card)).toEqual({
      ...card,
      icons: "mdi",
      icon_size: 48,
    });
    const set = { ...card, icon_style: "plain", icons: "mdi" };
    expect(
      weatherFromForm({ ...weatherToForm(set), icon_style: "circle", icons: "hass" }, set),
    ).toEqual(card);
    // a map of the card's own icons stays as written
    const own = { ...card, icons: { rainy: "mdi:umbrella" } };
    expect(weatherToForm(own).icons).toBe("custom");
    expect(weatherFromForm({ ...weatherToForm(own), title: "Outside" }, own)).toEqual({
      ...own,
      title: "Outside",
    });
  });

  it("edits a forecast's window, direction and rain figures", () => {
    const s = { type: "forecast", mode: "hourly", hours: 24 };
    const form = sectionToForm(s);
    expect(sectionFromForm({ ...form, mode: "daily" }, s)).toEqual({ type: "forecast", hours: 24 });
    expect(sectionFromForm({ ...form, forecast_layout: "horizontal" }, s)).toEqual({
      ...s,
      layout: "horizontal",
    });
    // the chance of rain alone is the default; both, or none, are written
    expect(sectionFromForm({ ...form, rain_amount: true }, s)).toEqual({
      ...s,
      show: ["probability", "precipitation"],
    });
    expect(sectionFromForm({ ...form, rain_probability: false }, s)).toEqual({ ...s, show: [] });
  });

  it("writes a trend's lines in their shortest spelling, in their order", () => {
    const s = { type: "trend" };
    const form = sectionToForm(s);
    expect(form.lines).toEqual([{ quantity: "temperature" }, { quantity: "precipitation" }]);
    const lines = [{ quantity: "wind" }, { quantity: "temperature", name: "Air" }];
    expect(sectionFromForm({ ...form, lines }, s)).toEqual({
      type: "trend",
      show: ["wind", { quantity: "temperature", name: "Air" }],
    });
    // back to the default lines: the key goes
    const set = { type: "trend", show: ["wind"] };
    const back = {
      ...sectionToForm(set),
      lines: [{ quantity: "temperature" }, { quantity: "precipitation" }],
    };
    expect(sectionFromForm(back, set)).toEqual(s);
  });

  it("keeps an entity group's layout as written, `type` or `layout`", () => {
    const typed = { type: "row", entities: ["humidity"] };
    expect(sectionFromForm({ ...sectionToForm(typed), group_layout: "grid" }, typed)).toEqual({
      type: "grid",
      entities: ["humidity"],
    });
    const laid = { layout: "row", entities: ["humidity"] };
    expect(sectionFromForm({ ...sectionToForm(laid), group_layout: "table" }, laid)).toEqual({
      layout: "table",
      entities: ["humidity"],
    });
  });

  it("starts a section of another type from scratch, keeping its title and line", () => {
    const s = { type: "forecast", title: "Next days", divider: true, days: 5 };
    expect(sectionFromForm({ ...sectionToForm(s), kind: "trend" }, s)).toEqual({
      type: "trend",
      title: "Next days",
      divider: true,
    });
    expect(sectionFromForm({ ...sectionToForm(s), kind: "entities" }, s)).toEqual({
      type: "list",
      title: "Next days",
      divider: true,
      entities: ["humidity", "pressure"],
    });
  });

  it("labels every field it draws, in its own words", () => {
    const names = (s: HaFormSchema[]): string[] =>
      s.flatMap((x) => (x.schema ? names(x.schema as HaFormSchema[]) : [x.name]));
    const all = [
      ...names(weatherSchema(undefined)),
      ...["hero", "forecast", "trend", "entities"].flatMap((kind) =>
        names(sectionSchema(undefined, { kind, mode: "daily", group_layout: "grid" })),
      ),
    ];
    for (const name of new Set(all)) {
      expect(WEATHER_LABELS[name], name).toBeDefined();
      expect(hasString(WEATHER_LABELS[name]), name).toBe(true);
    }
  });
});

describe("the weather editor's lists", () => {
  it("edit an entity group's entities: an attribute, an entity, an item, each as written", () => {
    const written = [
      "humidity",
      "sensor.outdoor_temperature",
      { attribute: "pressure", name: "P" },
    ];
    const items = groupEntitiesToForm(written);
    expect(items).toEqual([
      { attribute: "humidity" },
      { entity: "sensor.outdoor_temperature" },
      { attribute: "pressure", name: "P" },
    ]);
    expect(groupEntitiesFromForm(items)).toEqual(written);
    // a group's last entity deleted leaves them as written (a group has one at least)
    const s = { type: "list", entities: ["humidity"] };
    expect(sectionFromForm({ ...sectionToForm(s), entities: [] }, s).entities).toEqual([
      "humidity",
    ]);
  });
  it("edit the rules as lists, their text as status (a written label shown as it)", () => {
    const c = { entity: "weather.home", rules: [{ state: "rainy", color: "blue" }] };
    const form = weatherToForm(c);
    expect(form.rules).toEqual([{ state: "rainy", color: "blue" }]);
    const changed = [{ state: "rainy", color: "blue", status: "Rain" }];
    expect(weatherFromForm({ ...form, rules: changed }, c).rules).toEqual(changed);
    // the deprecated label: shown as the status, kept as written until the rules change
    const old = { entity: "weather.home", rules: [{ state: "rainy", label: "Rain" }] };
    const oldForm = weatherToForm(old);
    expect(oldForm.rules).toEqual([{ state: "rainy", status: "Rain" }]);
    expect(weatherFromForm({ ...oldForm, name: "Home" }, old).rules).toEqual(old.rules);
    expect(
      weatherFromForm({ ...oldForm, rules: [{ state: "rainy", status: "Wet" }] }, old).rules,
    ).toEqual([{ state: "rainy", status: "Wet" }]);
    // all deleted: none written
    expect(weatherFromForm({ ...form, rules: [] }, c)).not.toHaveProperty("rules");
  });
});

describe("a card added from the picker", () => {
  it("starts with sections that are not deprecated", () => {
    resetDeprecatedKeys();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const stub = WeatherCard.getStubConfig(hass({ [W]: st({ temperature: 12 }) }));
      expect(stub.entity).toBe(W);
      const c = normalizeWeatherCardConfig(stub);
      expect(c.sections.map((s) => s.kind)).toEqual(["hero", "forecast"]);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("the hero's high and low", async () => {
  const { snapshot } = await import("../../docs/.vitepress/theme/ha-shim/hass.ts");
  it("finds today's after midnight while the daily forecast still starts with yesterday", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // ten past midnight: the integration has not pushed today's forecast yet
    vi.setSystemTime(new Date(2026, 5, 23, 0, 10));
    const el = new WeatherCard();
    try {
      const day = (d: number, hi: number, lo: number): ForecastEntry => ({
        datetime: new Date(2026, 5, d, 12).toISOString(),
        condition: "sunny",
        temperature: hi,
        templow: lo,
      });
      const fc = [day(22, 20, 11), day(23, 14, 9), day(24, 16, 10)];
      const h = {
        ...snapshot(),
        connection: {
          subscribeMessage: async (
            cb: (m: unknown) => void,
            msg: { type: string; forecast_type?: string },
          ) => {
            if (msg.type === "weather/subscribe_forecast")
              cb({ type: msg.forecast_type, forecast: msg.forecast_type === "daily" ? fc : null });
            return () => {};
          },
        },
      } as unknown as HomeAssistant;
      el.setConfig({ entity: W, sections: [{ type: "hero" }] });
      document.body.appendChild(el);
      el.hass = h;
      el.hass = h;
      const hero = el.shadowRoot!.querySelector(".row.whero");
      expect(hero?.querySelector(".big")?.textContent).toBe("17.4°C");
      expect(hero?.querySelector(".secondary")?.textContent).toBe("14° / 9°");
    } finally {
      el.remove();
      vi.useRealTimers();
    }
  });
});
