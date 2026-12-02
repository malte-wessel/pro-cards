// The covers view's cards: per floor a heading that moves the floor's covers, a poster per room
// drawing its cover at its position (several moved as one), and a pop-up per room (each cover with
// its slider, its slats, all at once, the room's windows); outside the rooms the awnings, and the
// gates and garage doors, which nothing moves with others.
import type { CardConfigBase } from "../shared/ha.ts";
import type { FloorInfo, HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import { outsideCovers, type Room } from "../shared/strategy/room.ts";
import { action, heading, layout, open, tile } from "./room.ts";
import { st } from "./strings.ts";

type Config = CardConfigBase;

// a room's covers that shade it (an awning goes outside)
export const roomShades = (hass: StrategyHass, room: Room): string[] =>
  room.covers.filter((id) => hass.states[id]?.attributes?.device_class !== "awning");

export const hasShades = (hass: StrategyHass, room: Room) => roomShades(hass, room).length > 0;

const MOVES = [
  ["open_cover", "mdi:arrow-up"],
  ["stop_cover", "mdi:stop"],
  ["close_cover", "mdi:arrow-down"],
] as const;

// up, stop and down for several covers at once
export const moveButtons = (ids: readonly string[]): Config[] =>
  MOVES.map(([service, icon]) => ({
    icon,
    tap_action: action(`cover.${service}`, { entity_id: [...ids] }),
  }));

// a room's poster: its cover drawn at its position with its own buttons; several covers drawn by
// the first, how many are open, and buttons that move them all
export const coverPoster = (hass: StrategyHass, room: Room): Config => {
  const shades = roomShades(hass, room);
  const several = shades.length > 1;
  return {
    type: "custom:poster-card-pro",
    entity: shades[0],
    name: room.name,
    icon: room.icon,
    status: false,
    ...(several && {
      value: { count: shades, state: "open" },
      unit: st(hass, "of_open").replace("{n}", String(shades.length)),
      control: { type: "buttons", options: moveButtons(shades) },
    }),
    tap_action: open(room),
  };
};

export const coverPopup = (hass: StrategyHass, room: Room): Config => {
  const shades = roomShades(hass, room);
  const tiles: Config[] = [];
  for (const entity of shades) {
    tiles.push(tile({ entity, control: { type: "slider", position: "block" } }));
    // its slats, where it has them
    if (hass.states[entity]?.attributes?.current_tilt_position !== undefined)
      tiles.push(
        tile({
          entity,
          icon: "mdi:blinds-horizontal",
          control: { type: "slider", attribute: "current_tilt_position", position: "block" },
        }),
      );
  }
  if (shades.length > 1)
    tiles.push(
      tile({
        name: st(hass, "all_shades"),
        icon: "mdi:window-shutter",
        control: { type: "buttons", options: moveButtons(shades) },
      }),
    );
  const cards: Config[] = [heading(st(hass, "covers"), "mdi:window-shutter"), layout(1, tiles)];
  if (room.windows.length)
    cards.push(heading(st(hass, "windows"), "mdi:window-open-variant"), {
      type: "custom:tile-group-card-pro",
      layout: "list",
      tiles: room.windows,
      grid_options: { columns: "full" },
    });
  return {
    type: "custom:popup-card-pro",
    hash: room.area.id,
    title: room.name,
    icon: room.icon,
    cards,
  };
};

const posters = (cards: Config[]): Config => ({
  type: "custom:layout-card-pro",
  columns: 2,
  breakpoints: { "2": { columns: 4, min_column_width: 240 } },
  grid_options: { columns: "full" },
  cards,
});

// a floor's covers (null: the rooms without a floor): its heading with up and down for the
// floor, the posters, the pop-ups
export const coversSection = (index: HomeIndex, floor: FloorInfo | null, rooms: Room[]): Config => {
  const { hass } = index;
  const shaded = rooms.filter((room) => hasShades(hass, room));
  if (!shaded.length) return { type: "grid", cards: [], disabled: true };
  const all = shaded.flatMap((room) => roomShades(hass, room));
  return {
    type: "grid",
    cards: [
      {
        type: "custom:heading-card-pro",
        title: floor?.name ?? st(hass, "other_rooms"),
        ...(floor?.icon && { icon: floor.icon }),
        // (a heading's badge says what it does: up and down, the posters stop)
        badges: [
          {
            value: st(hass, "all_up"),
            icon: "mdi:arrow-up",
            tap_action: action("cover.open_cover", { entity_id: all }),
          },
          {
            value: st(hass, "all_down"),
            icon: "mdi:arrow-down",
            tap_action: action("cover.close_cover", { entity_id: all }),
          },
        ],
        grid_options: { columns: "full" },
      },
      posters(shaded.map((room) => coverPoster(hass, room))),
      ...shaded.map((room) => coverPopup(hass, room)),
    ],
  };
};

// outside: the awnings with their own buttons, the gates and garage doors without any (a tap
// opens their dialog)
export const outsideSection = (index: HomeIndex): Config => {
  const { hass } = index;
  const { awnings, gates } = outsideCovers(index);
  if (!awnings.length && !gates.length) return { type: "grid", cards: [], disabled: true };
  return {
    type: "grid",
    cards: [
      {
        type: "custom:heading-card-pro",
        title: st(hass, "outside"),
        icon: "mdi:home-export-outline",
        grid_options: { columns: "full" },
      },
      posters([
        ...awnings.map((entity) => ({
          type: "custom:poster-card-pro",
          entity,
          status: false,
          tap_action: { action: "more-info" },
        })),
        ...gates.map((entity) => ({
          type: "custom:poster-card-pro",
          entity,
          // (nor does its icon open it)
          icon: { tap_action: { action: "more-info" } },
          control: false,
          tap_action: { action: "more-info" },
        })),
      ]),
    ],
  };
};
