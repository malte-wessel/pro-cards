// The sections the strategy writes: the header (people, the occupied rooms, open windows, rooms
// heating) and a floor's rooms (the floor's heading, its room posters, their pop-ups).
import type { CardConfigBase } from "../shared/ha.ts";
import type { FloorInfo, HomeIndex } from "../shared/strategy/index.ts";
import type { Room } from "../shared/strategy/room.ts";
import { roomPopup, roomPoster } from "./room.ts";
import { st } from "./strings.ts";

type Config = CardConfigBase;

const anyOf = (conditions: Config[]) =>
  conditions.length === 1 ? conditions : [{ condition: "or", conditions }];

export const HEADER_GROUPS = ["people", "rooms", "windows", "heating"] as const;
export type HeaderGroup = (typeof HEADER_GROUPS)[number];
// the header's badges as written: a group's name, or a badge of one's own
export type HeaderBadge = HeaderGroup | Config;
export const DEFAULT_HEADER: readonly HeaderBadge[] = HEADER_GROUPS;

export const headerSection = (
  index: HomeIndex,
  rooms: Room[],
  spec: readonly HeaderBadge[] = DEFAULT_HEADER,
): Config => {
  const { hass } = index;
  const groups: Record<HeaderGroup, () => Config[]> = {
    // people: not the ones hidden in Home Assistant, nor the ones without a tracker (users only
    // for automations, a dashboard's account: they are never home nor away)
    people: () => {
      const tracked = (id: string) => {
        const trackers = hass.states[id]?.attributes?.device_trackers;
        return !Array.isArray(trackers) || trackers.length > 0;
      };
      return Object.keys(hass.states)
        .filter((id) => id.startsWith("person.") && !hass.entities?.[id]?.hidden && tracked(id))
        .sort()
        .map((id) => ({
          entity: id,
          icon: { type: "image" },
          show_name: true,
          rules: [{ state: "home", color: "green" }],
        }));
    },
    // each room while someone is in it
    rooms: () =>
      rooms
        .filter((room) => room.presence.length)
        .map((room) => ({
          entity: room.presence[0],
          name: room.name,
          icon: room.icon,
          show_name: true,
          show_value: false,
          color: "amber",
          visibility: anyOf(
            room.presence.map((entity) => ({ condition: "state", entity, state: "on" })),
          ),
          tap_action: { action: "navigate", navigation_path: `#${room.area.id}` },
        })),
    // how many windows are open, while any is
    windows: () => {
      const windows = rooms.flatMap((room) => room.windows);
      return windows.length
        ? [
            {
              name: st(hass, "windows_open"),
              show_name: true,
              icon: "mdi:window-open-variant",
              color: "blue",
              value: { count: windows },
              visibility: anyOf(
                windows.map((entity) => ({ condition: "state", entity, state: "on" })),
              ),
            },
          ]
        : [];
    },
    // how many rooms heat right now
    heating: () => {
      const climates = rooms.flatMap((room) => (room.climate ? [room.climate] : []));
      return climates.length
        ? [
            {
              name: st(hass, "rooms_heating"),
              show_name: true,
              icon: "mdi:radiator",
              color: "deep-orange",
              value: { count: climates, attribute: "hvac_action", state: "heating" },
              visibility: anyOf(
                climates.map((entity) => ({
                  condition: "state",
                  entity,
                  attribute: "hvac_action",
                  state: "heating",
                })),
              ),
            },
          ]
        : [];
    },
  };
  const badges = spec.flatMap((b) => (typeof b === "string" ? groups[b]() : [b]));
  return {
    type: "grid",
    cards: [
      {
        type: "custom:heading-card-pro",
        badges,
        badge_position: "inline",
        badge_size: "l",
        grid_options: { columns: "full" },
      },
    ],
  };
};

// a floor's rooms (null: the rooms without a floor): its heading, the posters, the pop-ups
export const roomsSection = (index: HomeIndex, floor: FloorInfo | null, rooms: Room[]): Config => {
  const { hass } = index;
  if (!rooms.length) return { type: "grid", cards: [], disabled: true };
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
        cards: rooms.map((room) => roomPoster(hass, room)),
      },
      ...rooms.map((room) => roomPopup(hass, room)),
    ],
  };
};
