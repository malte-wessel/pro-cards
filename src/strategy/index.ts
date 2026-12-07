// The Pro Cards strategies: a dashboard of the house's rooms (an overview and a lights view), made
// of sections that also go into a dashboard of one's own (the header, a floor's rooms, a floor's
// lights). Each writes card configs from the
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
import {
  floorHeadings,
  roomLayoutOf,
  strategyOptions,
  writtenOptions,
} from "../shared/strategy/options.ts";
import { outsideCovers, roomsOf, type Room } from "../shared/strategy/room.ts";
import { countsOf, type RoomBand } from "./compile.ts";
import { climateSection, hasClimate } from "./climate.ts";
import { coversSection, hasShades, outsideSection } from "./covers.ts";
import { hasLights, lightsSection } from "./lights.ts";
import {
  DEFAULT_CLIMATE_HEADER,
  DEFAULT_COVERS_HEADER,
  DEFAULT_HEADER,
  DEFAULT_LIGHTS_HEADER,
  DEFAULT_SECURITY_HEADER,
  HEADER_GROUPS,
  headerSection,
  roomsSection,
  type HeaderBadge,
  type HeaderGroup,
} from "./sections.ts";
import {
  accessSection,
  alarmSection,
  camerasSection,
  detectorsSection,
  openingsSection,
  securityColumnsSection,
} from "./security.ts";
import { st } from "./strings.ts";
import { weatherSection } from "./weather.ts";

type Config = Record<string, unknown>;

const DOCS = "https://malte-wessel.github.io/pro-cards/";

const HEADER = "pro-cards-header";
const ROOMS = "pro-cards-rooms";
const LIGHTS = "pro-cards-lights";
const CLIMATE = "pro-cards-climate";
const COVERS = "pro-cards-covers";
const SECURITY = "pro-cards-security";
const WEATHER = "pro-cards-weather";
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

const isObject = (v: unknown): v is Config => !!v && typeof v === "object" && !Array.isArray(v);

// the header's badges as written: the groups by name (people, rooms, windows, heating), badges of
// one's own as a heading card takes them; left out: the groups
const headerBadges = (raw: unknown, where: string): HeaderBadge[] | undefined => {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) throw new Error(`${where} is a list of badges`);
  return raw.map((b, i) => {
    if (typeof b === "string") {
      if (!(HEADER_GROUPS as readonly string[]).includes(b))
        throw new Error(`${where}[${i}]: ${b} is none of ${HEADER_GROUPS.join(", ")}`);
      return b as HeaderGroup;
    }
    if (!isObject(b)) throw new Error(`${where}[${i}] is a group's name or a badge`);
    return b;
  });
};

// a view's sections as written: the generated ones by name, sections of one's own as a sections
// view takes them
const viewSections = (
  raw: unknown,
  where: string,
  parts: readonly string[],
  defaults: readonly string[],
): (string | Config)[] => {
  if (raw === undefined) return [...defaults];
  if (!Array.isArray(raw)) throw new Error(`${where} is a list of sections`);
  return raw.map((x, i) => {
    if (typeof x === "string") {
      if (!parts.includes(x))
        throw new Error(`${where}[${i}]: ${x} is none of ${parts.join(", ")}`);
      return x;
    }
    if (!isObject(x)) throw new Error(`${where}[${i}] is ${parts.join(", ")} or a section`);
    return x;
  });
};

// entities that come or go (an integration loading late) make a new house; their states'
// changes do not
const countChanged = (oldHass: StrategyHass | undefined, newHass: StrategyHass) =>
  !oldHass || Object.keys(oldHass.states).length !== Object.keys(newHass.states).length;

// how a view lays out its rooms (the section's `room_layout`) and the counts every band of the view
// takes: as many as its largest band has posters (`keep`: the rooms the view shows; `extra`: the
// posters of a band besides the rooms', the covers' outside), so every section of a view agrees
const bandOf = (
  index: HomeIndex,
  config: Config,
  where: string,
  keep: (room: Room) => boolean,
  extra = 0,
): RoomBand => {
  const layout = roomLayoutOf(config.room_layout, `${where}: room_layout`);
  const rooms = roomsOf(index).filter(keep);
  const perFloor = new Map<string | null, number>();
  for (const r of rooms) perFloor.set(r.area.floor, (perFloor.get(r.area.floor) ?? 0) + 1);
  const sizes = layout.by === "none" ? [rooms.length] : [...perFloor.values()];
  return { layout, counts: countsOf(null, Math.max(extra, ...sizes, 0)) };
};

class HeaderStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const { index, rooms } = houseOf(config, `custom:${HEADER}`, hass);
    return headerSection(index, rooms, headerBadges(config.badges, `custom:${HEADER}: badges`));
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
    return roomsSection(
      index,
      on.floor,
      on.rooms,
      bandOf(index, config, `custom:${ROOMS}`, () => true),
    );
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

class LightsStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const index = buildIndex(hass, strategyOptions(config, `custom:${LIGHTS}`));
    const on = roomsOn(index, config.floor);
    return lightsSection(
      index,
      on.floor,
      on.rooms,
      bandOf(index, config, `custom:${LIGHTS}`, hasLights),
    );
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig(hass: StrategyHass) {
    return { ...RoomsStrategy.getStubConfig(hass), type: `custom:${LIGHTS}` };
  }
}

class ClimateStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const index = buildIndex(hass, strategyOptions(config, `custom:${CLIMATE}`));
    const on = roomsOn(index, config.floor);
    return climateSection(
      index,
      on.floor,
      on.rooms,
      bandOf(index, config, `custom:${CLIMATE}`, hasClimate),
    );
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig(hass: StrategyHass) {
    return { ...RoomsStrategy.getStubConfig(hass), type: `custom:${CLIMATE}` };
  }
}

// a floor's covers, or (`outside: true`) the awnings, gates and garage doors
class CoversStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const { outside, ...rest } = config;
    const index = buildIndex(hass, strategyOptions(rest, `custom:${COVERS}`));
    const { awnings, gates } = outsideCovers(index);
    const band = bandOf(
      index,
      config,
      `custom:${COVERS}`,
      (room) => hasShades(hass, room),
      awnings.length + gates.length,
    );
    if (outside === true) return outsideSection(index, band);
    const on = roomsOn(index, config.floor);
    return coversSection(index, on.floor, on.rooms, band);
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig(hass: StrategyHass) {
    return { ...RoomsStrategy.getStubConfig(hass), type: `custom:${COVERS}` };
  }
}

// one part of the house's security (`part`): its windows and doors by room, its alarm panels,
// locks and gates, its detectors, its cameras
const SECURITY_PARTS: Record<string, (index: HomeIndex) => Config> = {
  columns: securityColumnsSection,
  alarm: alarmSection,
  cameras: camerasSection,
  openings: openingsSection,
  access: accessSection,
  detectors: detectorsSection,
};
class SecurityStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    const { part = "columns", ...rest } = config;
    const type = `custom:${SECURITY}`;
    const index = buildIndex(hass, strategyOptions(rest, type));
    const make = typeof part === "string" ? SECURITY_PARTS[part] : undefined;
    if (!make)
      throw new Error(
        `${type}: part ${String(part)} is none of ${Object.keys(SECURITY_PARTS).join(", ")}`,
      );
    return make(index);
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig() {
    return { type: `custom:${SECURITY}`, part: "columns" };
  }
}

// the weather outside: the weather card, the sun, the station's sensors, as a mosaic
class WeatherStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass): Promise<CardConfigBase> {
    return weatherSection(buildIndex(hass, strategyOptions(config, `custom:${WEATHER}`)));
  }
  static shouldRegenerate(_config: Config, oldHass: StrategyHass, newHass: StrategyHass) {
    return countChanged(oldHass, newHass);
  }
  static getStubConfig() {
    return { type: `custom:${WEATHER}` };
  }
}

// the views the dashboard strategy writes, by name: their sections and header badges by default
const VIEWS = {
  home: {
    path: "home",
    icon: "mdi:home",
    title: "home",
    parts: ["header", "rooms"],
    sections: ["header", "rooms"],
    badges: DEFAULT_HEADER,
  },
  lights: {
    path: "lights",
    icon: "mdi:lightbulb-group",
    title: "lights",
    parts: ["header", "rooms"],
    sections: ["header", "rooms"],
    badges: DEFAULT_LIGHTS_HEADER,
  },
  climate: {
    path: "climate",
    icon: "mdi:thermostat",
    title: "climate",
    parts: ["header", "rooms"],
    sections: ["header", "rooms"],
    badges: DEFAULT_CLIMATE_HEADER,
  },
  covers: {
    path: "covers",
    icon: "mdi:window-shutter",
    title: "covers",
    parts: ["header", "rooms", "outside"],
    sections: ["header", "rooms", "outside"],
    badges: DEFAULT_COVERS_HEADER,
  },
  security: {
    path: "security",
    icon: "mdi:shield-home",
    title: "security",
    parts: ["header", "alarm", "cameras", "columns", "openings", "access", "detectors"],
    sections: ["header", "alarm", "cameras", "columns"],
    badges: DEFAULT_SECURITY_HEADER,
  },
  weather: {
    path: "weather",
    icon: "mdi:weather-partly-cloudy",
    title: "weather",
    parts: ["header", "weather"],
    sections: ["header", "weather"],
    badges: ["outdoor"],
  },
} as const;
type ViewName = keyof typeof VIEWS;
const VIEW_NAMES = Object.keys(VIEWS) as ViewName[];

class DashboardStrategy extends HTMLElement {
  static async generate(config: Config, hass: StrategyHass) {
    const type = `custom:${DASHBOARD}`;
    for (const gone of ["sections", "header"])
      if (config[gone] !== undefined)
        throw new Error(`${type}: ${gone} belongs to a view now: home: { ${gone}: … }`);
    const { index, rooms } = houseOf(config, type, hass);
    const options = writtenOptions(config);
    const span = 3;
    const section = (strategy: Config) => ({ strategy, column_span: span });
    // the floor sections of a kind, and the rooms without a floor last
    const floors = index.floors.filter((f) => rooms.some((r) => r.area.floor === f.id));
    const perFloor = (kind: string, opts: Config) => [
      ...floors.map((f) => section({ type: `custom:${kind}`, floor: f.id, ...opts })),
      ...(rooms.some((r) => !r.area.floor)
        ? [section({ type: `custom:${kind}`, floor: false, ...opts })]
        : []),
    ];
    const view = (name: ViewName) => {
      const def = VIEWS[name];
      const where = `${type}: ${name}`;
      const own = config[name];
      if (own !== undefined && !isObject(own)) throw new Error(`${where} has sections and header`);
      const o = isObject(own) ? own : {};
      const other = Object.keys(o).find(
        (k) => k !== "sections" && k !== "header" && k !== "room_layout",
      );
      if (other)
        throw new Error(`${where}.${other} is not an option (sections, header, room_layout)`);
      // the rooms' layout: the view's over the dashboard's
      const roomLayout = roomLayoutOf(
        o.room_layout,
        `${where}.room_layout`,
        roomLayoutOf(config.room_layout, `${type}: room_layout`),
      );
      const withLayout = { ...options, room_layout: roomLayout };
      if (o.header !== undefined && !isObject(o.header))
        throw new Error(`${where}.header has badges`);
      const header = isObject(o.header) ? o.header : {};
      const extra = Object.keys(header).find((k) => k !== "badges");
      if (extra) throw new Error(`${where}.header.${extra} is not an option (badges)`);
      // (a floor's actions go to the header where the floors show no heading)
      const floorActions: HeaderGroup[] = floorHeadings(roomLayout)
        ? []
        : name === "lights"
          ? ["lights_switch"]
          : name === "covers"
            ? ["covers_up_down"]
            : [];
      const badges = headerBadges(header.badges, `${where}.header.badges`) ?? [
        ...def.badges,
        ...floorActions,
      ];
      const parts: Record<string, () => Config[]> = {
        header: () => [section({ type: `custom:${HEADER}`, ...options, badges })],
        rooms: () => {
          const kind =
            ({ lights: LIGHTS, climate: CLIMATE, covers: COVERS } as Record<string, string>)[
              name
            ] ?? ROOMS;
          // (every room in one band: one section of all of them)
          return roomLayout.by === "none"
            ? [section({ type: `custom:${kind}`, ...withLayout })]
            : perFloor(kind, withLayout);
        },
        outside: () => [section({ type: `custom:${COVERS}`, outside: true, ...withLayout })],
        weather: () => [section({ type: `custom:${WEATHER}`, ...options })],
        ...Object.fromEntries(
          Object.keys(SECURITY_PARTS).map((part) => [
            part,
            () => [section({ type: `custom:${SECURITY}`, part, ...options })],
          ]),
        ),
      };
      return {
        title: st(hass, def.title),
        path: def.path,
        icon: def.icon,
        type: "sections",
        max_columns: span,
        // the generated sections where they are named, one's own as written
        sections: viewSections(o.sections, `${where}.sections`, def.parts, def.sections).flatMap(
          (x) => (typeof x === "string" ? parts[x]() : [x]),
        ),
      };
    };
    // the views in order: the generated ones by name, views of one's own as written
    const list = config.views === undefined ? VIEW_NAMES : config.views;
    if (!Array.isArray(list)) throw new Error(`${type}: views is a list of views`);
    return {
      views: list.map((v, i) => {
        if (typeof v === "string") {
          if (!(VIEW_NAMES as string[]).includes(v))
            throw new Error(`${type}: views[${i}]: ${v} is none of ${VIEW_NAMES.join(", ")}`);
          return view(v as ViewName);
        }
        if (!isObject(v))
          throw new Error(`${type}: views[${i}] is ${VIEW_NAMES.join(", ")} or a view`);
        return v;
      }),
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
registerStrategy(
  "section",
  LIGHTS,
  LightsStrategy,
  "Pro Cards lights",
  "A floor's lights from your areas: a light poster with the scenes and a pop-up for each room.",
);
registerStrategy(
  "section",
  CLIMATE,
  ClimateStrategy,
  "Pro Cards climate",
  "A floor's rooms with heating: a climate poster and a pop-up for each room.",
);
registerStrategy(
  "section",
  COVERS,
  CoversStrategy,
  "Pro Cards covers",
  "A floor's rooms with covers: a poster drawing each room's cover and a pop-up for each room.",
);
registerStrategy(
  "section",
  SECURITY,
  SecurityStrategy,
  "Pro Cards security",
  "The house's windows and doors by room, detectors, alarm panels, locks and gates beside the last day's activity; or one of them, or its cameras.",
);
registerStrategy(
  "section",
  WEATHER,
  WeatherStrategy,
  "Pro Cards weather",
  "The weather outside: the forecast, the sun, and your weather station's sensors.",
);
