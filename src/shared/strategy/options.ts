// The strategy's options (pure): what the user writes beside `type`, checked once per generate.
// The registries are the main settings (areas, floors, their order, icons, the entities hidden in
// Home Assistant); these only say what they cannot: a room to leave out, and which entity plays a
// part where the rules pick another.

import { WEATHER_ROLES, type WeatherPins } from "./weather.ts";

// one room's options, keyed by its area id
export interface RoomOptions {
  hidden?: boolean;
  name?: string;
  icon?: string;
  // a pin: this entity plays the part; false: the room has none
  light?: string | false;
  climate?: string | false;
  presence?: string[] | false;
  windows?: string[] | false;
  temperature?: string | false;
  // the heating's state beside its climate: the sensor that says its mode, the button that resumes
  // its schedule, the time it heats again after a pause
  heating?: HeatingOptions;
  // what the room's light poster controls: its brightness (a slider), or its scenes (buttons)
  light_control?: "slider" | "scenes";
  scenes?: SceneOptions;
}

// a scene's look: its icon, and its colour while it runs
export interface SceneLook {
  icon?: string;
  color?: string;
}

// the scenes shown: which (entity ids, in order; left out: the room's own), with their names on the
// buttons or not, and their looks by the scene's name (the same in every room) or entity id
export interface SceneOptions {
  show?: string[];
  names?: boolean;
  looks?: Record<string, SceneLook>;
}

export interface HeatingOptions {
  mode?: string | false;
  resume?: string | false;
  back_on?: string | false;
}

// how a view lays out its rooms' posters: a row per floor or all rooms in one, more than fit a row
// swiping or wrapping into the next, the floors' headings shown or not
export interface RoomLayout {
  by: "floor" | "none";
  overflow: "swipe" | "wrap";
  floor_headings: boolean;
}
export const DEFAULT_ROOM_LAYOUT: RoomLayout = {
  by: "floor",
  overflow: "swipe",
  floor_headings: true,
};

// `room_layout` as written (left out: undefined), checked; `under` the one it is written over (the
// dashboard's under a view's), the defaults under all
export const roomLayoutOf = (
  raw: unknown,
  where: string,
  under: RoomLayout = DEFAULT_ROOM_LAYOUT,
): RoomLayout => {
  if (raw === undefined || raw === null) return under;
  if (!isObject(raw)) throw new Error(`${where} has by, overflow and floor_headings`);
  const out = { ...under };
  for (const [k, v] of Object.entries(raw)) {
    const at = `${where}.${k}`;
    if (k === "by") {
      if (v !== "floor" && v !== "none") throw new Error(`${at} is floor or none`);
      out.by = v;
    } else if (k === "overflow") {
      if (v !== "swipe" && v !== "wrap") throw new Error(`${at} is swipe or wrap`);
      out.overflow = v;
    } else if (k === "floor_headings") {
      if (typeof v !== "boolean") throw new Error(`${at} is true or false`);
      out.floor_headings = v;
    } else throw new Error(`${at} is not an option (by, overflow, floor_headings)`);
  }
  return out;
};

// whether the rooms' floors show their headings (and the actions on them)
export const floorHeadings = (l: RoomLayout) => l.by === "floor" && l.floor_headings;

// the key of the options every room takes (a room's own win over them)
export const ALL_ROOMS = "_";

export interface StrategyOptions {
  rooms: Record<string, RoomOptions>;
  // the weather view's pins: the weather entity, and a sensor (or none) per part
  weather: WeatherPins;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

const isEntityId = (v: unknown): v is string =>
  typeof v === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(v);

// a pin: an entity id (one of `domains`), or false
const pin = (v: unknown, where: string, domains: readonly string[]): string | false | undefined => {
  if (v === undefined || v === null) return undefined;
  if (v === false) return false;
  if (isEntityId(v) && domains.includes(v.split(".")[0])) return v;
  throw new Error(`${where} is an entity id (${domains.join(", ")}) or false`);
};

const room = (raw: unknown, where: string): RoomOptions => {
  if (!isObject(raw)) throw new Error(`${where} is a list of options`);
  const out: RoomOptions = {};
  for (const key of Object.keys(raw)) {
    const v = raw[key];
    const here = `${where}.${key}`;
    if (key === "hidden") {
      if (typeof v !== "boolean") throw new Error(`${here} is true or false`);
      out.hidden = v;
    } else if (key === "name" || key === "icon") {
      if (typeof v !== "string") throw new Error(`${here} is a text`);
      out[key] = v;
    } else if (key === "light") out.light = pin(v, here, ["light"]);
    else if (key === "climate") out.climate = pin(v, here, ["climate"]);
    else if (key === "temperature") out.temperature = pin(v, here, ["sensor", "climate"]);
    else if (key === "scenes") {
      if (!isObject(v)) throw new Error(`${here} has show, names and looks`);
      const sc: SceneOptions = {};
      for (const [k, x] of Object.entries(v)) {
        const at = `${here}.${k}`;
        if (k === "show") {
          if (!Array.isArray(x) || !x.every(isEntityId))
            throw new Error(`${at} is a list of scenes`);
          sc.show = x;
        } else if (k === "names") {
          if (typeof x !== "boolean") throw new Error(`${at} is true or false`);
          sc.names = x;
        } else if (k === "looks") {
          if (!isObject(x)) throw new Error(`${at} has a look per scene's name or entity id`);
          const looks: Record<string, SceneLook> = {};
          for (const [name, look] of Object.entries(x)) {
            if (!isObject(look)) throw new Error(`${at}.${name} has icon and color`);
            const out: SceneLook = {};
            for (const [lk, lv] of Object.entries(look)) {
              if ((lk !== "icon" && lk !== "color") || typeof lv !== "string")
                throw new Error(`${at}.${name}.${lk}: a look has icon and color (texts)`);
              out[lk] = lv;
            }
            looks[name] = out;
          }
          sc.looks = looks;
        } else throw new Error(`${at} is not an option (show, names, looks)`);
      }
      out.scenes = sc;
    } else if (key === "light_control") {
      if (v !== "slider" && v !== "scenes") throw new Error(`${here} is slider or scenes`);
      out.light_control = v;
    } else if (key === "heating") {
      if (!isObject(v)) throw new Error(`${here} has mode, resume and back_on`);
      const h: HeatingOptions = {};
      for (const [k, x] of Object.entries(v)) {
        const at = `${here}.${k}`;
        if (k === "mode") h.mode = pin(x, at, ["sensor", "select", "input_select"]);
        else if (k === "resume") h.resume = pin(x, at, ["button", "input_button", "script"]);
        else if (k === "back_on") h.back_on = pin(x, at, ["sensor"]);
        else throw new Error(`${at} is not an option (mode, resume, back_on)`);
      }
      out.heating = h;
    } else if (key === "presence" || key === "windows") {
      const list = typeof v === "string" ? [v] : v;
      if (list === false) out[key] = false;
      else if (Array.isArray(list) && list.length && list.every(isEntityId)) out[key] = list;
      else throw new Error(`${here} is an entity id, a list of them, or false`);
    } else
      throw new Error(
        `${here} is not an option (hidden, name, icon, light, climate, presence, windows, temperature, heating, light_control, scenes)`,
      );
  }
  return out;
};

// the options of a strategy's config; `type` and the keys Home Assistant reads are left alone
export const strategyOptions = (config: Record<string, unknown>, type: string): StrategyOptions => {
  const rooms: Record<string, RoomOptions> = {};
  if (config.rooms !== undefined) {
    if (!isObject(config.rooms)) throw new Error(`${type}: rooms is a list of areas`);
    for (const [area, raw] of Object.entries(config.rooms))
      rooms[area] = room(raw, `${type}: rooms.${area}`);
  }
  const weather: WeatherPins = {};
  if (config.weather !== undefined) {
    if (!isObject(config.weather))
      throw new Error(`${type}: weather has entity and the sensors (${WEATHER_ROLES.join(", ")})`);
    for (const [k, v] of Object.entries(config.weather)) {
      const at = `${type}: weather.${k}`;
      if (k === "entity") weather.entity = pin(v, at, ["weather"]);
      else if ((WEATHER_ROLES as readonly string[]).includes(k))
        weather[k as (typeof WEATHER_ROLES)[number]] = pin(v, at, ["sensor"]);
      else throw new Error(`${at} is not an option (entity, ${WEATHER_ROLES.join(", ")})`);
    }
  }
  return { rooms, weather };
};

// the options as they are passed on to the sections a dashboard strategy writes (only those
// the user wrote, so a generated section looks like one written by hand)
export const writtenOptions = (config: Record<string, unknown>) => ({
  ...(config.rooms !== undefined && { rooms: config.rooms }),
  ...(config.weather !== undefined && { weather: config.weather }),
});

// a room's options: those of every room (`rooms._`) under its own
export const roomOptionsOf = (options: StrategyOptions, area: string): RoomOptions => {
  const all = options.rooms[ALL_ROOMS] ?? {};
  const own = options.rooms[area] ?? {};
  return {
    ...all,
    ...own,
    ...((all.heating || own.heating) && { heating: { ...all.heating, ...own.heating } }),
    ...((all.scenes || own.scenes) && {
      scenes: {
        ...all.scenes,
        ...own.scenes,
        looks: { ...all.scenes?.looks, ...own.scenes?.looks },
      },
    }),
  };
};
