/*
 * weather-card-pro – one weather entity as a tile, or as sections composed like the sections card.
 *
 *   type: custom:weather-card-pro
 *   entity: weather.home                   # required
 *   title: Home / icon: mdi:home           # header like the group cards (template allowed)
 *   badges: [...]                          # the header's badges, as a poster's (header_entities: the old ones, until 4.0)
 *   name / secondary / color               # of the lead (tile and hero); templates allowed
 *   rules:                                 # on the condition (state: rainy), colour / icon / label / tint_card
 *   temperature_rules:                     # on the temperature (below / above), colour + label of the value
 *   sections:                              # none → a tile
 *     - { type: hero }                                     # condition, big temperature, high / low
 *     - { type: row, entities: [humidity, wind_speed, { entity: sensor.uv_index, visual: ring }] }
 *     - { type: trend, mode: hourly, hours: 12, show: [temperature, precipitation] }
 *     - { type: forecast, mode: daily, layout: vertical, days: 7 }
 *     - { type: table, title: More, entities: [pressure, dew_point] }   # row | list | table | grid | column
 *   tap_action / hold_action / double_tap_action   # more-info / more-info / none
 *   hover: false                           # Home Assistant's hover and press layers (also per section)
 */
import { defineElement, registerCard } from "./shared/card.ts";
import { EntityCardBase, groupCardSize, type VisState } from "./shared/entity/base.ts";
import { cssColor } from "./shared/color.ts";
import type { EntityItem } from "./shared/entity/config.ts";
import { modelOf, type EntityModel, type RenderCtx } from "./shared/entity/model.ts";
import type { GridOptions, HomeAssistant, WeatherForecastType } from "./shared/ha.ts";
import { depsChanged } from "./shared/deps.ts";
import { formatKeyOf, timeZoneOf } from "./shared/format.ts";
import { hideHover, leaveHides } from "./shared/hover.ts";
import { t } from "./shared/i18n.ts";
import type { Visibility } from "./shared/visibility.ts";
import {
  normalizeWeatherCardConfig,
  wantedForecasts,
  type WeatherConfig,
} from "./weather/config.ts";
import { CARD_TYPE, type TrendMode } from "./weather/constants.ts";
import { ForecastFeed } from "./shared/weather/feed.ts";
import {
  dailyTypeOf,
  daysOf,
  hourStart,
  hoursOf,
  periodsFrom,
  supportsForecast,
  todayOf,
  type Day,
} from "./shared/weather/forecast.ts";
import { showTrendHover, trendTimeAt } from "./shared/trend/plot.ts";
import { condColor, fillCurrent } from "./weather/render/current.ts";
import { buildForecast, drawForecast } from "./weather/render/forecast.ts";
import { sectionShell } from "./weather/render/section.ts";
import { buildTrend, drawTrendSection, type ForecastTrendEl } from "./weather/render/trend.ts";
import { STYLE_WEATHER_CARD } from "./weather/styles.ts";
import { WeatherCardEditor } from "./weather/editor.ts";

defineElement(`${CARD_TYPE}-editor`, WeatherCardEditor);
import { ofDomain } from "./shared/suggest.ts";

// what is shown, with a flag per section
interface WeatherVis extends VisState {
  sections: boolean[];
}

export class WeatherCard extends EntityCardBase {
  static cardType = CARD_TYPE;
  static getConfigElement() {
    return document.createElement(`${CARD_TYPE}-editor`);
  }
  static getStubConfig(hass: HomeAssistant | undefined, entities?: string[]) {
    const e =
      (entities || []).find((id) => id.startsWith("weather.")) ||
      Object.keys(hass?.states || {}).find((id) => id.startsWith("weather.")) ||
      "";
    return {
      entity: e,
      title: t(hass, "weather.stub_title"),
      sections: [{ type: "hero" }, { type: "forecast", mode: "daily" }],
    };
  }

  declare _config?: WeatherConfig;
  // the forecasts by type: undefined until the first message, null when not available
  _feed = new ForecastFeed(() => this._render(), CARD_TYPE);
  _chartHover: { el: ForecastTrendEl; t: number } | null = null;
  // what each forecast and trend section was last drawn from (deps.ts)
  _sectionInputs = new WeakMap<object, readonly unknown[]>();
  _chartHandlers = {
    move: this._onChartPointer.bind(this),
    up: (ev: PointerEvent) => ev.stopPropagation(),
    leave: leaveHides(() => this._hideHover()),
  };

  _normalize(raw: unknown) {
    return normalizeWeatherCardConfig(raw);
  }
  _styles() {
    return STYLE_WEATHER_CARD;
  }
  getGridOptions(): GridOptions {
    // a tile sizes to its content (one row, two with a header), so it stretches with its grid row
    if (this._config?.layout === "tile")
      return { columns: 6, rows: "auto", min_columns: 3, min_rows: this._config.hasHeader ? 2 : 1 };
    return { columns: 12, rows: "auto", min_columns: 6, min_rows: 2 };
  }
  getCardSize() {
    const cfg = this._config;
    if (!cfg) return 2;
    if (cfg.layout === "tile") return this._headerRows() + 1;
    let rows = this._headerRows();
    const vis = this._vis as WeatherVis | undefined;
    for (const [i, s] of cfg.sections.entries()) {
      // the sections as shown now (as written before the first render)
      if (vis && !vis.sections[i]) continue;
      if (s.kind === "hero") rows += 2;
      else if (s.kind === "trend")
        rows += 1 + (s.layout === "overlay" || s.show.length === 1 ? 2 : 1 + s.show.length);
      else if (s.kind === "forecast")
        rows += 1 + (s.layout === "vertical" ? Math.ceil(s.count / 2) : 3);
      else {
        const idxs = vis ? s.group.idxs.filter((k) => vis.items[k]) : s.group.idxs;
        rows += (s.title ? 1 : 0) + groupCardSize(cfg, { ...s.group, idxs });
      }
    }
    return rows;
  }

  // ----- visibility: the sections have conditions of their own -----
  _visibilityTrees(): Visibility[] {
    const cfg = this._config as WeatherConfig;
    return [...super._visibilityTrees(), ...cfg.sections.map((s) => s.visibility)];
  }
  // an entity section shows while its conditions hold and one of its items is shown
  _computeVis(): WeatherVis {
    const cfg = this._config as WeatherConfig;
    const vis = super._computeVis();
    const sections = cfg.sections.map(
      (s) =>
        this._shown(s.visibility) &&
        (s.kind !== "entities" || s.group.idxs.some((i) => vis.items[i])),
    );
    return { ...vis, sections, key: `${vis.key}#${sections.map(Number).join("")}` };
  }
  _bodyShown(vis: VisState) {
    const cfg = this._config as WeatherConfig;
    return cfg.layout === "tile" || (vis as WeatherVis).sections.some(Boolean);
  }

  // ----- lifecycle: the forecast subscriptions follow config, hass and connection -----
  setConfig(config: unknown) {
    this._feed.reset();
    super.setConfig(config);
    // the condition takes its night icon at sunset: the sun is watched like an item
    this._watchIds = [...new Set([...this._watchIds, "sun.sun"])];
    if (this._hass) this._subscribeForecasts();
  }
  _setHass(hass: HomeAssistant) {
    const prev = this._hass;
    super._setHass(hass);
    if (!this._config) return;
    if (prev && prev.connection !== hass.connection) this._feed.reset();
    this._subscribeForecasts();
  }
  connectedCallback() {
    super.connectedCallback();
    if (this._hass && this._config) this._subscribeForecasts();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this._feed.unsubscribe();
  }

  // the forecast types the sections need and the entity offers
  _wantedTypes(): WeatherForecastType[] {
    const cfg = this._config,
      st = cfg && this._hass?.states[cfg.entity];
    if (!cfg || !st) return [];
    const want = wantedForecasts(cfg);
    const out: WeatherForecastType[] = [];
    if (want.hourly && supportsForecast(st, "hourly")) out.push("hourly");
    const daily = want.daily ? dailyTypeOf(st) : null;
    if (daily) out.push(daily);
    if (want.twiceDaily && daily !== "twice_daily" && supportsForecast(st, "twice_daily"))
      out.push("twice_daily");
    return out;
  }
  _subscribeForecasts() {
    const conn = this._hass?.connection,
      cfg = this._config;
    if (!conn || !cfg || !this.isConnected) return;
    this._feed.sync(conn, cfg.entity, this._wantedTypes());
  }
  // the days of the daily forecast (undefined while loading, null when there is none)
  _days(n: number): Day[] | null | undefined {
    const cfg = this._config,
      st = cfg && this._hass?.states[cfg.entity];
    const type = dailyTypeOf(st);
    if (!type) return null;
    const fc = this._feed.forecast[type];
    if (fc === undefined) return undefined;
    if (fc === null) return null;
    return daysOf(fc, type, n);
  }

  // ----- DOM -----
  _buildBody(body: HTMLElement) {
    const cfg = this._config as WeatherConfig;
    const ctx = this._ctx();
    if (cfg.layout === "tile") {
      body.appendChild(this._row(cfg.condIdx, "wtile"));
      return;
    }
    // only the shown sections, a divider only between them
    const vis = this._vis as WeatherVis;
    let first = true;
    cfg.sections.forEach((sec, i) => {
      if (!vis.sections[i]) return;
      const divider = sec.kind === "entities" ? sec.group.divider : sec.divider;
      if (divider && !first) body.appendChild(this._divider());
      first = false;
      let el: HTMLElement;
      if (sec.kind === "hero") {
        el = sectionShell(sec.title);
        el.appendChild(this._row(sec.condIdx, "whero"));
      } else if (sec.kind === "trend") el = buildTrend(ctx, sec);
      else if (sec.kind === "forecast") el = buildForecast(ctx, sec);
      else {
        el = sectionShell(sec.title);
        el.appendChild(this._buildGroup(sec.group));
        // a taller card shares its room per row of plots, a trend counting as one
        const n = this._plotRows(
          sec.group,
          sec.group.idxs.filter((k) => vis.items[k] ?? true),
        );
        if (n > 1) el.style.setProperty("--grow", String(n));
      }
      el.dataset.sec = String(i);
      const chart = el.querySelector<ForecastTrendEl>(".trend");
      if (chart) {
        chart.addEventListener("pointermove", this._chartHandlers.move);
        chart.addEventListener("pointerdown", this._chartHandlers.move);
        chart.addEventListener("pointerup", this._chartHandlers.up);
        chart.addEventListener("pointerleave", this._chartHandlers.leave);
      }
      body.appendChild(el);
    });
  }
  _fill(ctx: RenderCtx, row: HTMLElement, ent: EntityItem, idx: number, m: EntityModel) {
    const cfg = this._config as WeatherConfig;
    const c = row.classList;
    if (c.contains("wtile") || c.contains("whero")) {
      // the hero shows today's high / low; the tile does not read the forecast
      const daily = c.contains("whero") ? dailyTypeOf(this._hass?.states[cfg.entity]) : null;
      const today = daily ? todayOf(this._feed.forecast[daily], daily, ctx.now) : null;
      const secEl = row.closest<HTMLElement>("[data-sec]");
      const sec = secEl ? cfg.sections[Number(secEl.dataset.sec)] : undefined;
      const hero = sec?.kind === "hero" ? sec : null;
      const temp = modelOf(ctx, cfg.entities[hero ? hero.tempIdx : cfg.tempIdx]);
      const iconSize = hero ? hero.iconSize : cfg.iconSize;
      const icons = hero ? hero.icons : cfg.icons;
      fillCurrent(ctx, row, cfg, { cond: m, temp, today, iconSize, icons }, c.contains("wtile"));
      return;
    }
    super._fill(ctx, row, ent, idx, m);
  }
  // the tile and the hero read the temperature item and the forecast too: filled every time
  _rowInputs(ctx: RenderCtx, row: HTMLElement, idx: number, m: EntityModel) {
    const c = row.classList;
    return c.contains("wtile") || c.contains("whero") ? null : super._rowInputs(ctx, row, idx, m);
  }
  // the tile and the hero take the condition's colour (primary unless a rule or `color` says
  // otherwise), not Home Assistant's state colour
  _rowColor(row: HTMLElement, ent: EntityItem, m: EntityModel) {
    const c = row.classList;
    return c.contains("wtile") || c.contains("whero")
      ? cssColor(condColor(ent, m), "var(--primary-color)")
      : super._rowColor(row, ent, m);
  }
  // temperature rules may tint the card too
  _tintColor(ctx: RenderCtx, models: EntityModel[], card: HTMLElement) {
    const base = super._tintColor(ctx, models, card);
    if (base !== null) return base;
    // the temperature items of the tile / the hero sections may tint too
    const cfg = this._config as WeatherConfig;
    const idxs =
      cfg.layout === "tile"
        ? [cfg.tempIdx]
        : cfg.sections.flatMap((s, i) =>
            s.kind === "hero" && (this._vis as WeatherVis).sections[i] ? [s.tempIdx] : [],
          );
    for (const i of idxs) if (models[i]?.look.tint) return models[i].look.color;
    return null;
  }
  _render() {
    if (!this._root || !this._hass || !this._config) return;
    const cfg = this._config,
      card = this._root,
      ctx = this._ctx();
    super._render();
    // after the base: a visibility flip may have rebuilt the body
    const sections = [...card.querySelectorAll<HTMLElement>("[data-sec]")];
    // an entity without an hourly forecast: "no forecast" rather than loading forever
    const st = this._hass.states[cfg.entity];
    const hourly = supportsForecast(st, "hourly") ? this._feed.forecast.hourly : null;
    const hours = (n: number) =>
      hourly === undefined ? undefined : hourly === null ? null : hoursOf(hourly, ctx.now, n);
    // a section is drawn again only when what it shows changed: its forecast, the entity (its
    // rules read it), the language, the templates, the hour or the day, its size (a trend)
    const daily = dailyTypeOf(st);
    // an entity without a twice-daily forecast: "no forecast" too
    const twiceDaily = supportsForecast(st, "twice_daily") ? this._feed.forecast.twice_daily : null;
    // a twice-daily trend starts with the period under way, which may begin at any minute
    const period = (count: number) =>
      twiceDaily
        ? (periodsFrom(twiceDaily, ctx.now, count, timeZoneOf(this._hass))[0]?.datetime ?? null)
        : null;
    const drawn = (el: HTMLElement, mode: TrendMode, count: number, chart: HTMLElement | null) =>
      !depsChanged(this._sectionInputs, el, [
        mode === "hourly"
          ? hourly
          : mode === "twice_daily"
            ? twiceDaily
            : daily && this._feed.forecast[daily],
        st,
        formatKeyOf(this._hass),
        // the location (night hours) and units; by value, a test double rebuilds the object
        this._hass?.config?.latitude,
        this._hass?.config?.longitude,
        JSON.stringify(this._hass?.config?.unit_system ?? null),
        this._tpl.version,
        mode === "daily"
          ? new Date(ctx.now).toDateString()
          : mode === "twice_daily"
            ? period(count)
            : hourStart(ctx.now),
        this._fillEpoch,
        chart?.clientWidth,
        chart?.clientHeight,
      ]);
    sections.forEach((el) => {
      const sec = cfg.sections[Number(el.dataset.sec)];
      if (
        (sec?.kind === "trend" || sec?.kind === "forecast") &&
        drawn(
          el,
          sec.mode,
          sec.count,
          sec.kind === "trend" ? el.querySelector<HTMLElement>(".trend") : null,
        )
      )
        return;
      if (sec?.kind === "trend")
        drawTrendSection(
          ctx,
          el,
          cfg,
          sec,
          hourly,
          sec.mode === "daily" ? this._days(sec.count) : undefined,
          twiceDaily,
        );
      else if (sec?.kind === "forecast")
        drawForecast(
          ctx,
          el,
          cfg,
          sec,
          sec.mode === "hourly" ? hours(sec.count) : this._days(sec.count),
        );
    });
    const h = this._chartHover;
    if (h && h.el.isConnected) showTrendHover(h.el, h.t, h.el._head);
  }

  // ----- chart hover -----
  _onChartPointer(ev: PointerEvent) {
    ev.stopPropagation();
    const el = ev.currentTarget as ForecastTrendEl;
    const tt = trendTimeAt(el, ev);
    if (tt === null) return;
    this._chartHover = { el, t: tt };
    if (!showTrendHover(el, tt, el._head)) hideHover(el);
  }
  _hideHover() {
    this._chartHover = null;
    super._hideHover();
  }
}

registerCard(WeatherCard, {
  name: "Weather Card Pro",
  description:
    "A weather entity as a tile or as sections: hero, attribute rows, forecast rows and trend charts",
  suggest: ofDomain("weather"),
});
