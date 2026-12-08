// Formatting and the per-entity render model. Every function takes the card context
// ctx = { hass, tplResult, ... } so it runs without a DOM element.
import { ringProgressOf } from "./ring.ts";
import {
  asText,
  membersOf,
  pictureOf,
  progressOf,
  readValue,
  resolveLook,
  type Look,
  type ValueModel,
} from "./look.ts";
import { imageSrcUrl } from "./image.ts";
import { OFF_STATES } from "./constants.ts";
import { stateActive } from "../color.ts";
import type { EntityCardConfig, EntityItem } from "./config.ts";
import type { ControlHost } from "./control.ts";
import { fmtNumber as fmtNum, fmtTime as fmtT, langOf as lang } from "../format.ts";
import type { HassEntities, HassEntity, HomeAssistant } from "../ha.ts";
import type { Point } from "../history.ts";
import type { TextCache } from "../typography.ts";
import { t } from "../i18n.ts";
import { decimalsOf, isTemplate } from "../util.ts";
import { toKmh } from "../flow/maths.ts";
import { toMmH } from "../rain/rain.ts";
import type { Visibility } from "../visibility.ts";
import { timerClock, type Countdown } from "../countdown.ts";
import { composedName } from "../entity-name.ts";

// the card's bound pointer handlers for the history plots
export interface PlotHandlers {
  move: (ev: PointerEvent) => void;
  up: (ev: PointerEvent) => void;
  leave: (ev: PointerEvent) => void;
}
// what the formatting helpers need; the render helpers need the whole `RenderCtx`
export interface FormatCtx {
  hass: HomeAssistant | undefined;
  tplResult: Map<string, unknown>;
  // a 3.0 card (poster, tile): a timer's value is its time left (a badge's is on every card)
  countdowns?: boolean;
}
export interface RenderCtx extends FormatCtx {
  series: Map<string, Point[]>;
  fetched: boolean;
  cfg: EntityCardConfig;
  now: number;
  t0: number;
  plotHandlers: PlotHandlers;
  // the controls' host (pending calls, drag state); cards without controls leave it out
  ctl?: ControlHost;
  // whether a part with these visibility conditions is shown now; without it everything is
  shown?: (v: Visibility) => boolean;
  // the card's text styles, measured once per theme (typography.ts)
  text?: TextCache;
}
export interface FmtValue {
  text: string;
  num: string;
  unit: string;
  // a time left that runs down: the element showing it is kept current by the page clock
  live?: { cd: Countdown; write: (left: number) => string };
}
// everything a fill function needs for one entity
export interface EntityModel {
  st: HassEntity | undefined;
  model: ValueModel;
  look: Look;
  fmt: FmtValue;
  progress: number | null;
  // how far a ring that reads another entity is filled (`ringSrc`; null: no number there)
  ring?: number | null;
  // a timer's time left (running or paused), where the card writes it as one
  countdown?: Countdown;
}

export const langOf = (ctx: FormatCtx) => lang(ctx.hass);
// a template's result: undefined while Home Assistant has not answered yet
export const tplGetter = (ctx: FormatCtx) => (t: string) => ctx.tplResult.get(t);
// a config string: the rendered result for templates (null until Home Assistant answered)
export const tplOf = (ctx: FormatCtx, t: string | null): string | null =>
  isTemplate(t) ? asText(ctx.tplResult.get(t)) : t;
export const stateOf = (ctx: FormatCtx, ent: EntityItem) =>
  ent.entity ? ctx.hass?.states[ent.entity] : undefined;
// the name the card writes: a text or a template, or the parts Home Assistant composes it of
// (null: none written, or parts that name nothing)
export const writtenName = (
  ctx: FormatCtx,
  ent: EntityItem,
  st: HassEntity | undefined,
): string | null =>
  Array.isArray(ent.name) ? composedName(ctx.hass, st, ent.name) : tplOf(ctx, ent.name);
// the name: the config name (template allowed, or its parts), a translated default (attribute
// items of the weather card), the friendly name, the entity id
export const nameOf = (ctx: FormatCtx, ent: EntityItem, st: HassEntity | undefined): string =>
  writtenName(ctx, ent, st) ||
  (ent.nameKey ? t(ctx.hass, ent.nameKey) : null) ||
  st?.attributes?.friendly_name ||
  ent.entity ||
  "";
// the unit: the config unit, the entity's unit for the state, `<attribute>_unit` for an attribute
// (how weather entities carry temperature_unit, wind_speed_unit …)
export const unitOf = (
  ent: EntityItem,
  st: HassEntity | undefined,
  states?: HassEntities,
): string => {
  if (ent.unit !== null) return ent.unit;
  const src = ent.valueSrc;
  // another entity's value: its unit (a thermostat's temperatures: its temperature_unit)
  if (src.kind === "entity") {
    const o = states?.[src.entity]?.attributes;
    const u = src.key
      ? (o?.[`${src.key}_unit`] ?? (/temperature/.test(src.key) ? o?.temperature_unit : null))
      : o?.unit_of_measurement;
    return typeof u === "string" ? u : "";
  }
  const a = st?.attributes;
  if (!a) return "";
  const k = ent.valueSrc.kind;
  const u = ent.unitAttr
    ? a[ent.unitAttr]
    : k === "state"
      ? a.unit_of_measurement
      : k === "attribute"
        ? a[`${ent.valueSrc.key}_unit`]
        : null;
  return typeof u === "string" ? u : "";
};
export const fmtTime = (ctx: FormatCtx, t: number | Date) => fmtT(ctx.hass, t);

export const fmtNumber = (
  ctx: FormatCtx,
  ent: EntityItem,
  v: number,
  st: HassEntity | undefined,
  withUnit = true,
) => {
  const dec =
    ent.decimals ?? Math.min(2, decimalsOf(ent.valueSrc.kind === "state" ? st?.state : v));
  const n = fmtNum(ctx.hass, v, dec);
  const unit = withUnit ? unitOf(ent, st, ctx.hass?.states) : "";
  return unit ? `${n} ${unit}` : n;
};
// a v3 item's written attribute as Home Assistant writes it ("75 %", "21.6 °C", "Heating"); null
// where a unit or decimals of its own, or no formatter, leave it to ours
const haAttributeText = (
  ctx: FormatCtx,
  ent: EntityItem,
  st: HassEntity | undefined,
): string | null => {
  const hass = ctx.hass,
    src = ent.valueSrc;
  if (!ent.haAttribute || src.kind !== "attribute" || ent.unit !== null || ent.decimals !== null)
    return null;
  if (!st || typeof hass?.formatEntityAttributeValue !== "function") return null;
  try {
    // (`attribute: hvac_mode` is a thermostat's state: readValue)
    const s =
      src.key === "hvac_mode" && st.entity_id.startsWith("climate.")
        ? hass.formatEntityState?.(st)
        : hass.formatEntityAttributeValue(st, src.key);
    return s || null;
  } catch {
    return null;
  }
};
// a formatted number and its unit apart ("21.6 °C" → 21.6, °C; "60%" → 60, %), for the big value
const NUM_UNIT = /^(.*\d)\s*([^\d\s][^\d]*)$/;

// formatted value: { text, num, unit } — num / unit split for the hero and cell "big" value
export const fmtValue = (
  ctx: FormatCtx,
  ent: EntityItem,
  model: ValueModel,
  st: HassEntity | undefined,
): FmtValue => {
  if (!model.avail) return { text: "–", num: "–", unit: "" };
  const hass = ctx.hass;
  const ha = haAttributeText(ctx, ent, st);
  const m = ha !== null && model.num !== null ? NUM_UNIT.exec(ha) : null;
  // Home Assistant's words, where its number is the one the rules and the visual read: ours for a
  // number it scales (a light's brightness as a percentage, 128 → 50 %) and for a number it writes
  // without a unit where ours finds one (a weather entity's `<attribute>_unit`)
  const same =
    model.num === null || (m !== null && m[1].trim() === fmtNumber(ctx, ent, model.num, st, false));
  if (ha !== null && same) {
    const num = m ? m[1] : ha,
      unit = m ? m[2].trim() : "";
    return {
      text: `${ent.prefix}${ha}${ent.suffix}`,
      num: `${ent.prefix}${num}${ent.suffix}`,
      unit,
    };
  }
  if (model.num !== null) {
    const useHa =
      ent.valueSrc.kind === "state" &&
      ent.decimals === null &&
      ent.unit === null &&
      st &&
      typeof hass?.formatEntityState === "function";
    let num: string,
      unit = unitOf(ent, st, hass?.states);
    if (useHa && hass?.formatEntityState && st) {
      let s: string;
      try {
        s = hass.formatEntityState(st);
      } catch {
        s = "";
      }
      if (unit && s.endsWith(unit)) num = s.slice(0, -unit.length).trim();
      else {
        num = s || fmtNumber(ctx, ent, model.num, st, false);
        unit = s ? "" : unit || "";
      }
    } else num = fmtNumber(ctx, ent, model.num, st, false);
    return {
      text: `${ent.prefix}${num}${unit ? " " + unit : ""}${ent.suffix}`,
      num: `${ent.prefix}${num}${ent.suffix}`,
      unit,
    };
  }
  let txt = model.raw;
  if (ent.valueSrc.kind === "state" && st && typeof hass?.formatEntityState === "function") {
    try {
      txt = hass.formatEntityState(st);
    } catch {
      txt = model.raw;
    }
  }
  const text = `${ent.prefix}${txt}${ent.suffix}`;
  return { text, num: text, unit: "" };
};

// how many members of a group are on (as a control's switch reads it)
export const membersOn = (ctx: FormatCtx, st: HassEntity | undefined) =>
  membersOf(st).filter((id) => {
    const m = ctx.hass?.states[id];
    return !!m && stateActive(m) && !OFF_STATES.has(m.state) && m.state !== "unknown";
  }).length;

// visual: count, how many of the group's members are on. Its value is "on" while any is (rules
// and the state colour read it so) and the count is its number
const countModel = (ctx: FormatCtx, ent: EntityItem, st: HassEntity | undefined) => {
  const n = membersOn(ctx, st);
  const avail = !!st && st.state !== "unavailable";
  const model: ValueModel = avail
    ? { raw: n ? "on" : "off", num: n, avail }
    : { raw: st?.state ?? null, num: null, avail };
  const fmt = avail
    ? { text: `${ent.prefix}${fmtNum(ctx.hass, n, 0)}${ent.suffix}`, num: String(n), unit: "" }
    : { text: "–", num: "–", unit: "" };
  return { model, fmt };
};

// the value a card's own rules read: converted to their unit (km/h, mm/h)
export const ruleModelOf = (
  ent: EntityItem,
  model: ValueModel,
  st: HassEntity | undefined,
): ValueModel => {
  if (!ent.ruleUnit || model.num === null) return model;
  const unit = unitOf(ent, st);
  const num = ent.ruleUnit === "km/h" ? toKmh(model.num, unit) : toMmH(model.num, unit);
  return { ...model, num };
};

// a v3 card's badge with its kind for the state now: the kind's rules where it writes none and
// shows the entity's state (an attribute or a value of its own reads no kind's thresholds), and
// the kind's colour from the state
const withKind = (ent: EntityItem, st: HassEntity | undefined) => {
  const k = ent.pill?.kindOf(st) ?? null;
  if (!k) return { ent, color: null };
  const rules = !ent.pill?.ownRules && ent.valueSrc.kind === "state";
  return {
    ent: rules ? { ...ent, rules: k.rules, ruleUnit: k.ruleUnit } : ent,
    color: k.color,
  };
};
// a v3 card's badge: its icon place now, the matching rule's over its own, and the picture it
// draws (its src, else the entity's; none yet: the icon)
const badgeIconOf = (ctx: FormatCtx, ent: EntityItem, look: Look, st: HassEntity | undefined) => {
  const pill = ent.pill as NonNullable<EntityItem["pill"]>;
  const icon = (look.rule && pill.ruleIcons.get(look.rule)) || pill.icon;
  look.badgeIcon = icon;
  if (icon.type === "image")
    look.picture = icon.src
      ? imageSrcUrl(icon.src, ctx.hass?.states, tplGetter(ctx))
      : pictureOf(st);
};

export const modelOf = (ctx: FormatCtx, ent: EntityItem): EntityModel => {
  const st = stateOf(ctx, ent);
  const tplGet = tplGetter(ctx);
  const count = ent.visual === "count" ? countModel(ctx, ent, st) : null;
  const model = count?.model ?? readValue(ent, st, tplGet, ctx.hass?.states);
  if (ent.entity && !st) {
    model.avail = false;
    model.missing = true;
  }
  const k = withKind(ent, st);
  const look = resolveLook(
    k.ent,
    model,
    st,
    tplGet,
    ctx.hass,
    ruleModelOf(k.ent, model, st),
    true,
    k.color,
  );
  if (ent.pill) badgeIconOf(ctx, ent, look, st);
  if (model.missing) look.label = t(ctx.hass, "common.not_found", { entity: ent.entity ?? "" });
  const out: EntityModel = {
    st,
    model,
    look,
    fmt: count?.fmt ?? fmtValue(ctx, ent, model, st),
    progress: progressOf(ent, model.num, st),
  };
  if (ent.ringSrc) out.ring = ringProgressOf(ent.ringSrc, ctx.hass?.states[ent.ringSrc.entity]);
  // a timer's time left, as its value where it is shown and as its bar (the fills write both as it
  // runs down); no progress: the model stays the same while it runs, so what else reads one (a
  // gauge, a ring, a glow) would stand at the share of its last change
  const cd =
    (ctx.countdowns || ent.pill) && !count && model.avail && isTimerState(ent, st)
      ? timerClock(st, Date.now())
      : null;
  if (cd) out.countdown = cd;
  return out;
};
// the entity's state is a timer's (its time left can stand for it)
const isTimerState = (ent: EntityItem, st: HassEntity | undefined) =>
  ent.valueSrc.kind === "state" && !!st && st.entity_id.startsWith("timer.");
