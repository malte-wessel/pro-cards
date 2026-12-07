// The sections the strategy writes: the header (people, the occupied rooms, open windows, rooms
// heating) and a floor's rooms (the floor's heading, its room posters, their pop-ups).
import type { CardConfigBase } from "../shared/ha.ts";
import type { FloorInfo, HomeIndex } from "../shared/strategy/index.ts";
import { outsideCovers, type Room } from "../shared/strategy/room.ts";
import { healthOf, securityOf } from "../shared/strategy/security.ts";
import { roomShades, upDownBadges } from "./covers.ts";
import { hasLights, roomLights } from "./lights.ts";
import { roomPopup, roomPoster } from "./room.ts";
import { roomBand, type RoomBand } from "./compile.ts";
import { ACTIVITY_HASH, activityPopup, insecure, trackedPeople, watchedOf } from "./security.ts";
import { st } from "./strings.ts";
import { anyLightOn, switchBadges } from "./switch.ts";
import { outdoorBadges } from "./weather.ts";

type Config = CardConfigBase;

const anyOf = (conditions: Config[]) =>
  conditions.length === 1 ? conditions : [{ condition: "or", conditions }];

export const HEADER_GROUPS = [
  "people",
  "rooms",
  "windows",
  "heating",
  "lights_on",
  "rooms_lit",
  "rooms_heating",
  "covers_open",
  "covers_moving",
  "awnings",
  "alarms",
  "alarm_panels",
  "not_secure",
  "secure",
  "detector_care",
  "activity",
  "lights_switch",
  "covers_up_down",
  "outdoor",
] as const;
export type HeaderGroup = (typeof HEADER_GROUPS)[number];
// the header's badges as written: a group's name, or a badge of one's own
export type HeaderBadge = HeaderGroup | Config;
export const DEFAULT_HEADER: readonly HeaderBadge[] = ["people", "rooms", "windows", "heating"];
export const DEFAULT_LIGHTS_HEADER: readonly HeaderBadge[] = ["lights_on", "rooms_lit"];
export const DEFAULT_COVERS_HEADER: readonly HeaderBadge[] = [
  "covers_open",
  "covers_moving",
  "awnings",
];
export const DEFAULT_SECURITY_HEADER: readonly HeaderBadge[] = [
  "alarms",
  "alarm_panels",
  "not_secure",
  "secure",
];
export const DEFAULT_CLIMATE_HEADER: readonly HeaderBadge[] = [
  "heating",
  "rooms_heating",
  "windows",
];

export const headerSection = (
  index: HomeIndex,
  rooms: Room[],
  spec: readonly HeaderBadge[] = DEFAULT_HEADER,
): Config => {
  const { hass } = index;
  const groups: Record<HeaderGroup, () => Config[]> = {
    // people: not the ones hidden in Home Assistant, nor the ones without a tracker (users only
    // for automations, a dashboard's account: they are never home nor away)
    people: () =>
      trackedPeople(hass).map((id) => ({
        entity: id,
        icon: { type: "image" },
        show_name: true,
        rules: [{ state: "home", color: "green" }],
      })),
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
    // how many rooms have their lights on, while any has; a tap turns them all off
    lights_on: () => {
      const lights = rooms.filter(hasLights).flatMap(roomLights);
      return lights.length
        ? [
            {
              name: st(hass, "lights_on"),
              show_name: true,
              icon: "mdi:lightbulb-group",
              color: "amber",
              value: { count: rooms.filter(hasLights).map((r) => roomLights(r)[0]) },
              visibility: [anyLightOn(lights)],
              tap_action: {
                action: "perform-action",
                perform_action: "light.turn_off",
                target: { entity_id: lights },
              },
            },
          ]
        : [];
    },
    // each room while a light in it is on
    rooms_lit: () =>
      rooms.filter(hasLights).map((room) => ({
        entity: roomLights(room)[0],
        name: room.name,
        icon: room.icon,
        show_name: true,
        show_value: false,
        color: "amber",
        visibility: [anyLightOn(roomLights(room))],
        tap_action: { action: "navigate", navigation_path: `#${room.area.id}` },
      })),
    // each room while it heats, with its target; a tap opens its pop-up
    rooms_heating: () =>
      rooms
        .filter((room) => room.climate)
        .map((room) => ({
          entity: room.climate,
          name: room.name,
          icon: room.icon,
          show_name: true,
          attribute: "temperature",
          decimals: 1,
          color: "deep-orange",
          visibility: [
            {
              condition: "state",
              entity: room.climate,
              attribute: "hvac_action",
              state: "heating",
            },
          ],
          tap_action: { action: "navigate", navigation_path: `#${room.area.id}` },
        })),
    // how many of the rooms' covers are open, while any is
    covers_open: () => {
      const shades = rooms.flatMap((room) => roomShades(hass, room));
      return shades.length
        ? [
            {
              name: st(hass, "covers_open"),
              show_name: true,
              icon: "mdi:window-shutter-open",
              color: "purple",
              value: { count: shades, state: "open" },
              visibility: anyOf(
                shades.map((entity) => ({ condition: "state", entity, state: "open" })),
              ),
            },
          ]
        : [];
    },
    // while any cover moves
    covers_moving: () => {
      const shades = rooms.flatMap((room) => roomShades(hass, room));
      return shades.length
        ? [
            {
              value: st(hass, "moving"),
              icon: "mdi:swap-vertical",
              color: "purple",
              visibility: anyOf(
                shades.map((entity) => ({
                  condition: "state",
                  entity,
                  state: ["opening", "closing"],
                })),
              ),
            },
          ]
        : [];
    },
    // each awning while it is out
    awnings: () =>
      outsideCovers(index).awnings.map((entity) => ({
        entity,
        show_name: true,
        icon: "mdi:awning-outline",
        color: "purple",
        visibility: [{ condition: "state", entity, state_not: ["closed", "unavailable"] }],
        tap_action: { action: "more-info" },
      })),
    // each detector while it alerts (smoke, gas, a leak …)
    alarms: () =>
      securityOf(index).detectors.map((entity) => ({
        entity,
        show_name: true,
        color: "red",
        visibility: [{ condition: "state", entity, state: "on" }],
        tap_action: { action: "more-info" },
      })),
    // each alarm panel, armed or not
    alarm_panels: () =>
      securityOf(index).panels.map((entity) => ({
        entity,
        show_name: true,
        tap_action: { action: "more-info" },
      })),
    // how many doors, windows, gates and locks are open, while any is
    not_secure: () => {
      const watched = watchedOf(index);
      return watched.length
        ? [
            {
              name: st(hass, "windows_open"),
              show_name: true,
              icon: "mdi:shield-alert-outline",
              color: "orange",
              value: { count: watched },
              visibility: anyOf(watched.map(insecure)),
            },
          ]
        : [];
    },
    // while every door, window and gate is shut and every lock locked
    secure: () => {
      const watched = watchedOf(index);
      return watched.length
        ? [
            {
              value: st(hass, "all_secure"),
              icon: "mdi:shield-check-outline",
              color: "green",
              visibility: [
                {
                  condition: "not",
                  conditions: [{ condition: "or", conditions: watched.map(insecure) }],
                },
              ],
            },
          ]
        : [];
    },
    // a detector's low battery or fault, while it says so
    detector_care: () =>
      securityOf(index)
        .detectors.flatMap((d) => healthOf(index, d))
        .map((entity) => ({
          entity,
          show_name: true,
          color: "amber",
          visibility: [{ condition: "state", entity, state: "on" }],
          tap_action: { action: "more-info" },
        })),
    // the house's lights on and off, where the floors show no heading to do it
    lights_switch: () => {
      const lights = rooms.filter(hasLights).flatMap(roomLights);
      return lights.length ? switchBadges(lights, st(hass, "all_on"), st(hass, "all_off")) : [];
    },
    // the house's covers up and down, where the floors show no heading to do it
    covers_up_down: () => {
      const shades = rooms.flatMap((room) => roomShades(hass, room));
      return shades.length ? upDownBadges(hass, shades) : [];
    },
    // the outside now: the temperature, the wind, today's rain
    outdoor: () => outdoorBadges(index),
    // the last day's activity: its pop-up (written below)
    activity: () =>
      activity
        ? [
            {
              value: st(hass, "activity"),
              icon: "mdi:history",
              tap_action: { action: "navigate", navigation_path: `#${ACTIVITY_HASH}` },
            },
          ]
        : [],
  };
  const activity = spec.includes("activity") ? activityPopup(index) : null;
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
      ...(activity ? [activity] : []),
    ],
  };
};

// a floor's rooms (null: the rooms without a floor; all of them where the view does not split them
// by floor): its heading, the posters, the pop-ups
export const roomsSection = (
  index: HomeIndex,
  floor: FloorInfo | null,
  rooms: Room[],
  band: RoomBand,
): Config =>
  roomBand(
    band,
    {
      type: "custom:heading-card-pro",
      title: floor?.name ?? st(index.hass, "other_rooms"),
      ...(floor?.icon && { icon: floor.icon }),
      grid_options: { columns: "full" },
    },
    rooms.map((room) => roomPoster(index.hass, room)),
    rooms.map((room) => roomPopup(index.hass, room)),
  );
