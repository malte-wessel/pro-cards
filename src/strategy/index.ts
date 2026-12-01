// The Pro Cards strategies: a dashboard of the house's rooms, made of two sections that also go
// into a dashboard of one's own (the header, a floor's rooms). Each writes card configs from the
// registries and never reads a state's value: the cards follow the states themselves. Home
// Assistant runs `generate` again when a registry changes (and below, when entities come or go);
// the same output changes nothing on the page.
import { defineElement } from "../shared/card.ts";
import type { CardConfigBase } from "../shared/ha.ts";
import {
  buildIndex,
  type FloorInfo,
  type HomeIndex,
  type StrategyHass,
} from "../shared/strategy/index.ts";
import { strategyOptions, writtenOptions } from "../shared/strategy/options.ts";
import { roomsOf, type Room } from "../shared/strategy/room.ts";
import { headerSection, roomsSection } from "./sections.ts";
import { st } from "./strings.ts";

type Config = Record<string, unknown>;

const DOCS = "https://malte-wessel.github.io/pro-cards/";

const HEADER = "pro-cards-header";
const ROOMS = "pro-cards-rooms";
const DASHBOARD = "pro-cards";

const houseOf = (config: Config, type: string, hass: StrategyHass) => {
  const index = buildIndex(hass, strategyOptions(config, type));
  return { index, rooms: roomsOf(index) };
};

// the rooms of `floor` (a floor id, false for the rooms without a floor, left out for all),
// worked out for those areas only
const roomsOn = (index: HomeIndex, floor: unknown): { floor: FloorInfo | null; rooms: Room[] } => {
  if (floor === undefined) return { floor: null, rooms: roomsOf(index) };
  if (floor === false) return { floor: null, rooms: roomsOf(index, (a) => !a.floor) };
  const info = index.floors.find((f) => f.id === floor);
  if (!info) throw new Error(`custom:${ROOMS}: there is no floor "${String(floor)}"`);
  return { floor: info, rooms: roomsOf(index, (a) => a.floor === info.id) };
};

// entities that come or go (an integration loading late) make a new house; their states'
// changes do not
const countChanged = (oldHass: StrategyHass | undefined, newHass: StrategyHass) =>
  !oldHass || Object.keys(oldHass.states).length !== Object.keys(newHass.states).length;

class HeaderStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const { index, rooms } = houseOf(config, `custom:${HEADER}`, hass);
    return headerSection(index, rooms);
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig() {
    return { type: `custom:${HEADER}` };
  }
}

class RoomsStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const index = buildIndex(hass, strategyOptions(config, `custom:${ROOMS}`));
    const on = roomsOn(index, config.floor);
    return roomsSection(index, on.floor, on.rooms);
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  // the floor with the most rooms, for the section picker's preview
  static getStubConfig(hass: StrategyHass) {
    const { index, rooms } = houseOf({}, `custom:${ROOMS}`, hass);
    const count = (id: string) => rooms.filter((r) => r.area.floor === id).length;
    const floor = [...index.floors].sort((a, b) => count(b.id) - count(a.id))[0];
    return { type: `custom:${ROOMS}`, ...(floor && count(floor.id) && { floor: floor.id }) };
  }
}

class DashboardStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass) {
    const { index, rooms } = houseOf(config, `custom:${DASHBOARD}`, hass);
    const options = writtenOptions(config);
    const span = 3;
    const floors = index.floors.filter((f) => rooms.some((r) => r.area.floor === f.id));
    const section = (strategy: Config) => ({ strategy, column_span: span });
    return {
      views: [
        {
          title: st(hass, "home"),
          path: "home",
          icon: "mdi:home",
          type: "sections",
          max_columns: span,
          sections: [
            section({ type: `custom:${HEADER}`, ...options }),
            ...floors.map((f) => section({ type: `custom:${ROOMS}`, floor: f.id, ...options })),
            ...(rooms.some((r) => !r.area.floor)
              ? [section({ type: `custom:${ROOMS}`, floor: false, ...options })]
              : []),
          ],
        },
      ],
    };
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getCreateSuggestions(hass: StrategyHass) {
    return { title: st(hass, "home"), icon: "mdi:home" };
  }
}

const registerStrategy = (
  level: "dashboard" | "section",
  type: string,
  cls: CustomElementConstructor,
  name: string,
  description: string,
) => {
  if (!defineElement(`ll-strategy-${level}-${type}`, cls)) return;
  window.customStrategies = window.customStrategies || [];
  window.customStrategies.push({
    type,
    strategyType: level,
    name,
    description,
    documentationURL: DOCS,
  });
};

registerStrategy(
  "dashboard",
  DASHBOARD,
  DashboardStrategy,
  "Pro Cards",
  "Your rooms by floor, from your areas: a poster and a pop-up for each room.",
);
registerStrategy(
  "section",
  HEADER,
  HeaderStrategy,
  "Pro Cards header",
  "Who is home, the occupied rooms, open windows and rooms heating.",
);
registerStrategy(
  "section",
  ROOMS,
  RoomsStrategy,
  "Pro Cards rooms",
  "A floor's rooms from your areas: a poster and a pop-up for each room.",
);
