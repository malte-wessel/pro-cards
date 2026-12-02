// A room's cards: its poster (the room light with the temperature, its controls and what goes on
// in the room as badges) and its pop-up (light and scenes, shading, heating, the rest). Every
// state-dependent part is a rule, a visibility or a value of the cards that reads other entities
// (no templates), so the config stays the same while the house lives.
import type { CardConfigBase } from "../shared/ha.ts";
import type { StrategyHass } from "../shared/strategy/index.ts";
import type { Room } from "../shared/strategy/room.ts";
import { st } from "./strings.ts";
import { switchButtons, switchTiles } from "./switch.ts";

type Config = CardConfigBase;

const heatingNow = (climate: string) => ({
  condition: "state",
  entity: climate,
  attribute: "hvac_action",
  state: "heating",
});

const isOn = (entity: string) => ({ condition: "state", entity, state: "on" });

// while the heating is off its schedule: its mode sensor in one of those states, else its climate
// set by hand (or off); null where nothing says so
export const overridden = (room: Room) => {
  const h = room.heating;
  if (h.mode && h.overrides.length)
    return { condition: "state", entity: h.mode, state: h.overrides };
  if (h.climateManual && room.climate)
    return { condition: "state", entity: room.climate, state: ["heat", "off"] };
  return null;
};

// what takes the heating back to its schedule: its button, else its climate set to auto
export const resumeAction = (room: Room) => {
  const r = room.heating.resume;
  if (!r) return null;
  if ("button" in r) {
    const domain = r.button.split(".")[0];
    return {
      action: "perform-action",
      perform_action: domain === "script" ? "script.turn_on" : `${domain}.press`,
      target: { entity_id: r.button },
    };
  }
  return {
    action: "perform-action",
    perform_action: "climate.set_hvac_mode",
    target: { entity_id: r.climate },
    data: { hvac_mode: "auto" },
  };
};

// any of the entities on
const anyOn = (ids: string[]) =>
  ids.length === 1 ? [isOn(ids[0])] : [{ condition: "or", conditions: ids.map(isOn) }];

const WINDOW_ICON: Record<string, string> = {
  door: "mdi:door-open",
  window: "mdi:window-open-variant",
  opening: "mdi:window-open-variant",
};

// the unit of the room's temperature
const unitOf = (hass: StrategyHass, room: Room) => {
  const t = room.temperature;
  if (!t) return undefined;
  const attrs = hass.states[t.entity]?.attributes ?? {};
  return String(
    (t.attribute ? attrs.temperature_unit : attrs.unit_of_measurement) ??
      hass.config.unit_system?.temperature ??
      "°C",
  );
};

// the room's badges, on its poster and its pop-up's header
// the badges a room's cards show, by group: someone in it, a window open, the heating off its
// schedule or paused, heating
export type BadgeGroup = "presence" | "windows" | "schedule" | "heating";
const ALL_BADGES: readonly BadgeGroup[] = ["presence", "windows", "schedule", "heating"];

export const roomBadges = (
  hass: StrategyHass,
  room: Room,
  groups: readonly BadgeGroup[] = ALL_BADGES,
): Config[] => {
  const badges: Config[] = [];
  if (groups.includes("presence") && room.presence.length)
    badges.push({
      entity: room.presence[0],
      value: st(hass, "occupied"),
      icon: "mdi:account",
      color: "amber",
      style: "soft",
      visibility: anyOn(room.presence),
    });
  for (const w of groups.includes("windows") ? room.windows : []) {
    const icon =
      WINDOW_ICON[String(hass.states[w]?.attributes?.device_class)] ?? WINDOW_ICON.window;
    const open = { entity: w, icon, style: "soft" };
    if (!room.climate) {
      badges.push({ ...open, value: st(hass, "open"), color: "blue", visibility: [isOn(w)] });
      continue;
    }
    const heating = heatingNow(room.climate);
    badges.push({
      ...open,
      value: st(hass, "open"),
      color: "blue",
      visibility: [
        { condition: "and", conditions: [isOn(w), { condition: "not", conditions: [heating] }] },
      ],
    });
    badges.push({
      ...open,
      value: st(hass, "open_heating"),
      color: "red",
      visibility: [{ condition: "and", conditions: [isOn(w), heating] }],
    });
  }
  // off its schedule: the mode sensor's own word for it (Manual, Boost, Timer …), else ours; a tap
  // takes it back to its schedule
  const off = groups.includes("schedule") ? overridden(room) : null;
  if (off) {
    const resume = resumeAction(room);
    badges.push({
      ...(room.heating.mode && room.heating.overrides.length
        ? { entity: room.heating.mode }
        : {
            entity: room.climate,
            value: st(hass, "manual"),
            rules: [{ state: "off", value: st(hass, "heating_off"), icon: "mdi:radiator-off" }],
          }),
      icon: "mdi:hand-back-right",
      color: "amber",
      style: "soft",
      visibility: [off],
      ...(resume && { tap_action: resume }),
    });
  }
  // a pause (a window open): when it heats again
  if (groups.includes("schedule") && room.heating.backOn)
    badges.push({
      entity: room.heating.backOn,
      format: "clock",
      icon: "mdi:timer-sand",
      color: "amber",
      style: "soft",
      visibility: [
        { condition: "state", entity: room.heating.backOn, state_not: ["unknown", "unavailable"] },
      ],
    });
  if (groups.includes("heating") && room.climate) {
    const step = Number(hass.states[room.climate]?.attributes?.target_temp_step ?? 0.5);
    badges.push({
      entity: room.climate,
      attribute: "temperature",
      unit: String(
        hass.states[room.climate]?.attributes?.temperature_unit ??
          hass.config.unit_system?.temperature ??
          "°C",
      ),
      decimals: step < 1 ? 1 : 0,
      icon: room.heatingPower ? { name: "mdi:radiator", ring: room.heatingPower } : "mdi:radiator",
      color: "deep-orange",
      style: "soft",
      visibility: [heatingNow(room.climate)],
    });
  }
  return badges;
};

export const open = (room: Room) => ({ action: "navigate", navigation_path: `#${room.area.id}` });

export const roomPoster = (hass: StrategyHass, room: Room): Config => {
  const entity =
    room.light ??
    room.climate ??
    (room.temperature && !room.temperature.attribute ? room.temperature.entity : undefined);
  const options: Config[] = [];
  if (room.light) options.push({ entity: room.light });
  // several lights and no group: switched as one (off while any is on, else on)
  else if (room.lights.length > 1) options.push(...switchButtons(room.lights));
  for (const cover of room.covers)
    options.push({ entity: cover, tap_action: { action: "more-info" } });
  if (room.climate && entity !== room.climate)
    options.push({
      entity: room.climate,
      icon: "mdi:radiator",
      show_value: false,
      rules: [
        { attribute: "hvac_action", state: "idle", icon: "mdi:radiator-disabled" },
        { attribute: "hvac_action", state: "off", icon: "mdi:radiator-off" },
      ],
    });
  const t = room.temperature;
  // the temperature as the poster's value, where the poster's own entity is not the thermometer
  const value =
    t && t.entity !== entity
      ? t.attribute
        ? { entity: t.entity, attribute: t.attribute }
        : { entity: t.entity }
      : undefined;
  return {
    type: "custom:poster-card-pro",
    ...(entity && { entity }),
    name: room.name,
    // (a tap on the icon switches the room's light, where the poster's entity is it)
    icon:
      entity && entity.startsWith("light.")
        ? { name: room.icon, tap_action: { action: "toggle" } }
        : room.icon,
    ...(value && { value, unit: unitOf(hass, room), decimals: 1 }),
    ...(!t && { show_value: false }),
    status: false,
    control: options.length
      ? { type: "buttons", position: "block", variant: "tinted", options }
      : false,
    badges: roomBadges(hass, room),
    tap_action: open(room),
  };
};

export const heading = (title: string, icon: string): Config => ({
  type: "custom:heading-card-pro",
  style: "subtitle",
  title,
  icon,
  grid_options: { columns: "full" },
});

export const layout = (columns: number, cards: Config[]): Config => ({
  type: "custom:layout-card-pro",
  columns,
  grid_options: { columns: "full" },
  cards,
});

export const tile = (config: Config): Config => ({ type: "custom:tile-card-pro", ...config });

// a row of posters: `per` beside each other by the view columns the section spans (four on a wide
// screen, three on two view columns, unless the view's grid says otherwise); more swipe, exactly
// that many a page, or (`wrap`) break into the next row; on a phone they wrap in twos
export const posterRow = (
  cards: Config[],
  per: Record<"2" | "3", number> = { "2": 3, "3": 4 },
  overflow: "swipe" | "wrap" = "swipe",
): Config => {
  const at = (n: number) =>
    overflow === "wrap" || cards.length <= n ? { unfold: n } : { unfold: false, per_page: n };
  return {
    type: "custom:swipe-card-pro",
    unfold: 2,
    // (a poster with little on it, a camera's picture, as tall as the others: three rows)
    height: "rows",
    breakpoints: { "2": at(per["2"]), "3": at(per["3"]) },
    grid_options: { columns: "full" },
    cards,
  };
};

export const action = (service: string, target: Record<string, unknown>) => ({
  action: "perform-action",
  perform_action: service,
  target,
});

// a room's scenes as tiles: each by its own name ("Bright", not the room's before it), lit while
// the room's scene select says it runs
export const sceneTiles = (room: Room): Config[] =>
  room.scenes.map((scene) => {
    const option = room.sceneOptions[scene];
    const look = room.sceneLooks[scene] ?? {};
    return tile({
      entity: scene,
      name: [{ type: "entity" }],
      ...(look.icon && { icon: look.icon }),
      control: false,
      status: false,
      secondary: false,
      show_value: false,
      ...(option &&
        room.activeScene && {
          rules: [
            {
              entity: room.activeScene,
              state: option,
              color: look.color ?? "amber",
              tint_card: true,
            },
          ],
        }),
      tap_action: action("scene.turn_on", { entity_id: scene }),
    });
  });

export const roomPopup = (hass: StrategyHass, room: Room): Config => {
  const cards: Config[] = [];

  // light: the room light with its slider, the other lights, the scenes
  const light: Config[] = [];
  if (room.light)
    light.push(
      tile({
        entity: room.light,
        control: { type: "slider", position: "block" },
        view_layout: { span: "full" },
      }),
    );
  for (const id of room.lights) light.push(tile({ entity: id }));
  if (!room.light && room.lights.length > 1)
    light.push(...switchTiles(room.lights, st(hass, "all_on"), st(hass, "all_off")));
  light.push(...sceneTiles(room));
  if (light.length) cards.push(heading(st(hass, "light"), "mdi:lightbulb-group"), layout(3, light));

  // shading: each cover, and all of them at once
  if (room.covers.length) {
    const covers = room.covers.map((id) => tile({ entity: id }));
    if (room.covers.length > 1) {
      const target = { entity_id: room.covers };
      covers.push(
        tile({
          name: st(hass, "all_shades"),
          icon: "mdi:window-shutter",
          control: {
            type: "buttons",
            options: [
              { icon: "mdi:arrow-up", tap_action: action("cover.open_cover", target) },
              { icon: "mdi:stop", tap_action: action("cover.stop_cover", target) },
              { icon: "mdi:arrow-down", tap_action: action("cover.close_cover", target) },
            ],
          },
          view_layout: { span: "full" },
        }),
      );
    }
    // one a line: a cover's buttons leave no room for a name beside another cover
    cards.push(heading(st(hass, "shading"), "mdi:window-shutter"), layout(1, covers));
  }

  // heating: the climate with its target, and the way back to its schedule
  const off = overridden(room);
  const resume = resumeAction(room);
  if (room.climate) {
    const step = Number(hass.states[room.climate]?.attributes?.target_temp_step ?? 0.5);
    cards.push(
      heading(st(hass, "heating"), "mdi:radiator"),
      layout(1, [
        tile({
          entity: room.climate,
          control: { type: "stepper", attribute: "temperature", step },
        }),
        // back to the schedule, while the heating is off it
        ...(off && resume
          ? [
              tile({
                name: st(hass, "resume"),
                icon: "mdi:calendar-sync",
                color: "amber",
                tap_action: resume,
                visibility: [off],
              }),
            ]
          : []),
      ]),
    );
  }

  // the room's other devices
  if (room.others.length)
    cards.push(heading(st(hass, "more"), "mdi:dots-horizontal"), {
      type: "custom:tile-group-card-pro",
      layout: "list",
      // (one that cannot be reached is left out while it cannot)
      tiles: room.others.map((entity) => ({
        entity,
        visibility: [{ condition: "state", entity, state_not: "unavailable" }],
      })),
      grid_options: { columns: "full" },
    });

  return {
    type: "custom:popup-card-pro",
    hash: room.area.id,
    title: room.name,
    icon: room.icon,
    badges: roomBadges(hass, room),
    cards,
  };
};
