import { describe, it, expect } from "vitest";
import {
  normalizeEntity,
  type NormalizeCtx,
  type RawEntity,
  type Rule,
} from "../../../../src/shared/entity/config.ts";
import type { HassEntities, HassEntity, HomeAssistant } from "../../../../src/shared/ha.ts";
import type { ValueModel } from "../../../../src/shared/entity/look.ts";
import {
  asText,
  countOf,
  matchRule,
  membersOf,
  pictureOf,
  readValue,
  progressOf,
  scaleOf,
  resolveLook,
  ruleMatches,
  staleAge,
} from "../../../../src/shared/entity/look.ts";

const ctx: NormalizeCtx = {
  type: "t",
  tap: { action: "more-info" },
  hold: { action: "more-info" },
  dbl: { action: "none" },
  hover: false,
};
const st = (
  state: string | number,
  attributes: Record<string, unknown> = {},
  id = "sensor.x",
): HassEntity =>
  ({
    entity_id: id,
    state: String(state),
    attributes,
  }) as unknown as HassEntity;
const ent = (o: RawEntity) => normalizeEntity({ entity: "sensor.x", ...o }, ctx, "e");
const tpl = (s: string) => `T(${s})`;
const num = (v: number): ValueModel => ({ raw: String(v), num: v, avail: true });
const txt = (s: string): ValueModel => ({ raw: s, num: null, avail: true });
const rule = (o: Partial<Rule>): Rule => ({
  state: null,
  below: null,
  above: null,
  color: null,
  icon: null,
  label: null,
  tintCard: false,
  style: null,
  pulse: false,
  ...o,
});

describe("rule matching", () => {
  it("matches below exclusively, above inclusively and state on the raw text", () => {
    const range = rule({ state: null, below: 20, above: 10 });
    expect(matchRule(range, num(10))).toBe(true);
    expect(matchRule(range, num(19.99))).toBe(true);
    expect(matchRule(range, num(20))).toBe(false);
    expect(matchRule(range, num(9.99))).toBe(false);
    expect(matchRule(range, txt("on"))).toBe(false);
    expect(matchRule(rule({ state: "on", below: null, above: null }), txt("on"))).toBe(true);
    expect(matchRule(rule({ state: "on", below: null, above: null }), txt("off"))).toBe(false);
    expect(matchRule(rule({ state: "5", below: null, above: null }), num(5))).toBe(true);
    expect(
      matchRule(rule({ state: "unavailable", below: null, above: null }), {
        raw: "unavailable",
        num: null,
        avail: false,
      }),
    ).toBe(true);
    expect(
      matchRule(rule({ state: "x", below: null, above: null }), {
        raw: null,
        num: null,
        avail: false,
      }),
    ).toBe(false);
  });
  it("matches a state rule on the entity's own state when the value shows something else", () => {
    const playing = rule({ state: "playing" });
    // a media player shown by its title
    expect(matchRule(playing, txt("Planet Earth III"), "playing")).toBe(true);
    expect(matchRule(playing, txt("Planet Earth III"), "paused")).toBe(false);
    expect(matchRule(playing, txt("Planet Earth III"))).toBe(false);
    // the state never satisfies a range
    expect(matchRule(rule({ state: "on", below: 10 }), txt("on"), "on")).toBe(false);
    const e = ent({ attribute: "media_title", rules: [{ state: "playing", label: "Now" }] });
    const s = st("playing", { media_title: "Coasts" });
    expect(resolveLook(e, txt("Coasts"), s, tpl).label).toBe("Now");
  });
  it("translates a card's own rule label at render time; a written label stays as written", () => {
    const e = ent({});
    e.rules = [rule({ below: 20, labelKey: "kind.level.low" }), rule({ above: 20, label: "Full" })];
    const de = { locale: { language: "de" } } as unknown as HomeAssistant;
    expect(resolveLook(e, num(10), st(10), tpl).label).toBe("Low");
    expect(resolveLook(e, num(10), st(10), tpl, de).label).not.toBe("Low");
    expect(resolveLook(e, num(30), st(30), tpl, de).label).toBe("Full");
  });
  it("matches the rules on the value they are written for, shows the value as it is", () => {
    const e = ent({
      rules: [
        { below: 20, label: "low" },
        { above: 20, label: "high" },
      ],
    });
    const look = resolveLook(e, num(10), st(10), tpl, undefined, num(36));
    expect(look.label).toBe("high");
  });
  it("first match wins in author order", () => {
    const e = ent({
      rules: [
        { below: 16, label: "cold" },
        { below: 22, label: "ok" },
        { below: 28, label: "warm" },
        { above: 28, label: "hot" },
      ],
    });
    const label = (v: number) => resolveLook(e, num(v), st(v), tpl).label;
    expect([label(15), label(16), label(21.9), label(27), label(28), label(40)]).toEqual([
      "cold",
      "ok",
      "ok",
      "warm",
      "hot",
      "hot",
    ]);
    // written the other way round, the first rule shadows the rest
    const shadow = ent({
      rules: [
        { above: 0, label: "any" },
        { above: 28, label: "hot" },
      ],
    });
    expect(resolveLook(shadow, num(40), st(40), tpl).label).toBe("any");
  });
});

describe("a rule's own attribute", () => {
  const heat = st(
    21.6,
    { hvac_action: "heating", is_volume_muted: true, current_position: 40 },
    "climate.a",
  );
  const shown = num(21.6);
  it("reads that attribute of the entity now in place of the shown value", () => {
    expect(ruleMatches(rule({ attribute: "hvac_action", state: "heating" }), shown, heat)).toBe(
      true,
    );
    expect(ruleMatches(rule({ attribute: "hvac_action", state: "idle" }), shown, heat)).toBe(false);
    expect(ruleMatches(rule({ attribute: "current_position", below: 50 }), shown, heat)).toBe(true);
    // (a boolean reads as its text: `state: true` is normalised to "true")
    expect(ruleMatches(rule({ attribute: "is_volume_muted", state: "true" }), shown, heat)).toBe(
      true,
    );
    // an attribute the entity lacks matches nothing; a thermostat's hvac_mode is its state
    expect(ruleMatches(rule({ attribute: "humidity", state: "x" }), shown, heat)).toBe(false);
    expect(ruleMatches(rule({ attribute: "hvac_mode", state: "21.6" }), txt("x"), heat)).toBe(true);
  });
  it("never matches a past bucket, nor without the entity", () => {
    const r = rule({ attribute: "hvac_action", state: "heating" });
    expect(ruleMatches(r, shown, heat, false)).toBe(false);
    expect(ruleMatches(r, shown, undefined)).toBe(false);
  });
  it("lets a rule without one read the value as before", () => {
    expect(ruleMatches(rule({ above: 20 }), shown, heat)).toBe(true);
    expect(ruleMatches(rule({ above: 20 }), shown, heat, false)).toBe(true);
  });
  it("is the v3 cards' alone: the entity cards' rules read the value as ever", () => {
    const e = ent({
      entity: "climate.a",
      rules: [{ attribute: "hvac_action", state: "heating", icon: "mdi:fire" }],
    });
    expect(resolveLook(e, txt("21.6"), heat, tpl).rule).toBeNull();
    e.ruleWins = true;
    expect(resolveLook(e, txt("21.6"), heat, tpl).rule).not.toBeNull();
  });
  it("decides the look as any rule does", () => {
    const e = ent({
      entity: "climate.a",
      attribute: "current_temperature",
      rules: [{ attribute: "hvac_action", state: "heating", icon: "mdi:fire", color: "red" }],
    });
    e.ruleWins = true;
    const look = resolveLook(e, shown, heat, tpl);
    expect(look.icon).toBe("mdi:fire");
    expect(look.color).toBe("red");
  });
});

describe("a rule's own entity", () => {
  const scene = st("Bright", { options: ["Bright", "Relax"], brightness: 80 }, "select.scene");
  const states = { "select.scene": scene } as HassEntities;
  const own = st("on", {}, "light.a");
  const shown = txt("on");
  it("reads that entity's state now in place of the card's own", () => {
    const r = rule({ entity: "select.scene", state: "Bright" });
    expect(ruleMatches(r, shown, own, true, states)).toBe(true);
    expect(
      ruleMatches(rule({ entity: "select.scene", state: "Relax" }), shown, own, true, states),
    ).toBe(false);
    // (a number as its state matches above and below)
    const power = { "sensor.p": st(1200, {}, "sensor.p") } as HassEntities;
    expect(ruleMatches(rule({ entity: "sensor.p", above: 1000 }), shown, own, true, power)).toBe(
      true,
    );
    expect(ruleMatches(rule({ entity: "sensor.p", below: 1000 }), shown, own, true, power)).toBe(
      false,
    );
  });
  it("reads that entity's attribute where the rule names one", () => {
    const r = rule({ entity: "select.scene", attribute: "brightness", above: 50 });
    expect(ruleMatches(r, shown, own, true, states)).toBe(true);
    const none = rule({ entity: "select.scene", attribute: "effect", state: "x" });
    expect(ruleMatches(none, shown, own, true, states)).toBe(false);
  });
  it("needs neither the card's entity nor its value", () => {
    const r = rule({ entity: "select.scene", state: "Bright" });
    expect(ruleMatches(r, txt(""), undefined, true, states)).toBe(true);
  });
  it("never matches a past bucket, nor an entity that is not there", () => {
    const r = rule({ entity: "select.scene", state: "Bright" });
    expect(ruleMatches(r, shown, own, false, states)).toBe(false);
    expect(ruleMatches(r, shown, own, true, {} as HassEntities)).toBe(false);
    expect(ruleMatches(r, shown, own)).toBe(false);
    // (not even where the card's own state would match)
    expect(
      ruleMatches(rule({ entity: "select.gone", state: "on" }), shown, own, true, states),
    ).toBe(false);
  });
  it("decides the look on the v3 cards, and is left out on the entity cards", () => {
    const e = ent({
      entity: "light.a",
      rules: [
        { entity: "select.scene", state: "Bright", icon: "mdi:weather-sunny", color: "amber" },
      ],
    });
    expect(e.rules[0].entity).toBe("select.scene");
    const hass = { states } as unknown as HomeAssistant;
    expect(resolveLook(e, shown, own, tpl, hass).rule).toBeNull();
    e.ruleWins = true;
    const look = resolveLook(e, shown, own, tpl, hass);
    expect(look.icon).toBe("mdi:weather-sunny");
    expect(look.color).toBe("amber");
  });
});

describe("a value of other entities", () => {
  const states = {
    "climate.a": st("heat", { current_temperature: 21.4, hvac_action: "heating" }, "climate.a"),
    "climate.b": st("off", { current_temperature: 19, hvac_action: "off" }, "climate.b"),
    "light.a": st("on", {}, "light.a"),
    "light.b": st("off", {}, "light.b"),
    "light.c": st("unavailable", {}, "light.c"),
    "cover.a": st("open", { current_position: 0 }, "cover.a"),
  } as HassEntities;
  it("reads another entity's state or attribute", () => {
    const temp = ent({ value: { entity: "climate.a", attribute: "current_temperature" } });
    expect(readValue(temp, st("x"), tpl, states)).toEqual({ raw: "21.4", num: 21.4, avail: true });
    expect(readValue(ent({ value: { entity: "light.a" } }), st("x"), tpl, states).raw).toBe("on");
    // a thermostat's hvac_mode is its state
    const mode = ent({ value: { entity: "climate.a", attribute: "hvac_mode" } });
    expect(readValue(mode, st("x"), tpl, states).raw).toBe("heat");
    // one that is not there is not available
    expect(readValue(ent({ value: { entity: "light.gone" } }), st("x"), tpl, states).avail).toBe(
      false,
    );
  });
  it("counts the entities that are on, the unavailable ones for nothing", () => {
    const ids = [
      "light.a",
      "light.b",
      "light.c",
      "light.gone",
      "cover.a",
      "climate.a",
      "climate.b",
    ];
    // (a light on, a cover open, a thermostat not off)
    expect(countOf(states, ids, null, null)).toBe(3);
    expect(countOf(undefined, ids, null, null)).toBe(0);
    const lights = ent({ value: { count: ["light.a", "light.b"] } });
    expect(readValue(lights, undefined, tpl, states)).toEqual({ raw: "1", num: 1, avail: true });
  });
  it("counts those in a state, of themselves or of an attribute", () => {
    const rooms = ["climate.a", "climate.b"];
    expect(countOf(states, rooms, null, "off")).toBe(1);
    expect(countOf(states, rooms, "hvac_action", "heating")).toBe(1);
    expect(countOf(states, rooms, "hvac_mode", "heat")).toBe(1);
    expect(countOf(states, rooms, "humidity", "50")).toBe(0);
    // an attribute alone: those where it is set and not nothing
    expect(countOf(states, ["cover.a", "climate.a"], "current_position", null)).toBe(0);
    expect(countOf(states, rooms, "current_temperature", null)).toBe(2);
  });
  it("needs no entity of its own", () => {
    const none = (value: unknown) => normalizeEntity({ value } as RawEntity, ctx, "e");
    expect(none({ count: ["light.a"] }).entity).toBeNull();
    expect(none({ entity: "light.a" }).entity).toBeNull();
  });
  it("is an error where it is neither, or names what it does not take", () => {
    const bad = (value: unknown) => () => ent({ value } as RawEntity);
    expect(bad({ count: [] })).toThrow(/t: e.value.count is a list of entity ids/);
    expect(bad({ count: ["kitchen"] })).toThrow(/value.count is a list of entity ids/);
    expect(bad({ entity: "kitchen" })).toThrow(
      /value is a text, a template, \{ entity, attribute \}/,
    );
    expect(bad({})).toThrow(/value is a text, a template/);
    expect(bad({ entity: "light.a", state: "on" })).toThrow(/takes entity, attribute, not state/);
    expect(bad({ count: ["light.a"], unit: "x" })).toThrow(
      /takes count, attribute, state, not unit/,
    );
    expect(bad({ entity: "light.a", attribute: 3 })).toThrow(/value.attribute is the name/);
  });
});

describe("template results as text", () => {
  it("keeps strings, renders truthy values, drops falsy ones", () => {
    expect(asText("x")).toBe("x");
    expect(asText("")).toBe("");
    expect(asText(21.5)).toBe("21.5");
    expect(asText(true)).toBe("true");
    expect([asText(0), asText(false), asText(null), asText(undefined)]).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("value reading", () => {
  it("reads state, attribute, template and text values", () => {
    expect(readValue(ent({}), st("21.5"), tpl)).toEqual({ raw: "21.5", num: 21.5, avail: true });
    expect(readValue(ent({ attribute: "pos" }), st("open", { pos: 40 }), tpl)).toEqual({
      raw: "40",
      num: 40,
      avail: true,
    });
    expect(readValue(ent({ value: "{{ x }}" }), st("1"), tpl)).toEqual({
      raw: "T({{ x }})",
      num: null,
      avail: true,
    });
    expect(readValue(ent({ value: "Run" }), null as unknown as undefined, tpl)).toEqual({
      raw: "Run",
      num: null,
      avail: true,
    });
    expect(readValue(ent({}), st("unavailable"), tpl)).toEqual({
      raw: "unavailable",
      num: null,
      avail: false,
    });
    expect(readValue(ent({}), undefined, tpl)).toEqual({ raw: null, num: null, avail: false });
    // an empty text is blank, with or without an entity
    const blank = { raw: "", num: null, avail: true };
    expect(readValue(ent({ value: "" }), st("on"), tpl)).toEqual(blank);
    expect(readValue(ent({ value: "" }), undefined, tpl)).toEqual(blank);
    expect(readValue(ent({ attribute: "obj" }), st("1", { obj: { a: 1 } }), tpl).raw).toBe(
      '{"a":1}',
    );
  });
  it("computes progress and scale from config, entity attributes or 0..100", () => {
    expect(progressOf(ent({ min: 0, max: 200 }), 50, st("50"))).toBe(0.25);
    expect(progressOf(ent({}), 50, st("50", { min: 0, max: 400 }))).toBe(0.125);
    expect(progressOf(ent({}), 150, st("150"))).toBe(1);
    expect(progressOf(ent({}), null, st("x"))).toBeNull();
    expect(progressOf(ent({ min: 5, max: 5 }), 5, st("5"))).toBeNull();
    expect(scaleOf(ent({}), st("1", { min_value: 10, max_value: 20 }))).toEqual({
      min: 10,
      max: 20,
    });
  });
});

describe("look resolution", () => {
  it("prefers explicit colour and icon, then the matching rule, then defaults", () => {
    const e = ent({ rules: [{ above: 0, color: "red", icon: "mdi:fire", label: "hot" }] });
    expect(resolveLook(e, num(5), st("5"), tpl)).toMatchObject({
      color: "red",
      icon: "mdi:fire",
      label: "hot",
      tint: false,
    });
    const explicit = ent({
      color: "teal",
      icon: "mdi:x",
      rules: [{ above: 0, color: "red", icon: "mdi:fire" }],
    });
    expect(resolveLook(explicit, num(5), st("5"), tpl)).toMatchObject({
      color: "teal",
      icon: "mdi:x",
    });
    expect(
      resolveLook(ent({}), num(5), st("5", { device_class: "temperature" }), tpl),
    ).toMatchObject({
      color: "primary",
      icon: null,
      fallbackIcon: "mdi:thermometer",
      label: null,
      rule: null,
    });
    // a template's colour is its rendered result; one that is no plain colour token counts as none
    const rendered = (out: string) => () => out;
    expect(resolveLook(ent({ color: "{{ c }}" }), num(5), st("5"), rendered("teal")).color).toBe(
      "teal",
    );
    const rules = [{ above: 0, color: "green" }];
    expect(
      resolveLook(ent({ color: "{{ c }}", rules }), num(5), st("5"), rendered('red" x="1')).color,
    ).toBe("green");
  });
  it("uses state rules for text values and greys out off-like states", () => {
    const e = ent({
      rules: [
        { state: "on", color: "amber", label: "On" },
        { state: "off", color: "grey" },
      ],
    });
    expect(resolveLook(e, txt("on"), st("on", {}, "light.x"), tpl)).toMatchObject({
      color: "amber",
      label: "On",
    });
    expect(resolveLook(e, txt("off"), st("off", {}, "light.x"), tpl)).toMatchObject({
      color: "grey",
      label: null,
    });
    expect(resolveLook(ent({}), txt("closed"), st("closed"), tpl).color).toBe("grey");
    expect(resolveLook(ent({}), txt("playing"), st("playing"), tpl).color).toBe("primary");
  });
  it("defaults to Home Assistant's state colour for state-coloured domains", () => {
    const light = (s: string) => resolveLook(ent({}), txt(s), st(s, {}, "light.x"), tpl).color;
    expect(light("on")).toBe(
      "var(--state-light-on-color, var(--state-light-active-color, var(--state-active-color)))",
    );
    expect(light("off")).toBe(
      "var(--state-light-off-color, var(--state-light-inactive-color, var(--state-inactive-color)))",
    );
    // the value being looked at wins over the entity's current state (history strips)
    expect(resolveLook(ent({}), txt("off"), st("on", {}, "light.x"), tpl).color).toBe(
      "var(--state-light-off-color, var(--state-light-inactive-color, var(--state-inactive-color)))",
    );
    expect(
      resolveLook(ent({}), num(15), st("15", { device_class: "battery" }, "sensor.b"), tpl).color,
    ).toBe("var(--state-sensor-battery-low-color)");
    // explicit colour and rules still win; attribute values do not use the state colour
    expect(resolveLook(ent({ color: "teal" }), txt("on"), st("on", {}, "light.x"), tpl).color).toBe(
      "teal",
    );
    expect(
      resolveLook(
        ent({ rules: [{ state: "on", color: "red" }] }),
        txt("on"),
        st("on", {}, "light.x"),
        tpl,
      ).color,
    ).toBe("red");
    expect(
      resolveLook(ent({ attribute: "mode" }), txt("on"), st("on", { mode: "on" }, "light.x"), tpl)
        .color,
    ).toBe("primary");
    // numeric rules never match text, state rules can match numbers as text
    expect(
      resolveLook(ent({ rules: [{ below: 1, color: "red" }] }), txt("on"), st("on"), tpl).color,
    ).toBe("primary");
    expect(
      resolveLook(ent({ rules: [{ state: "0", color: "red" }] }), num(0), st("0"), tpl).color,
    ).toBe("red");
  });
  it("takes the entity's picture only when asked, the local copy first", () => {
    const malte = st("home", { entity_picture: "/api/image/malte.jpg" }, "person.malte");
    const local = st("home", { entity_picture: "https://x/a.jpg", entity_picture_local: "/l.jpg" });
    expect(pictureOf(malte)).toBe("/api/image/malte.jpg");
    expect(pictureOf(local)).toBe("/l.jpg");
    expect(pictureOf(st("home", { entity_picture: null }))).toBeNull();
    expect(pictureOf(st("home", { entity_picture: 3 }))).toBeNull();
    expect(pictureOf(undefined)).toBeNull();
    const asked = ent({ entity: "person.malte", show_entity_picture: true });
    expect(
      resolveLook(ent({ entity: "person.malte" }), txt("home"), malte, tpl).picture,
    ).toBeNull();
    expect(resolveLook(asked, txt("home"), malte, tpl).picture).toBe("/api/image/malte.jpg");
    // the rules still colour and label the entity, and its icon stays for where no picture fits
    const ruled = ent({
      entity: "person.malte",
      show_entity_picture: true,
      rules: [{ state: "home", color: "green", icon: "mdi:home", label: "Home" }],
    });
    expect(resolveLook(ruled, txt("home"), malte, tpl)).toMatchObject({
      picture: "/api/image/malte.jpg",
      color: "green",
      icon: "mdi:home",
      label: "Home",
    });
    // an unavailable entity keeps its picture; one without a picture has none
    const gone = { raw: "unavailable", num: null, avail: false };
    expect(resolveLook(asked, gone, malte, tpl).picture).toBe("/api/image/malte.jpg");
    expect(resolveLook(asked, txt("home"), st("home"), tpl).picture).toBeNull();
  });
  it("tints only when the matched rule asks for it", () => {
    const e = ent({ rules: [{ above: 10, tint_card: true }, { below: 10 }] });
    expect(resolveLook(e, num(20), st("20"), tpl).tint).toBe(true);
    expect(resolveLook(e, num(5), st("5"), tpl).tint).toBe(false);
  });
  it("marks unavailable values grey but lets a state rule label them", () => {
    expect(
      resolveLook(ent({}), { raw: "unavailable", num: null, avail: false }, st("unavailable"), tpl),
    ).toMatchObject({
      color: "grey",
      tint: false,
      label: "unavailable",
      fallbackIcon: "mdi:help-circle-outline",
    });
    const offline = ent({
      rules: [
        {
          state: "unavailable",
          icon: "mdi:lan-disconnect",
          label: "Offline",
          color: "red",
          tint_card: true,
        },
      ],
    });
    expect(
      resolveLook(offline, { raw: "unavailable", num: null, avail: false }, st("unavailable"), tpl),
    ).toMatchObject({
      color: "grey",
      icon: "mdi:lan-disconnect",
      label: "Offline",
      tint: false,
    });
    const de = { states: {}, locale: { language: "de-AT" } } as unknown as HomeAssistant;
    expect(
      resolveLook(
        ent({}),
        { raw: "unavailable", num: null, avail: false },
        st("unavailable"),
        tpl,
        de,
      ).label,
    ).toBe("nicht verfügbar");
  });
});

describe("a template value before its result", () => {
  it("is blank, not unavailable", () => {
    const pending = () => undefined;
    expect(readValue(ent({ value: "{{ x }}" }), undefined, pending)).toEqual({
      raw: "",
      num: null,
      avail: true,
    });
    // a result of nothing stays a missing value
    expect(readValue(ent({ value: "{{ x }}" }), undefined, () => null).avail).toBe(false);
  });
});

describe("badges", () => {
  const now = Date.UTC(2026, 5, 21, 12);
  const at = (min: number) => new Date(now - min * 60e3).toISOString();
  const reported = (updated: number, rep?: number) =>
    ({
      ...st(87),
      last_updated: at(updated),
      ...(rep === undefined ? {} : { last_reported: at(rep) }),
    }) as HassEntity;
  it("a badge is stale once its entity has not reported for stale_after", () => {
    expect(staleAge(reported(180), 120, now)).toBe(180 * 60e3);
    expect(staleAge(reported(60), 120, now)).toBeNull();
    expect(staleAge(reported(180), null, now)).toBeNull();
    expect(staleAge(undefined, 120, now)).toBeNull();
  });
  it("a report of an unchanged value counts (last_reported)", () => {
    expect(staleAge(reported(180, 10), 120, now)).toBeNull();
    expect(staleAge(reported(300, 200), 120, now)).toBe(200 * 60e3);
  });
  it("reads a group's members from its entity_id", () => {
    expect(membersOf(st("on", { entity_id: ["light.a", "light.b", 3] }, "group.x"))).toEqual([
      "light.a",
      "light.b",
    ]);
    expect(membersOf(st("on"))).toEqual([]);
    expect(membersOf(undefined)).toEqual([]);
  });
  it("a rule's style and pulse reach the look; an unavailable value keeps neither", () => {
    const e = ent({ rules: [{ above: 20, color: "red", style: "filled", pulse: true }] });
    const look = resolveLook(e, num(25), st(25), tpl);
    expect(look).toMatchObject({ color: "red", style: "filled", pulse: true });
    const off = resolveLook(e, { raw: null, num: null, avail: false }, st(25), tpl);
    expect(off).toMatchObject({ style: null, pulse: false });
  });
});

describe("the current cards' colour, as Home Assistant's tile and badge", () => {
  // (a tile's or poster's item: its rules beat its colour)
  const v3 = (o: RawEntity, id = "sensor.x") => ({
    ...normalizeEntity({ entity: id, ...o }, ctx, "e"),
    ruleWins: true,
  });
  const off: ValueModel = { raw: null, num: null, avail: false };
  it("takes the state icon colour without one of its own, a badge the primary", () => {
    expect(resolveLook(v3({}), num(21.5), st(21.5), tpl).color).toBe("var(--state-icon-color)");
    const badge = { ...v3({}), pill: {} as never };
    expect(resolveLook(badge, num(21.5), st(21.5), tpl).color).toBe("primary");
    // a word is no off state for a plain sensor: only off, unknown and unavailable are
    expect(resolveLook(v3({}), txt("idle"), st("idle"), tpl).color).toBe("var(--state-icon-color)");
  });
  it("draws its own colour while active, the state's while not", () => {
    const door = (s: string) => st(s, { device_class: "door" }, "binary_sensor.door");
    const e = v3({ color: "red" }, "binary_sensor.door");
    expect(resolveLook(e, txt("on"), door("on"), tpl).color).toBe("red");
    expect(resolveLook(e, txt("off"), door("off"), tpl).color).toContain("--state-inactive-color");
    // a rule's colour applies in every state
    e.rules = [rule({ state: "off", color: "blue" })];
    expect(resolveLook(e, txt("off"), door("off"), tpl).color).toBe("blue");
  });
  it("takes the state's colour whatever value it shows: a thermostat's mode", () => {
    const heat = st("heat", { hvac_action: "idle", current_temperature: 21 }, "climate.x");
    const e = v3({ attribute: "current_temperature" }, "climate.x");
    expect(resolveLook(e, num(21), heat, tpl).color).toContain("--state-climate-heat-color");
    const offSt = st("off", { current_temperature: 21 }, "climate.x");
    expect(resolveLook(e, num(21), offSt, tpl).color).toContain("--state-inactive-color");
  });
  it("draws unavailable and unknown in Home Assistant's colours", () => {
    expect(resolveLook(v3({}), off, st("unavailable"), tpl).color).toBe(
      "var(--state-unavailable-color)",
    );
    expect(resolveLook(v3({}), off, st("unknown"), tpl).color).toBe("var(--state-inactive-color)");
  });
  it("leaves the deprecated cards' colours as they were", () => {
    expect(resolveLook(ent({}), num(21.5), st(21.5), tpl).color).toBe("primary");
    expect(resolveLook(ent({}), txt("idle"), st("idle"), tpl).color).toBe("grey");
    expect(resolveLook(ent({}), off, st("unavailable"), tpl).color).toBe("grey");
  });
});
