// A room (pure): which of an area's entities plays which part. Read from the registries and from
// the attributes that describe what an entity is (device class, group members, a select's
// options), never from its state, so the cards built from it stay the same while the house lives.
// A pin in the options wins over every rule; what the rules picked is said once in the console,
// with the pin that chooses another.
import { domainOf } from "../color.ts";
import type { HassEntity } from "../ha.ts";
import { deviceSiblings, findInput, logOnce } from "../kinds/discover.ts";
import { filterGroupsWithListedMembers, isGroup, membersOf } from "./groups.ts";
import { areaOfEntity, type AreaInfo, type HomeIndex } from "./index.ts";
import { roomOptionsOf } from "./options.ts";

// the heating's state beside its climate. `climateManual`: the climate's `heat` is a temperature
// set by hand (a room's own climate whose `auto` is its schedule: tado, Homematic IP, Bosch, Netatmo
// …); `mode`: a sensor that says more (manual, boost, a timer, off), with the states of it that
// are not the schedule; `resume`: a button, or the climate set back to `auto`; `backOn`: when the
// heating comes back after a pause (a window open)
export interface HeatingState {
  climateManual: boolean;
  mode: string | null;
  overrides: string[];
  resume: { button: string } | { climate: string } | null;
  backOn: string | null;
}

export interface Room {
  area: AreaInfo;
  name: string;
  icon: string;
  // the light that stands for the room (a Hue room, a light group), else its only light
  light: string | null;
  // the other lights: not part of the room light (all of them where the room has none)
  lights: string[];
  // the room light's own lamps (a Hue room's bulbs), those Home Assistant has and shows
  members: string[];
  // what its light poster controls (the options' `light_control`)
  lightControl: "slider" | "scenes";
  // each scene's look (its icon, its colour while it runs), and whether the buttons say their names
  sceneLooks: Record<string, { icon?: string; color?: string }>;
  sceneNames: boolean;
  scenes: string[];
  // the select that says which scene runs (Hue), and the scene each of its options stands for
  activeScene: string | null;
  sceneOptions: Record<string, string>;
  covers: string[];
  // what lets someone in: its locks, and its doors, gates and garage doors that are covers
  locks: string[];
  gates: string[];
  climate: string | null;
  // how hard the heating works (0–100 %), for the ring around its icon
  heatingPower: string | null;
  // whether the heating follows its schedule, and how it goes back to it
  heating: HeatingState;
  // the sensors that say someone is in the room (any of them on)
  presence: string[];
  windows: string[];
  // the room's temperature: a sensor, or the climate's reading
  temperature: { entity: string; attribute?: string } | null;
  // the room's temperature sensors, for its history: the area's own, else the room's (at most
  // three; not a device's own temperature, as a relay's that measures its power)
  temperatureSensors: string[];
  // the room's other devices to control
  others: string[];
}

const COVER_CLASSES = new Set(["awning", "blind", "curtain", "shade", "shutter", "window"]);
const WINDOW_CLASSES = new Set(["window", "door", "opening"]);
const GATE_CLASSES = new Set(["gate", "garage", "door"]);
const PRESENCE_CLASSES = new Set(["occupancy", "presence"]);
const OTHER_DOMAINS = new Set([
  "switch",
  "fan",
  "media_player",
  "vacuum",
  "lock",
  "valve",
  "humidifier",
]);
// what a device is, by its entities' domains: its first one here stands for it (a robot, not the
// switches of its dock settings; an air conditioner, not its whisper mode)
const DEVICE_RANK = [
  "vacuum",
  "lawn_mower",
  "media_player",
  "climate",
  "water_heater",
  "humidifier",
  "fan",
  "lock",
  "valve",
  "cover",
  "light",
  "switch",
];
// the thermostats that wrap others (their own climate stands for the room)
const WRAPPERS = new Set([
  "better_thermostat",
  "versatile_thermostat",
  "generic_thermostat",
  "dual_smart_thermostat",
]);
// integrations whose climate is a room's, not a valve's
const ROOM_PLATFORMS = new Set(["tado", "homematicip_cloud", "netatmo", "bosch_shc"]);
// what a door or window contact has beside its opening (a battery, a temperature, an identify
// button, its firmware): an opening on a device with anything else (a fridge's temperatures, a
// relay's switch, a garage door's cover) is that device's own door, not one of the room
const CONTACT_DOMAINS = new Set(["binary_sensor", "sensor", "button", "update"]);
// the states of a heating's mode that are not its schedule (a temperature set by hand, a boost, a
// timer, off); a pause (a window open) is said by its time back on instead
const OVERRIDE_STATES = new Set(["manual", "timed", "timer", "boost", "off", "override"]);
const HEATING_POWER = /heating_power|^heating$|pi_heating_demand|valve_position/;

const DEFAULT_ICON = "mdi:texture-box";

// a door or window contact's opening (not a fridge's door, nor a garage door's own sensor)
export const isOpening = (index: HomeIndex, id: string) => {
  const { hass } = index;
  if (domainOf(id) !== "binary_sensor") return false;
  if (!WINDOW_CLASSES.has(String(hass.states[id]?.attributes?.device_class ?? ""))) return false;
  const device = hass.entities?.[id]?.device_id;
  return (device ? (index.byDevice.get(device) ?? []) : []).every(
    (other) => !!hass.entities?.[other]?.entity_category || CONTACT_DOMAINS.has(domainOf(other)),
  );
};

export const roomOf = (index: HomeIndex, area: AreaInfo): Room => {
  const { hass } = index;
  const pins = roomOptionsOf(index.options, area.id);
  const ids = index.inArea.get(area.id) ?? [];
  const st = (id: string): HassEntity | undefined => hass.states[id];
  const dc = (id: string) => st(id)?.attributes?.device_class as string | undefined;
  const entry = (id: string) => hass.entities?.[id];
  const of = (domain: string) => ids.filter((id) => domainOf(id) === domain);
  const said: string[] = [];
  const pick = <T>(part: string, pinned: T | false | undefined, found: () => T | null) => {
    if (pinned === false) return null;
    if (pinned !== undefined) return pinned;
    const v = found();
    if (v !== null && (!Array.isArray(v) || v.length)) said.push(`${part} ${String(v)}`);
    return v;
  };

  // ----- light: the group that stands for the room. A group in the area, or one in no area whose
  // members are mostly in the room (a Zigbee group or a light group helper nobody placed, often
  // with its bulbs hidden); of those the one that covers most of the room's lights, one in the
  // area before one outside it, a Hue room before a Hue zone. Without a group, the only light.
  const allLights = of("light");
  const placed = allLights.filter((id) => isGroup(st(id)));
  const bulbs = allLights.filter((id) => !placed.includes(id));
  // the members in this room (by the registry: a hidden bulb counts)
  const covered = (g: string) =>
    (membersOf(st(g)) ?? []).filter((m) => areaOfEntity(hass, m) === area.id);
  const unplaced = index.noArea.filter((id) => {
    if (domainOf(id) !== "light" || !isGroup(st(id))) return false;
    const members = membersOf(st(id)) ?? [];
    return members.length > 0 && covered(id).length * 2 > members.length;
  });
  const groups = [...placed, ...unplaced];
  const light = pick("light", pins.light, () => {
    if (groups.length) {
      const score = (g: string) =>
        covered(g).length * 4 +
        (placed.includes(g) ? 2 : 0) +
        (st(g)?.attributes?.hue_type === "room" ? 1 : 0);
      return [...groups].sort((a, b) => score(b) - score(a))[0];
    }
    return bulbs.length === 1 ? bulbs[0] : null;
  });
  if (!light && pins.light === undefined && bulbs.length > 1)
    logOnce(
      `pro-cards strategy: ${area.name} has ${bulbs.length} lights and no light group: a light group in this area (Settings → Devices & services → Helpers → Group → Light group) becomes its room light, or pin rooms.${area.id}.light`,
    );
  // every light once: the room light, then the ones it does not stand for
  const lights = filterGroupsWithListedMembers(
    [...(light ? [light] : []), ...allLights.filter((id) => id !== light)],
    hass.states,
  )
    .filter((id) => id !== light)
    .filter((id) => !light || !(membersOf(st(light)) ?? []).includes(id));

  const members = light
    ? (membersOf(st(light)) ?? []).filter((m) => !!st(m) && !entry(m)?.hidden)
    : [];

  // ----- scenes, and the select that says which of them runs (on the room light's device)
  const nameOf = (id: string) => String(entry(id)?.name ?? st(id)?.attributes?.friendly_name ?? id);
  // (a Hue room's own scenes: those on the room light's device, not a zone's in the same area; and
  // the scenes on no device)
  const lightDevice = light ? entry(light)?.device_id : null;
  const allScenes = of("scene");
  const ownScenes =
    lightDevice && allScenes.some((id) => entry(id)?.device_id === lightDevice)
      ? allScenes.filter((id) => !entry(id)?.device_id || entry(id)?.device_id === lightDevice)
      : allScenes;
  // (the options' `scenes.show`: which, in that order)
  const scenes = pins.scenes?.show
    ? pins.scenes.show.filter((id) => !!st(id))
    : ownScenes.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  // a scene's look: by its full name, then its own name (the same in every room), then its entity
  // id, each over the one before (a room's one-off colour keeps the house's icon)
  const looks = pins.scenes?.looks ?? {};
  const sceneLooks: Room["sceneLooks"] = {};
  for (const scene of scenes) {
    const look = {
      ...looks[String(st(scene)?.attributes?.friendly_name ?? "")],
      ...looks[nameOf(scene)],
      ...looks[scene],
    };
    if (Object.keys(look).length) sceneLooks[scene] = look;
  }
  const activeScene = light
    ? findInput(hass, deviceSiblings(hass, light), {
        domains: ["select"],
        translationKey: /^active_scene$/,
        needsKey: true,
      })
    : null;
  const sceneOptions: Record<string, string> = {};
  if (activeScene) {
    const options = (st(activeScene)?.attributes?.options ?? []) as string[];
    for (const scene of scenes) {
      const friendly = String(st(scene)?.attributes?.friendly_name ?? "");
      const option = options.find(
        (o) => o === nameOf(scene) || o === friendly || friendly.endsWith(` ${o}`),
      );
      if (option) sceneOptions[scene] = option;
    }
  }

  // ----- covers that shade the room (not a door, a gate or a garage)
  const covers = filterGroupsWithListedMembers(
    of("cover").filter((id) => !dc(id) || COVER_CLASSES.has(dc(id) as string)),
    hass.states,
  );

  // ----- locks, and the doors, gates and garage doors that open by themselves
  const locks = filterGroupsWithListedMembers(of("lock"), hass.states);
  const gates = filterGroupsWithListedMembers(
    of("cover").filter((id) => GATE_CLASSES.has(dc(id) ?? "")),
    hass.states,
  );

  // ----- climate: a wrapper, else a room's own, else the first; never one another wraps
  const wrapped = new Set(
    of("climate").flatMap((id) => (st(id)?.attributes?.underlying_entities as string[]) ?? []),
  );
  const climates = of("climate").filter((id) => !wrapped.has(id));
  const rank = (id: string) => {
    const e = entry(id);
    if (e?.platform && WRAPPERS.has(e.platform)) return 0;
    if (
      (e?.platform && ROOM_PLATFORMS.has(e.platform)) ||
      /room|zone/.test(e?.translation_key ?? "")
    )
      return 1;
    return 2;
  };
  const climate = pick("climate", pins.climate, () =>
    climates.length ? [...climates].sort((a, b) => rank(a) - rank(b))[0] : null,
  );
  const heatingPower = climate
    ? (of("sensor").find((id) => HEATING_POWER.test(entry(id)?.translation_key ?? "")) ?? null)
    : null;

  // ----- heating: on its schedule or not, found beside the climate (its device's entities)
  const hp = pins.heating ?? {};
  const beside = climate ? deviceSiblings(hass, climate) : [];
  const key = (id: string) => entry(id)?.translation_key ?? "";
  const options = (id: string) => (st(id)?.attributes?.options ?? []) as string[];
  const climateManual =
    !!climate &&
    rank(climate) === 1 &&
    ["auto", "heat"].every((m) => (st(climate)?.attributes?.hvac_modes ?? []).includes(m));
  const mode = pick("mode", hp.mode, () =>
    climate
      ? (beside.find(
          (id) =>
            domainOf(id) === "sensor" &&
            !entry(id)?.entity_category &&
            dc(id) === "enum" &&
            options(id).some((o) => OVERRIDE_STATES.has(o)) &&
            (options(id).includes("schedule") || /mode/.test(key(id))),
        ) ?? null)
      : null,
  );
  const button = pick("resume", hp.resume, () =>
    climate
      ? (beside.find((id) => domainOf(id) === "button" && /resume/.test(key(id))) ?? null)
      : null,
  );
  const backOn = pick("back_on", hp.back_on, () =>
    climate
      ? (beside.find(
          (id) =>
            domainOf(id) === "sensor" &&
            dc(id) === "timestamp" &&
            /back_on|resume_at|until/.test(key(id)),
        ) ?? null)
      : null,
  );
  const heating: HeatingState = {
    climateManual,
    mode,
    overrides: mode ? options(mode).filter((o) => OVERRIDE_STATES.has(o)) : [],
    resume: button
      ? { button }
      : hp.resume !== false && climate && climateManual
        ? { climate }
        : null,
    backOn,
  };

  // ----- presence: a group of sensors, else occupancy or presence, else motion
  const sensors = of("binary_sensor").filter((id) => {
    const device = entry(id)?.device_id;
    return !device || !index.tracked.has(device);
  });
  const presence =
    pick("presence", pins.presence, () => {
      const occupied = sensors.filter((id) => PRESENCE_CLASSES.has(dc(id) ?? ""));
      const grouped = occupied.filter((id) => entry(id)?.platform === "group");
      if (grouped.length) return grouped;
      if (occupied.length) return occupied;
      return sensors.filter((id) => dc(id) === "motion");
    }) ?? [];

  // ----- windows and doors of the room: the openings of door and window contacts
  const windows =
    pick("windows", pins.windows, () =>
      // (a group of them counts once: its members, not the group beside them)
      filterGroupsWithListedMembers(
        sensors.filter((id) => isOpening(index, id)),
        hass.states,
      ),
    ) ?? [];

  // ----- temperature: the pin, the area's own sensor, the climate's reading
  const temperature =
    pins.temperature === false
      ? null
      : pins.temperature
        ? domainOf(pins.temperature) === "climate"
          ? { entity: pins.temperature, attribute: "current_temperature" }
          : { entity: pins.temperature }
        : area.temperature
          ? { entity: area.temperature }
          : climate
            ? { entity: climate, attribute: "current_temperature" }
            : null;

  // ----- the room's temperature sensors
  const measuresPower = (id: string) => {
    const device = entry(id)?.device_id;
    return (
      !!device &&
      (index.byDevice.get(device) ?? []).some(
        (o) => domainOf(o) === "sensor" && ["power", "energy"].includes(dc(o) ?? ""),
      )
    );
  };
  const temperatureSensors = area.temperature
    ? [area.temperature]
    : of("sensor")
        .filter((id) => dc(id) === "temperature" && !measuresPower(id))
        .slice(0, 3);

  // ----- the room's other devices: one entity each, the one that says what the device is; a
  // switch only where it is a plug (an outlet, or one that measures its power), not a relay
  // behind a lamp or a setting of a device
  const used = new Set([...(light ? [light] : []), ...lights, ...covers]);
  const deviceRank = (id: string) => {
    const i = DEVICE_RANK.indexOf(domainOf(id));
    return i === -1 ? DEVICE_RANK.length : i;
  };
  const main = (id: string) => {
    const device = entry(id)?.device_id;
    if (!device) return true;
    const mine = (index.byDevice.get(device) ?? []).filter((o) => ids.includes(o));
    return mine.every(
      (o) =>
        o === id || deviceRank(o) > deviceRank(id) || (deviceRank(o) === deviceRank(id) && o > id),
    );
  };
  const plug = (id: string) => {
    if (dc(id) === "outlet") return true;
    const device = entry(id)?.device_id;
    return (
      !!device &&
      (index.byDevice.get(device) ?? []).some(
        (o) => domainOf(o) === "sensor" && ["power", "energy"].includes(dc(o) ?? ""),
      )
    );
  };
  const others = filterGroupsWithListedMembers(
    ids.filter(
      (id) =>
        OTHER_DOMAINS.has(domainOf(id)) &&
        !used.has(id) &&
        main(id) &&
        (domainOf(id) !== "switch" || plug(id)),
    ),
    hass.states,
  );

  if (said.length)
    logOnce(
      `pro-cards strategy: ${area.name} – ${said.join(", ")} (pin rooms.${area.id}.<part> to choose another)`,
    );
  return {
    area,
    name: pins.name ?? area.name,
    icon: pins.icon ?? area.icon ?? DEFAULT_ICON,
    light,
    lights,
    members,
    lightControl: pins.light_control ?? "slider",
    sceneLooks,
    sceneNames: pins.scenes?.names ?? true,
    scenes,
    activeScene,
    sceneOptions,
    covers,
    locks,
    gates,
    climate,
    heatingPower,
    heating,
    presence,
    windows,
    temperature,
    temperatureSensors,
    others,
  };
};

// whether an area is left out (by the section's options)
export const isHidden = (index: HomeIndex, area: AreaInfo) =>
  !!roomOptionsOf(index.options, area.id).hidden;

// the covers outside the rooms, in the order of the areas (not the hidden ones): awnings, and what
// opens to let someone in (a gate, a garage door, a door), which nothing moves with others
export const outsideCovers = (index: HomeIndex) => {
  const { hass } = index;
  const ids = index.areas
    .filter((area) => !isHidden(index, area))
    .flatMap((area) => (index.inArea.get(area.id) ?? []).filter((id) => domainOf(id) === "cover"));
  const dc = (id: string) => String(hass.states[id]?.attributes?.device_class ?? "");
  const own = filterGroupsWithListedMembers(ids, hass.states);
  return {
    awnings: own.filter((id) => dc(id) === "awning"),
    gates: own.filter((id) => GATE_CLASSES.has(dc(id))),
  };
};

// whether an area makes a room on the dashboard: something to switch, to heat or to watch
export const isRoom = (room: Room) =>
  !!(
    room.light ||
    room.lights.length ||
    room.climate ||
    room.covers.length ||
    room.presence.length
  );

// the rooms of the house, in the order of the areas; `on` keeps the areas a section shows (a
// floor's), so a section works out its own rooms only; `keep` the areas that make a room (a
// view's own: the security view's areas with a door, a window or a lock)
export const roomsOf = (
  index: HomeIndex,
  on: (area: AreaInfo) => boolean = () => true,
  keep: (room: Room) => boolean = isRoom,
): Room[] =>
  index.areas
    .filter((area) => on(area) && !isHidden(index, area))
    .map((area) => roomOf(index, area))
    .filter(keep);
