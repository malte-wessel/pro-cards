// The climate view's cards: per floor a climate poster per room (its temperature, glowing while it
// heats, the heating's power over the last day where it says it, off its schedule, paused, a window
// open) and a climate pop-up per room (the heating, the room's windows, its temperature over the
// last day).
import type { CardConfigBase } from "../shared/ha.ts";
import type { FloorInfo, HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import type { Room } from "../shared/strategy/room.ts";
import { heading, layout, open, overridden, resumeAction, roomBadges, tile } from "./room.ts";
import { st } from "./strings.ts";

type Config = CardConfigBase;

// whether a room shows in the climate view: it has a climate
export const hasClimate = (room: Room) => !!room.climate;

export const climatePoster = (hass: StrategyHass, room: Room): Config => {
  const climate = room.climate as string;
  return {
    type: "custom:poster-card-pro",
    entity: climate,
    name: room.name,
    // (the heating's power as a ring around the icon)
    icon: room.heatingPower ? { name: room.icon, ring: room.heatingPower } : room.icon,
    decimals: 1,
    status: false,
    control: false,
    // the heating's power over the last day
    ...(room.heatingPower && {
      visual: { type: "columns", src: room.heatingPower, hours: 24, bucket: 30, min: 0, max: 100 },
    }),
    rules: [{ attribute: "hvac_action", state: "off", color: "grey" }],
    badges: roomBadges(hass, room, ["windows", "schedule"]),
    tap_action: open(room),
  };
};

export const climatePopup = (hass: StrategyHass, room: Room): Config => {
  const climate = room.climate as string;
  const step = Number(hass.states[climate]?.attributes?.target_temp_step ?? 0.5);
  const off = overridden(room);
  const resume = resumeAction(room);
  const cards: Config[] = [
    heading(st(hass, "heating"), "mdi:radiator"),
    layout(1, [
      tile({
        entity: climate,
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
  ];
  if (room.windows.length)
    cards.push(heading(st(hass, "windows"), "mdi:window-open-variant"), {
      type: "custom:tile-group-card-pro",
      layout: "list",
      tiles: room.windows,
      grid_options: { columns: "full" },
    });
  if (room.temperatureSensors.length)
    cards.push(heading(st(hass, "history"), "mdi:chart-line"), {
      type: "custom:multi-trend-card-pro",
      title: st(hass, "temperature"),
      icon: "mdi:thermometer",
      hours: 24,
      // each line by its device (Thermostat Garten, not Thermostat Garten Temperatur)
      entities: room.temperatureSensors.map((entity) =>
        hass.entities?.[entity]?.device_id ? { entity, name: [{ type: "device" }] } : entity,
      ),
      grid_options: { columns: "full" },
    });
  return {
    type: "custom:popup-card-pro",
    hash: room.area.id,
    title: room.name,
    icon: room.icon,
    badges: roomBadges(hass, room, ["windows", "schedule", "heating"]),
    cards,
  };
};

// a floor's rooms with heating (null: the rooms without a floor): its heading, the climate
// posters, the climate pop-ups
export const climateSection = (
  index: HomeIndex,
  floor: FloorInfo | null,
  rooms: Room[],
): Config => {
  const { hass } = index;
  const heated = rooms.filter(hasClimate);
  if (!heated.length) return { type: "grid", cards: [], disabled: true };
  return {
    type: "grid",
    cards: [
      {
        type: "custom:heading-card-pro",
        title: floor?.name ?? st(hass, "other_rooms"),
        ...(floor?.icon && { icon: floor.icon }),
        grid_options: { columns: "full" },
      },
      {
        type: "custom:layout-card-pro",
        columns: 2,
        breakpoints: { "2": { columns: 4, min_column_width: 240 } },
        grid_options: { columns: "full" },
        cards: heated.map((room) => climatePoster(hass, room)),
      },
      ...heated.map((room) => climatePopup(hass, room)),
    ],
  };
};
