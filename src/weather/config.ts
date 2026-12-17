// Config normalisation of the weather card (pure). The card is a list of sections like the
// entity sections card: the weather lead (`hero`), entity groups (`row`, `list`, `table`,
// `grid`, `column`) whose entries may name attributes of the weather entity, forecast rows or
// columns (`forecast`) and the multi trend plot of the forecast (`trend`). The result is an
// entity-card-pro config (the base element renders header, rows, tint and templates from it) plus
// the weather-specific items and sections.
import {
  normalizeTitleAction,
  clampColumns,
  normalizeActionDefaults,
  normalizeEntity,
  normalizeGroup,
  normalizeHistoryOptions,
  type EntityCardConfig,
  type EntityItem,
  type Group,
  type RawEntity,
  type RawEntityCardBase,
  type RawGroup,
} from "../shared/entity/config.ts";
import { DEFAULTS as ENTITY_DEFAULTS } from "../shared/entity/constants.ts";
import { numOrNull, oneOf } from "../shared/util.ts";
import { normalizeVisibility, type Visibility } from "../shared/visibility.ts";
import { isCondition, type Condition } from "../shared/weather/conditions.ts";
import { ATTRIBUTES } from "../shared/weather/constants.ts";
import type { WeatherIcons } from "../shared/weather/icon.ts";
import {
  CARD_TYPE,
  DEFAULTS,
  FORECAST_LAYOUTS,
  FORECAST_MODES,
  GROUP_TYPES,
  QUANTITIES,
  RAIN_FIGURES,
  SECTION_TYPES,
  TREND_LAYOUTS,
  TREND_MODES,
  type ForecastLayout,
  type ForecastMode,
  type Quantity,
  type RainFigure,
  type TrendLayoutOption,
  type TrendMode,
} from "./constants.ts";
import { normalizeHeaderBadges } from "../shared/kinds/badge.ts";
import { warnDeprecatedKey } from "../shared/card.ts";

// ----- the raw config as written in YAML -----

export interface RawWeatherSection extends RawGroup {
  type?: unknown;
  title?: string | null;
  name?: string | null;
  secondary?: string | null;
  mode?: unknown;
  hours?: unknown;
  days?: unknown;
  show?: unknown;
  x_axis?: unknown;
  y_axis?: unknown;
  show_legend?: unknown;
  rules?: unknown;
  temperature_rules?: unknown;
  icon_size?: unknown;
  icons?: unknown;
}
export interface RawWeatherCardConfig extends RawEntityCardBase {
  icons?: unknown;
  icon_size?: unknown;
  entity?: string | null;
  name?: string | null;
  secondary?: string | null;
  color?: string | null;
  icon_style?: unknown;
  rules?: unknown;
  temperature_rules?: unknown;
  decimals?: unknown;
  sections?: unknown;
}

// ----- the normalised config -----

// one line of a trend section, like an entity of the multi trend card
export interface TrendEntry {
  quantity: Quantity;
  name: string | null;
  color: string | null;
}
// the items a weather section reads: the card's condition and temperature items, or the
// section's own pair when it sets `rules` / `temperature_rules`
export interface SectionItems {
  condIdx: number;
  tempIdx: number;
  divider: boolean; // a line above the section (never drawn for the first)
}
// every section kind: drawn only while its conditions hold (null: always)
interface SectionBase {
  visibility: Visibility;
}
export type WeatherSection = SectionBase &
  (
    | ({
        kind: "hero";
        title: string | null;
        name: string | null;
        secondary: string | null;
        iconSize: number;
        icons: WeatherIcons; // the card's, merged with the section's
      } & SectionItems)
    | { kind: "entities"; group: Group; title: string | null }
    | ({
        kind: "forecast";
        mode: ForecastMode;
        layout: ForecastLayout;
        count: number; // hours or days
        show: RainFigure[];
        title: string | null;
        iconSize: number;
        icons: WeatherIcons;
      } & SectionItems)
    | ({
        kind: "trend";
        mode: TrendMode;
        count: number; // hours, or days (twice daily: a day's and a night's period each)
        show: TrendEntry[];
        layout: TrendLayoutOption;
        xAxis: boolean;
        yAxis: boolean;
        showLegend: boolean;
        title: string | null;
      } & SectionItems)
  );

export interface WeatherConfig extends EntityCardConfig {
  layout: "tile" | "sections";
  entity: string;
  condIdx: number; // the condition item: the entity's state, `rules`
  tempIdx: number; // the temperature item: the `temperature` attribute, `temperature_rules`
  precipIdx: number; // precipitation, probability and wind items: unit and formatting of forecast values
  probIdx: number;
  windIdx: number;
  icons: WeatherIcons;
  iconSize: number; // the tile's lead
  sections: WeatherSection[];
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const clampInt = (v: unknown, fallback: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Math.round(numOrNull(v) ?? fallback)));
const bool = (v: unknown, d: boolean) => (v === undefined || v === null ? d : !!v);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const iconSize = (v: unknown, fallback: number) => clampInt(v, fallback, 12, 160);
// `icons` on top of what is already in force: a preset name replaces the base, a map adds to
// the mapped conditions
const iconsOf = (v: unknown, parent: WeatherIcons): WeatherIcons => {
  if (v === undefined || v === null) return parent;
  if (v === "hass" || v === "mdi") return { base: v, map: parent.map };
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const map: Partial<Record<Condition, string>> = { ...parent.map };
    for (const [k, val] of Object.entries(v as Record<string, unknown>))
      if (isCondition(k) && typeof val === "string" && val) map[k] = val;
    return { base: parent.base, map };
  }
  throw new Error(`${CARD_TYPE}: icons must be mdi, hass or a map of condition → icon`);
};

// the attribute names of the weather entity are accepted for the quantities too
const QUANTITY_ALIAS: Record<string, Quantity> = {
  wind_speed: "wind",
  precipitation_probability: "probability",
};
// `show` of a trend: quantity names or { quantity, name, color } objects (the multi trend
// `entities` shape); unknown quantities are dropped, duplicates keep the first
const trendEntries = (v: unknown): TrendEntry[] => {
  const dflt = () => DEFAULTS.trendShow.map((q) => ({ quantity: q, name: null, color: null }));
  if (!Array.isArray(v)) return dflt();
  const out: TrendEntry[] = [];
  for (const e of v) {
    const o =
      typeof e === "string"
        ? { quantity: e }
        : e && typeof e === "object"
          ? (e as Record<string, unknown>)
          : {};
    const q = QUANTITY_ALIAS[String(o.quantity)] ?? o.quantity;
    if (!oneOf(QUANTITIES, q) || out.some((x) => x.quantity === q)) continue;
    out.push({ quantity: q, name: text(o.name), color: text(o.color) });
  }
  return out.length ? out : dflt();
};
// `show` of a forecast: the rain figures per row; `[]` hides them
const rainFigures = (v: unknown): RainFigure[] => {
  if (!Array.isArray(v)) return [...DEFAULTS.rainFigures];
  return [...new Set(v.filter((x): x is RainFigure => oneOf(RAIN_FIGURES, x)))];
};
const modeOf = <M extends string>(
  sec: RawWeatherSection,
  label: string,
  modes: readonly M[],
): M => {
  const mode = sec.mode ?? "daily";
  if (!oneOf(modes, mode))
    throw new Error(`${CARD_TYPE}: ${label}.mode must be one of ${modes.join(" | ")}`);
  return mode;
};
const countOf = (sec: RawWeatherSection, mode: TrendMode) =>
  mode === "hourly"
    ? clampInt(sec.hours, DEFAULTS.hours, 1, DEFAULTS.maxHours)
    : clampInt(sec.days, DEFAULTS.days, 1, DEFAULTS.maxDays);

// an entry of an entity group: an attribute name of the weather entity becomes an attribute
// item with the translated name, icon and unit; an object without `entity` reads the weather
// entity; anything else is a normal entity item
const withWeatherEntity = (e: unknown, entity: string): unknown => {
  if (typeof e === "string" && !e.includes(".")) {
    const def = ATTRIBUTES[e];
    return def
      ? { entity, attribute: e, icon: def.icon, unit: def.unit, decimals: def.decimals }
      : { entity, attribute: e, name: e };
  }
  if (e && typeof e === "object") {
    const o = e as RawEntity;
    return o.entity || o.value !== undefined ? o : { ...o, entity };
  }
  return e;
};
const markAttribute = (item: EntityItem, raw: unknown) => {
  const def = typeof raw === "string" ? ATTRIBUTES[raw] : undefined;
  if (!def) return;
  item.nameKey = def.nameKey;
  if (def.unitAttr) item.unitAttr = def.unitAttr;
};

// the migration guide's part on the weather card
const ANCHOR = "the-weather-card";
// a rule's text is its `status`, as on the tile and the poster; `label` (the entity cards') is read
// until 4.0 with a console warning. The entity layer reads it as `label`.
export const statusRules = (v: unknown, where: string): unknown => {
  if (!Array.isArray(v)) return v;
  return v.map((r, i) => {
    if (!r || typeof r !== "object") return r;
    const o = r as Record<string, unknown>;
    if (o.label !== undefined && o.status !== undefined)
      throw new Error(`${CARD_TYPE}: ${where}[${i}]: label is status: write status only`);
    if (o.label !== undefined) {
      warnDeprecatedKey(CARD_TYPE, "a rule's label", "write status, as on the tile", ANCHOR);
      return o;
    }
    if (o.status === undefined) return o;
    const { status, ...rest } = o;
    return { ...rest, label: status };
  });
};
// the card-level keys that only ever set the entity sections (and the old header_entities)
const GROUP_KEYS = [
  "columns",
  "align",
  "show_name",
  "show_value",
  "show_icon",
  "name_position",
  "hours_to_show",
  "bucket_minutes",
  "smoothing_minutes",
] as const;
const SECTIONS_GO = "a tile group beside the weather card in a layout card";

export const normalizeWeatherCardConfig = (input: unknown): WeatherConfig => {
  if (!input || typeof input !== "object") throw new Error(`${CARD_TYPE}: invalid config`);
  const raw = input as RawWeatherCardConfig;
  const entity = raw.entity;
  if (typeof entity !== "string" || !entity.startsWith("weather."))
    throw new Error(`${CARD_TYPE}: 'entity' must be a weather entity (weather.*)`);
  // the pointer answers by default, as on the tile and the poster
  const ctx = {
    type: CARD_TYPE,
    ...normalizeActionDefaults({ ...raw, hover: raw.hover ?? true }),
    columns: clampColumns(raw.columns, ENTITY_DEFAULTS.columns),
  };
  const entities: EntityItem[] = [];
  const icons = iconsOf(raw.icons, { base: "hass", map: {} });

  // the condition: the state with the card's rules; the temperature: an attribute with its own;
  // rain, rain chance and wind: items that know the units and formatting of forecast values
  const cond = normalizeEntity(
    {
      entity,
      name: raw.name,
      secondary: raw.secondary,
      color: raw.color,
      icon_style: raw.icon_style,
      rules: statusRules(raw.rules, "rules"),
    },
    ctx,
    "the card",
  );
  const temp = normalizeEntity(
    {
      entity,
      attribute: "temperature",
      rules: statusRules(raw.temperature_rules, "temperature_rules"),
      decimals: raw.decimals,
    },
    ctx,
    "temperature",
  );
  const precip = normalizeEntity({ entity, attribute: "precipitation" }, ctx, "precipitation");
  const prob = normalizeEntity(
    { entity, attribute: "precipitation_probability", unit: "%", decimals: 0 },
    ctx,
    "probability",
  );
  const wind = normalizeEntity({ entity, attribute: "wind_speed" }, ctx, "wind");
  entities.push(cond, temp, precip, prob, wind);

  // a section with its own rules, name or secondary gets its own condition / temperature items
  // (so its templates are collected and subscribed like every other item's)
  const sectionItems = (sec: RawWeatherSection, label: string): SectionItems => {
    if (
      sec.rules === undefined &&
      sec.temperature_rules === undefined &&
      sec.name == null &&
      sec.secondary == null
    )
      return { condIdx: 0, tempIdx: 1, divider: !!sec.divider };
    const c = normalizeEntity(
      {
        entity,
        name: sec.name ?? raw.name,
        secondary: sec.secondary ?? raw.secondary,
        color: raw.color,
        icon_style: raw.icon_style,
        rules:
          sec.rules !== undefined
            ? statusRules(sec.rules, `${label}.rules`)
            : statusRules(raw.rules, "rules"),
      },
      ctx,
      label,
    );
    const tt = normalizeEntity(
      {
        entity,
        attribute: "temperature",
        rules:
          sec.temperature_rules !== undefined
            ? statusRules(sec.temperature_rules, `${label}.temperature_rules`)
            : statusRules(raw.temperature_rules, "temperature_rules"),
        decimals: raw.decimals,
      },
      ctx,
      `${label}.temperature`,
    );
    entities.push(c, tt);
    return { condIdx: entities.length - 2, tempIdx: entities.length - 1, divider: !!sec.divider };
  };

  const sections: WeatherSection[] = [];
  const groups: Group[] = [];
  list(raw.sections).forEach((s, i) => {
    const sec = s && typeof s === "object" ? (s as RawWeatherSection) : {};
    const label = `sections[${i}]`;
    // a section without `type` is an entity group, as in the sections card: `layout` picks the
    // group layout (default list)
    let type = sec.type;
    if (type === undefined || type === null) {
      if (sec.entities === undefined)
        throw new Error(`${CARD_TYPE}: ${label} needs a 'type' or 'entities'`);
      type = sec.layout ?? "list";
      if (!oneOf(GROUP_TYPES, type))
        throw new Error(`${CARD_TYPE}: ${label}.layout must be one of ${GROUP_TYPES.join(" | ")}`);
    }
    if (!oneOf(SECTION_TYPES, type))
      throw new Error(`${CARD_TYPE}: ${label}.type must be one of ${SECTION_TYPES.join(" | ")}`);
    const title = sec.title ?? null;
    // the section's conditions; a state condition without an entity reads the weather entity
    const visibility = normalizeVisibility(sec.visibility, { type: CARD_TYPE, label, entity });
    if (type === "hero") {
      sections.push({
        visibility,
        kind: "hero",
        title,
        name: sec.name ?? null,
        secondary: sec.secondary ?? null,
        iconSize: iconSize(sec.icon_size, DEFAULTS.heroIconSize),
        icons: iconsOf(sec.icons, icons),
        ...sectionItems(sec, label),
      });
    } else if (oneOf(GROUP_TYPES, type)) {
      warnDeprecatedKey(CARD_TYPE, "an entity section", `use ${SECTIONS_GO}`, ANCHOR);
      const rawEntities = list(sec.entities);
      const r = normalizeGroup(
        {
          ...sec,
          layout: type,
          entities: rawEntities.map((e) => withWeatherEntity(e, entity)),
          // the section's, not its group's (read above)
          visibility: undefined,
        },
        ctx,
        raw,
        label,
        entities.length,
      );
      r.entities.forEach((item, k) => markAttribute(item, rawEntities[k]));
      if (type === "row" && sec.align === undefined && raw.align === undefined)
        r.group.align = "stretch";
      entities.push(...r.entities);
      groups.push(r.group);
      sections.push({ visibility, kind: "entities", group: r.group, title });
    } else if (type === "forecast") {
      const mode = modeOf(sec, label, FORECAST_MODES);
      const layout = sec.layout ?? DEFAULTS.forecastLayout;
      if (!oneOf(FORECAST_LAYOUTS, layout))
        throw new Error(
          `${CARD_TYPE}: ${label}.layout must be one of ${FORECAST_LAYOUTS.join(" | ")}`,
        );
      sections.push({
        visibility,
        kind: "forecast",
        mode,
        layout,
        count: countOf(sec, mode),
        show: rainFigures(sec.show),
        title,
        iconSize: iconSize(sec.icon_size, DEFAULTS.forecastIconSize),
        icons: iconsOf(sec.icons, icons),
        ...sectionItems(sec, label),
      });
    } else {
      const mode = modeOf(sec, label, TREND_MODES);
      const layout = sec.layout ?? "auto";
      if (!oneOf(TREND_LAYOUTS, layout))
        throw new Error(
          `${CARD_TYPE}: ${label}.layout must be one of ${TREND_LAYOUTS.join(" | ")}`,
        );
      sections.push({
        visibility,
        kind: "trend",
        mode,
        count: countOf(sec, mode),
        show: trendEntries(sec.show),
        layout,
        xAxis: bool(sec.x_axis, true),
        yAxis: bool(sec.y_axis, false),
        showLegend: bool(sec.show_legend, true),
        title,
        ...sectionItems(sec, label),
      });
    }
  });

  // what goes in 4.0 with the entity sections
  for (const k of GROUP_KEYS)
    if ((raw as Record<string, unknown>)[k] !== undefined)
      warnDeprecatedKey(
        CARD_TYPE,
        k,
        `it sets the entity sections and the old header_entities, which go too (${SECTIONS_GO})`,
        ANCHOR,
      );
  // from 4.0 a matching rule's colour wins over the card's color, as on the tile: say so where
  // both are written
  const rulesOf = [raw.rules, ...list(raw.sections).map((x) => (x as RawWeatherSection)?.rules)];
  if (
    typeof raw.color === "string" &&
    raw.color &&
    rulesOf.some(
      (r) => Array.isArray(r) && r.some((x) => x && typeof x === "object" && "color" in x),
    )
  )
    warnDeprecatedKey(
      CARD_TYPE,
      "color beside a rule's color",
      "from 4.0 a matching rule's colour wins over color, as on the tile: leave color out to keep the rule's",
      ANCHOR,
    );

  // the header's badges (the old header_entities until 4.0)
  const history = normalizeHistoryOptions(raw);
  const { items: header, fetchHours } = normalizeHeaderBadges(raw, ctx, history.hours);
  const headerIdxs = header.map((_, i) => entities.length + i);
  entities.push(...header);

  return {
    layout: sections.length ? "sections" : "tile",
    entity,
    title: raw.title ?? null,
    titleTap: normalizeTitleAction(raw),
    icon: raw.icon ?? null,
    ...history,
    ...(fetchHours ? { fetchHours } : {}),
    ...ctx,
    entities,
    groups,
    headerIdxs,
    hasHeader: !!(raw.title || raw.icon || header.length),
    condIdx: 0,
    tempIdx: 1,
    precipIdx: 2,
    probIdx: 3,
    windIdx: 4,
    icons,
    iconSize: iconSize(raw.icon_size, DEFAULTS.tileIconSize),
    sections,
  };
};

// the forecast types the sections need (before the entity says which it supports): the hero
// and the tile show today's high / low from the daily forecast
export const wantedForecasts = (cfg: WeatherConfig) => {
  const modes = cfg.sections.flatMap((s) =>
    s.kind === "forecast" || s.kind === "trend" ? [s.mode] : [],
  );
  return {
    hourly: modes.includes("hourly"),
    daily: cfg.sections.some((s) => s.kind === "hero") || modes.includes("daily"),
    twiceDaily: modes.includes("twice_daily"),
  };
};
