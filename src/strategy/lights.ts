// The lights view's cards: per floor a heading that switches the floor's lights, a light poster per
// room (its switch and brightness, the scene that runs) and a light pop-up per room (the room
// light, each of its lamps, the other lights, the scenes).
import type { CardConfigBase } from "../shared/ha.ts";
import type { FloorInfo, HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import type { Room } from "../shared/strategy/room.ts";
import { action, heading, layout, open, sceneTiles, tile } from "./room.ts";
import { st } from "./strings.ts";
import { switchBadges, switchButtons, switchTiles } from "./switch.ts";

type Config = CardConfigBase;

// what switches a room's lights: its room light, else its lights; and the lights beside it
export const roomLights = (room: Room): string[] =>
  room.light ? [room.light, ...room.lights] : room.lights;

// a room's lamps one by one: the room light's own, then the others (the room light itself where it
// says none)
export const roomLamps = (room: Room): string[] => [
  ...(room.light ? (room.members.length ? room.members : [room.light]) : []),
  ...room.lights,
];

// whether a room shows in the lights view: it has a light
export const hasLights = (room: Room) => roomLights(room).length > 0;

// a room's light poster: the room light with its own switch and brightness, or its scenes as
// buttons (`light_control: scenes`, the one that runs lit); several lights without a group
// switched as one; the scene that runs as a badge. A tap opens the light pop-up
export const lightPoster = (hass: StrategyHass, room: Room): Config => {
  const several = !room.light && room.lights.length > 1;
  const scenes: Config[] =
    room.lightControl === "scenes"
      ? room.scenes.map((scene) => {
          const option = room.sceneOptions[scene];
          const look = room.sceneLooks[scene] ?? {};
          return {
            entity: scene,
            name: [{ type: "entity" }],
            show_name: room.sceneNames,
            ...(look.icon && { icon: look.icon }),
            ...(option &&
              room.activeScene && {
                rules: [
                  {
                    entity: room.activeScene,
                    state: option,
                    color: look.color ?? "amber",
                    active: true,
                  },
                ],
              }),
            tap_action: action("scene.turn_on", { entity_id: scene }),
          };
        })
      : [];
  const options = [...(several ? switchButtons(room.lights) : []), ...scenes];
  return {
    type: "custom:poster-card-pro",
    ...(room.light
      ? { entity: room.light }
      : room.lights.length === 1 && { entity: room.lights[0] }),
    name: room.name,
    // (a tap on the icon switches the light)
    icon: several ? room.icon : { name: room.icon, tap_action: { action: "toggle" } },
    status: false,
    ...(several && { show_value: false }),
    ...(options.length && {
      control: { type: "buttons", position: "block", variant: "tinted", options },
    }),
    // the scene that runs (Hue)
    badges: room.activeScene
      ? [
          {
            entity: room.activeScene,
            icon: "mdi:palette",
            color: "amber",
            style: "soft",
            visibility: [
              {
                condition: "state",
                entity: room.activeScene,
                state_not: ["unknown", "unavailable"],
              },
            ],
          },
        ]
      : [],
    tap_action: open(room),
  };
};

export const lightPopup = (hass: StrategyHass, room: Room): Config => {
  const cards: Config[] = [];
  // the room light, or its lights switched as one
  cards.push(heading(st(hass, "light"), "mdi:lightbulb-group"));
  if (room.light)
    cards.push(
      tile({
        entity: room.light,
        control: { type: "slider", position: "block" },
        grid_options: { columns: "full" },
      }),
    );
  else if (room.lights.length > 1)
    cards.push(
      ...switchTiles(room.lights, st(hass, "all_on"), st(hass, "all_off")).map((t) => ({
        ...t,
        grid_options: { columns: "full" as const },
      })),
    );
  // each lamp, dimmed on its own
  const lamps = roomLamps(room).filter((id) => id !== room.light);
  if (lamps.length)
    cards.push(
      heading(st(hass, "lamps"), "mdi:lightbulb-multiple"),
      layout(
        2,
        lamps.map((entity) => tile({ entity, control: { type: "slider", position: "block" } })),
      ),
    );
  const scenes = sceneTiles(room);
  if (scenes.length) cards.push(heading(st(hass, "scenes"), "mdi:palette"), layout(3, scenes));
  return {
    type: "custom:popup-card-pro",
    hash: room.area.id,
    title: room.name,
    icon: room.icon,
    cards,
  };
};

// a floor's lights (null: the rooms without a floor): its heading with the floor's switch, the
// light posters, the light pop-ups
export const lightsSection = (index: HomeIndex, floor: FloorInfo | null, rooms: Room[]): Config => {
  const { hass } = index;
  const lit = rooms.filter(hasLights);
  if (!lit.length) return { type: "grid", cards: [], disabled: true };
  const all = lit.flatMap(roomLights);
  return {
    type: "grid",
    cards: [
      {
        type: "custom:heading-card-pro",
        title: floor?.name ?? st(hass, "other_rooms"),
        ...(floor?.icon && { icon: floor.icon }),
        badges: switchBadges(all, st(hass, "all_on"), st(hass, "all_off")),
        grid_options: { columns: "full" },
      },
      {
        type: "custom:layout-card-pro",
        columns: 2,
        breakpoints: { "2": { columns: 4, min_column_width: 240 } },
        grid_options: { columns: "full" },
        cards: lit.map((room) => lightPoster(hass, room)),
      },
      ...lit.map((room) => lightPopup(hass, room)),
    ],
  };
};
