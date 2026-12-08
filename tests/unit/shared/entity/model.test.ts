import { describe, it, expect, vi } from "vitest";
import {
  normalizeEntity,
  type NormalizeCtx,
  type RawEntity,
} from "../../../../src/shared/entity/config.ts";
import {
  fmtValue,
  modelOf,
  nameOf,
  tplOf,
  unitOf,
  type FormatCtx,
} from "../../../../src/shared/entity/model.ts";
import type { HassEntity, HomeAssistant } from "../../../../src/shared/ha.ts";

const actx: NormalizeCtx = {
  type: "t",
  tap: { action: "more-info" },
  hold: { action: "more-info" },
  dbl: { action: "none" },
  hover: false,
};
const ent = (o: RawEntity) => normalizeEntity({ entity: "sensor.x", ...o }, actx, "e");
const st = (state: string | number, attributes: Record<string, unknown> = {}): HassEntity =>
  ({
    entity_id: "sensor.x",
    state: String(state),
    attributes,
  }) as unknown as HassEntity;
const ctx = (
  states: Record<string, HassEntity> = {},
  extra: Partial<HomeAssistant> = {},
): FormatCtx => ({
  hass: { states, locale: { language: "en-GB" }, ...extra } as unknown as HomeAssistant,
  tplResult: new Map<string, unknown>([["{{ t }}", "rendered"]]),
});

describe("an attribute as Home Assistant writes it", () => {
  const cover = st("open", { current_position: 60, hvac_action: "heating" });
  const words = (_: HassEntity, a: string) => (a === "current_position" ? "60 %" : "Heating");
  const hass = { formatEntityAttributeValue: words } as Partial<HomeAssistant>;
  const item = (o: RawEntity) => {
    const e = ent(o);
    e.haAttribute = true;
    return e;
  };
  const pos = { raw: "60", num: 60, avail: true };
  it("takes its words and its unit, the number apart for the big value", () => {
    expect(fmtValue(ctx({}, hass), item({ attribute: "current_position" }), pos, cover)).toEqual({
      text: "60 %",
      num: "60",
      unit: "%",
    });
    const action = { raw: "heating", num: null, avail: true };
    expect(fmtValue(ctx({}, hass), item({ attribute: "hvac_action" }), action, cover).text).toBe(
      "Heating",
    );
  });
  it("keeps our number where Home Assistant scales it, as the rules compare ours", () => {
    const lamp = st("on", { brightness: 128 });
    const pct = { formatEntityAttributeValue: () => "50%" } as Partial<HomeAssistant>;
    expect(
      fmtValue(
        ctx({}, pct),
        item({ attribute: "brightness" }),
        { raw: "128", num: 128, avail: true },
        lamp,
      ).text,
    ).toBe("128");
  });
  it("keeps our unit where Home Assistant writes the number without one", () => {
    const w = st("sunny", { wind_speed: 9.4, wind_speed_unit: "km/h" });
    const bare = { formatEntityAttributeValue: () => "9.4" } as Partial<HomeAssistant>;
    expect(
      fmtValue(
        ctx({}, bare),
        item({ attribute: "wind_speed" }),
        { raw: "9.4", num: 9.4, avail: true },
        w,
      ).text,
    ).toBe("9.4 km/h");
  });
  it("leaves it to ours with a unit or decimals of its own, and on the entity cards", () => {
    expect(
      fmtValue(ctx({}, hass), item({ attribute: "current_position", unit: "pc" }), pos, cover).text,
    ).toBe("60 pc");
    expect(
      fmtValue(ctx({}, hass), item({ attribute: "current_position", decimals: 1 }), pos, cover)
        .text,
    ).toBe("60.0");
    expect(fmtValue(ctx({}, hass), ent({ attribute: "current_position" }), pos, cover).text).toBe(
      "60",
    );
  });
});

describe("formatting", () => {
  it("splits number and unit, honouring decimals, unit, prefix and suffix", () => {
    const s = st("21.456", { unit_of_measurement: "°C" });
    expect(fmtValue(ctx(), ent({}), { raw: "21.456", num: 21.456, avail: true }, s)).toEqual({
      text: "21.46 °C",
      num: "21.46",
      unit: "°C",
    });
    expect(
      fmtValue(
        ctx(),
        ent({ decimals: 0, unit: "K", prefix: "~", suffix: "!" }),
        { raw: "21.456", num: 21.456, avail: true },
        s,
      ),
    ).toEqual({
      text: "~21 K!",
      num: "~21!",
      unit: "K",
    });
    expect(fmtValue(ctx(), ent({}), { raw: null, num: null, avail: false }, s)).toEqual({
      text: "–",
      num: "–",
      unit: "",
    });
    expect(
      fmtValue(ctx(), ent({ value: "Run" }), { raw: "Run", num: null, avail: true }, undefined)
        .text,
    ).toBe("Run");
  });
  it("uses Home Assistant's formatter when the state is shown as is", () => {
    const s = st("21.4", { unit_of_measurement: "°C" });
    const c = ctx({}, { formatEntityState: () => "21,4 °C" });
    expect(fmtValue(c, ent({}), { raw: "21.4", num: 21.4, avail: true }, s)).toEqual({
      text: "21,4 °C",
      num: "21,4",
      unit: "°C",
    });
    // explicit decimals bypass the formatter
    expect(fmtValue(c, ent({ decimals: 0 }), { raw: "21.4", num: 21.4, avail: true }, s).text).toBe(
      "21 °C",
    );
    const light = st("on");
    expect(
      fmtValue(
        ctx({}, { formatEntityState: () => "On" }),
        ent({}),
        { raw: "on", num: null, avail: true },
        light,
      ).text,
    ).toBe("On");
  });
  it("resolves names and templates", () => {
    expect(nameOf(ctx(), ent({}), st("1", { friendly_name: "Sensor X" }))).toBe("Sensor X");
    expect(nameOf(ctx(), ent({ name: "Fixed" }), st("1", { friendly_name: "Sensor X" }))).toBe(
      "Fixed",
    );
    expect(nameOf(ctx(), ent({ name: "{{ t }}" }), undefined)).toBe("rendered");
    expect(nameOf(ctx(), ent({}), undefined)).toBe("sensor.x");
    expect(tplOf(ctx(), "{{ unknown }}")).toBeNull();
    expect(tplOf(ctx(), "plain")).toBe("plain");
  });
});

describe("model", () => {
  it("builds the render model and flags missing entities", () => {
    const m = modelOf(
      ctx({ "sensor.x": st("42", { unit_of_measurement: "%" }) }),
      ent({ rules: [{ above: 40, color: "red", label: "High" }] }),
    );
    expect(m.model).toEqual({ raw: "42", num: 42, avail: true });
    expect(m.look).toMatchObject({ color: "red", label: "High" });
    expect(m.fmt.text).toBe("42 %");
    expect(m.progress).toBe(0.42);
    const missing = modelOf(ctx({}), ent({}));
    expect(missing.model).toMatchObject({ avail: false, missing: true });
    expect(missing.look).toMatchObject({ color: "grey", label: "sensor.x not found" });
    expect(missing.fmt.text).toBe("–");
    const german = modelOf(ctx({}, { locale: { language: "de" } }), ent({}));
    expect(german.look.label).toBe("sensor.x nicht gefunden");
  });
});

describe("a name of parts", () => {
  const lamp = st("on", { friendly_name: "Office Desk lamp" });
  const formatEntityName = vi.fn((_: HassEntity, parts: unknown) =>
    JSON.stringify(parts) === '[{"type":"entity"}]' ? "Desk lamp" : "",
  );
  const named = ctx({ "sensor.x": lamp }, { formatEntityName } as Partial<HomeAssistant>);
  it("is composed by Home Assistant", () => {
    expect(nameOf(named, ent({ name: [{ type: "entity" }] }), lamp)).toBe("Desk lamp");
    expect(formatEntityName).toHaveBeenCalledWith(lamp, [{ type: "entity" }]);
  });
  it("falls back to the friendly name where it names nothing", () => {
    expect(nameOf(named, ent({ name: [{ type: "area" }] }), lamp)).toBe("Office Desk lamp");
    expect(nameOf(ctx(), ent({ name: { type: "entity" } }), lamp)).toBe("Office Desk lamp");
  });
  it("leaves a text as it is", () => {
    expect(nameOf(named, ent({ name: "Lamp" }), lamp)).toBe("Lamp");
  });
});

describe("a timer's time left", () => {
  const fin = new Date(Date.now() + 754e3).toISOString();
  const timer = (state: string, attributes: Record<string, unknown>) =>
    ({ entity_id: "timer.t", state, attributes }) as unknown as HassEntity;
  const item = (o: RawEntity = {}) => ent({ entity: "timer.t", ...o });
  const active = { "timer.t": timer("active", { duration: "0:45:00", finishes_at: fin }) };
  it("is its countdown on a 3.0 card, and no progress (only its bar runs down)", () => {
    const m = modelOf({ ...ctx(active), countdowns: true }, item());
    expect(m.countdown).toMatchObject({ ends: Date.parse(fin), total: 2700 });
    expect(m.progress).toBeNull();
    // the rules still read its state
    expect(m.model.raw).toBe("active");
  });
  it("is none on the deprecated cards or for an attribute; idle, its whole duration", () => {
    expect(modelOf(ctx(active), item()).countdown).toBeUndefined();
    expect(
      modelOf({ ...ctx(active), countdowns: true }, item({ attribute: "duration" })).countdown,
    ).toBeUndefined();
    const idle = { "timer.t": timer("idle", { duration: "0:45:00", remaining: "0:45:00" }) };
    expect(modelOf({ ...ctx(idle), countdowns: true }, item()).countdown).toEqual({
      ends: null,
      left: 2700,
      total: 2700,
      idle: true,
    });
  });
});

describe("a card's own rules", () => {
  const wind = (v: number, unit: string) => {
    const e = ent({});
    e.rules = [
      { below: 12, label: "light" },
      { above: 12, label: "fresh" },
    ].map((r) => ({
      state: null,
      below: r.below ?? null,
      above: r.above ?? null,
      color: null,
      icon: null,
      label: r.label,
      tintCard: false,
      style: null,
      pulse: false,
    }));
    e.ruleUnit = "km/h";
    return modelOf(ctx({ "sensor.x": st(v, { unit_of_measurement: unit }) }), e);
  };

  it("converts the value to the rules' unit before they match, and shows it in its own", () => {
    // 5 m/s is 18 km/h
    const ms = wind(5, "m/s");
    expect(ms.look.label).toBe("fresh");
    expect(ms.model.num).toBe(5);
    expect(ms.fmt.text).toBe("5 m/s");
    expect(wind(5, "km/h").look.label).toBe("light");
    // a user's own rules (no ruleUnit) read the sensor's unit
    const own = ent({
      rules: [
        { below: 12, label: "light" },
        { above: 12, label: "fresh" },
      ],
    });
    const m = modelOf(ctx({ "sensor.x": st(5, { unit_of_measurement: "m/s" }) }), own);
    expect(m.look.label).toBe("light");
  });

  it("converts rain rates to mm/h", () => {
    const e = ent({
      rules: [
        { below: 2.5, label: "light" },
        { above: 2.5, label: "moderate" },
      ],
    });
    e.ruleUnit = "mm/h";
    const s = (v: number, u: string) => ctx({ "sensor.x": st(v, { unit_of_measurement: u }) });
    expect(modelOf(s(0.2, "in/h"), e).look.label).toBe("moderate");
    expect(modelOf(s(0.2, "mm/h"), e).look.label).toBe("light");
  });
});

describe("names and units of items built by a card", () => {
  const ctx: FormatCtx = {
    hass: { states: {}, locale: { language: "de" } } as unknown as FormatCtx["hass"],
    tplResult: new Map(),
  };
  const nctx: NormalizeCtx = {
    type: "x",
    tap: { action: "none" },
    hold: { action: "none" },
    dbl: { action: "none" },
    hover: false,
  };
  const st = {
    entity_id: "weather.home",
    state: "sunny",
    attributes: {
      friendly_name: "Home",
      temperature_unit: "°F",
      wind_speed_unit: "mph",
      unit_of_measurement: "x",
    },
  } as unknown as HassEntity;
  it("translates nameKey unless a name is set and falls back to the friendly name", () => {
    const item = normalizeEntity({ entity: "weather.home", attribute: "humidity" }, nctx, "a");
    expect(nameOf(ctx, item, st)).toBe("Home");
    item.nameKey = "weather.attr.humidity";
    expect(nameOf(ctx, item, st)).toBe("Luftfeuchtigkeit");
    item.name = "Feuchte";
    expect(nameOf(ctx, item, st)).toBe("Feuchte");
  });
  it("reads the unit from the config, the state, <attribute>_unit or unitAttr", () => {
    const state = normalizeEntity({ entity: "weather.home" }, nctx, "a");
    expect(unitOf(state, st)).toBe("x");
    const wind = normalizeEntity({ entity: "weather.home", attribute: "wind_speed" }, nctx, "a");
    expect(unitOf(wind, st)).toBe("mph");
    const feels = normalizeEntity(
      { entity: "weather.home", attribute: "apparent_temperature" },
      nctx,
      "a",
    );
    expect(unitOf(feels, st)).toBe("");
    feels.unitAttr = "temperature_unit";
    expect(unitOf(feels, st)).toBe("°F");
    const fixed = normalizeEntity(
      { entity: "weather.home", attribute: "humidity", unit: "%" },
      nctx,
      "a",
    );
    expect(unitOf(fixed, st)).toBe("%");
    expect(unitOf(fixed, undefined)).toBe("%");
    expect(unitOf(wind, undefined)).toBe("");
  });
  it("takes the unit of the other entity a value reads", () => {
    const states = {
      "sensor.power": { attributes: { unit_of_measurement: "W" } },
      "climate.a": { attributes: { temperature_unit: "°C", wind_speed_unit: "km/h" } },
    } as unknown as HomeAssistant["states"];
    const of = (value: unknown, unit?: string) =>
      unitOf(normalizeEntity({ value, unit } as RawEntity, nctx, "a"), undefined, states);
    expect(of({ entity: "sensor.power" })).toBe("W");
    expect(of({ entity: "climate.a", attribute: "current_temperature" })).toBe("°C");
    expect(of({ entity: "climate.a", attribute: "wind_speed" })).toBe("km/h");
    expect(of({ entity: "climate.a", attribute: "hvac_action" })).toBe("");
    expect(of({ entity: "sensor.gone" })).toBe("");
    // the card's own unit wins; a count has none
    expect(of({ entity: "sensor.power" }, "kW")).toBe("kW");
    expect(of({ count: ["light.a"] })).toBe("");
  });
});
