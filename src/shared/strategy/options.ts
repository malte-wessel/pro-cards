// The strategy's options (pure): what the user writes beside `type`, checked once per generate.
// The registries are the main settings (areas, floors, their order, icons, hidden entities); these
// only say what they cannot: a room to leave out, and which entity plays a part where the rules
// pick another.

// one room's options, keyed by its area id
export interface RoomOptions {
  hidden?: boolean;
  name?: string;
  icon?: string;
  // a pin: this entity plays the part; false: the room has none
  light?: string | false;
  climate?: string | false;
  presence?: string[] | false;
  temperature?: string | false;
}

export interface StrategyOptions {
  rooms: Record<string, RoomOptions>;
  // the label ids that hide an entity or an area, and that mark the windows that count
  labels: { hide: string; windows: string | null };
}

export const HIDE_LABEL = "pro_cards_hide";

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
    else if (key === "presence") {
      const list = typeof v === "string" ? [v] : v;
      if (list === false) out.presence = false;
      else if (Array.isArray(list) && list.length && list.every(isEntityId)) out.presence = list;
      else throw new Error(`${here} is an entity id, a list of them, or false`);
    } else
      throw new Error(
        `${here} is not an option (hidden, name, icon, light, climate, presence, temperature)`,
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
  let hide = HIDE_LABEL;
  let windows: string | null = null;
  if (config.labels !== undefined) {
    if (!isObject(config.labels)) throw new Error(`${type}: labels has hide and windows`);
    for (const [key, v] of Object.entries(config.labels)) {
      if (typeof v !== "string" || !v)
        throw new Error(`${type}: labels.${key} is a label id (Settings → Labels)`);
      if (key === "hide") hide = v;
      else if (key === "windows") windows = v;
      else throw new Error(`${type}: labels.${key} is not an option (hide, windows)`);
    }
  }
  return { rooms, labels: { hide, windows } };
};

// the options as they are passed on to the sections a dashboard strategy writes (only those
// the user wrote, so a generated section looks like one written by hand)
export const writtenOptions = (config: Record<string, unknown>) => ({
  ...(config.rooms !== undefined && { rooms: config.rooms }),
  ...(config.labels !== undefined && { labels: config.labels }),
});
