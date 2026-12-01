// The strategy's options (pure): what the user writes beside `type`, checked once per generate.
// The registries are the main settings (areas, floors, their order, icons, the entities hidden in
// Home Assistant); these only say what they cannot: a room to leave out, and which entity plays a
// part where the rules pick another.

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
}

export interface HeatingOptions {
  mode?: string | false;
  resume?: string | false;
  back_on?: string | false;
}

// the key of the options every room takes (a room's own win over them)
export const ALL_ROOMS = "_";

export interface StrategyOptions {
  rooms: Record<string, RoomOptions>;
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
    else if (key === "heating") {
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
        `${here} is not an option (hidden, name, icon, light, climate, presence, windows, temperature, heating)`,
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
  return { rooms };
};

// the options as they are passed on to the sections a dashboard strategy writes (only those
// the user wrote, so a generated section looks like one written by hand)
export const writtenOptions = (config: Record<string, unknown>) => ({
  ...(config.rooms !== undefined && { rooms: config.rooms }),
});

// a room's options: those of every room (`rooms._`) under its own
export const roomOptionsOf = (options: StrategyOptions, area: string): RoomOptions => {
  const all = options.rooms[ALL_ROOMS] ?? {};
  const own = options.rooms[area] ?? {};
  return {
    ...all,
    ...own,
    ...((all.heating || own.heating) && { heating: { ...all.heating, ...own.heating } }),
  };
};
