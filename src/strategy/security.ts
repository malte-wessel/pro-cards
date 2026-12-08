// The security view's slots (LAYOUT.md), short enough to take in at a glance: the alarm panels
// (armed or not, red while triggered, their modes as buttons) and the cameras as bands of posters
// across the view, then columns: the last day's activity beside the windows and doors by room (how
// many are open; a tap opens the room's pop-up), the detectors, of which only those that need care
// show (an alarm, a low battery, a fault, gone) with one tile saying all is well otherwise, and the
// ways in (locks, gates, garage doors) with their controls.
import type { CardConfigBase } from "../shared/ha.ts";
import type { HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import { roomsOf, type Room } from "../shared/strategy/room.ts";
import { hasOpenings, healthOf, onlyDetector, securityOf } from "../shared/strategy/security.ts";
import {
  bandSection,
  columnsSection,
  countsOf,
  planOf,
  topicSection,
  type Aside,
  type Topic,
} from "./compile.ts";
import { heading, open } from "./room.ts";
import { st } from "./strings.ts";

type Config = CardConfigBase;

const MORE_INFO = { action: "more-info" };
export const ACTIVITY_HASH = "activity";
const DETECTORS_HASH = "detectors";

const anyOf = (conditions: Config[]): Config =>
  conditions.length === 1 ? conditions[0] : { condition: "or", conditions };

// while an entity is not secure: a door or window open, a gate open or moving, a lock not locked
export const insecure = (entity: string): Config => {
  const domain = entity.split(".")[0];
  if (domain === "lock")
    return {
      condition: "state",
      entity,
      state_not: ["locked", "locking", "unavailable", "unknown"],
    };
  if (domain === "cover")
    return { condition: "state", entity, state: ["open", "opening", "closing"] };
  return { condition: "state", entity, state: "on" };
};

// the rooms with a door or a window
const openingRooms = (index: HomeIndex) => roomsOf(index, () => true, hasOpenings);

// every door, window, gate and lock the view watches
export const watchedOf = (index: HomeIndex) => {
  const { unplaced, gates, locks } = securityOf(index);
  return [...openingRooms(index).flatMap((room) => room.windows), ...unplaced, ...gates, ...locks];
};

const sectionHeading = (title: string, icon: string): Config => ({
  type: "custom:heading-card-pro",
  title,
  icon,
  grid_options: { columns: "full" },
});

const list = (tiles: Config[], header?: { title: string; icon?: string | null }): Config => ({
  type: "custom:tile-group-card-pro",
  layout: "list",
  ...(header && { title: header.title, ...(header.icon && { icon: header.icon }) }),
  tiles,
  grid_options: { columns: "full" },
});

// how tall a piece is, in the sections view's rows (56 px): a heading one, a list one a line, its
// title one more and its padding half of one; the logbook is Home Assistant's at a fixed 385 px
// outside a sections grid
const HEADING_ROWS = 1;
const listRows = (lines: number, titled: boolean) => (titled ? 1 : 0) + lines + 0.5;
const LOG_ROWS = HEADING_ROWS + 7;
// a room's line: its window or door, or how many of them are open; blue while one is
const roomTile = (hass: StrategyHass, room: Room): Config => {
  const several = room.windows.length > 1;
  return {
    entity: room.windows[0],
    name: room.name,
    icon: room.icon,
    status: false,
    ...(several
      ? {
          value: { count: room.windows },
          unit: st(hass, "of_open").replace("{n}", String(room.windows.length)),
          rules: [{ above: 1, color: "blue" }],
        }
      : { rules: [{ state: "on", color: "blue" }] }),
    control: false,
    tap_action: open(room),
  };
};

// a room's pop-up: each of its windows and doors, its locks and gates
const roomPopup = (hass: StrategyHass, room: Room): Config => {
  const cards: Config[] = [
    heading(st(hass, "openings"), "mdi:window-open-variant"),
    list(room.windows.map((entity) => ({ entity }))),
  ];
  const access = [...room.locks, ...room.gates];
  if (access.length)
    cards.push(heading(st(hass, "access"), "mdi:lock"), list(access.map((entity) => ({ entity }))));
  return {
    type: "custom:popup-card-pro",
    hash: room.area.id,
    title: room.name,
    icon: room.icon,
    cards,
  };
};

// the windows and doors: a list per floor (the rooms without a floor, then those in no area, last),
// each a block; the heading goes with the first, so it never stands alone at a column's end
const openingsPart = (index: HomeIndex): Topic => {
  const { hass } = index;
  const rooms = openingRooms(index);
  const { unplaced } = securityOf(index);
  const groups: { title: string; icon?: string | null; tiles: Config[] }[] = [
    ...index.floors.map((floor) => ({
      title: floor.name,
      icon: floor.icon,
      tiles: rooms.filter((r) => r.area.floor === floor.id).map((r) => roomTile(hass, r)),
    })),
    {
      title: st(hass, "other_rooms"),
      tiles: rooms.filter((r) => !r.area.floor).map((r) => roomTile(hass, r)),
    },
    { title: st(hass, "other_devices"), tiles: unplaced.map((entity) => ({ entity })) },
  ].filter((g) => g.tiles.length);
  // (a floor's name only where there is more than one list)
  const titled = groups.length > 1;
  return {
    pieces: groups.map((g, i) => ({
      rows: (i === 0 ? HEADING_ROWS : 0) + listRows(g.tiles.length, titled),
      cards: [
        ...(i === 0 ? [sectionHeading(st(hass, "openings"), "mdi:window-open-variant")] : []),
        list(g.tiles, titled ? g : undefined),
      ],
    })),
    popups: rooms.map((room) => roomPopup(hass, room)),
  };
};
export const openingsSection = (index: HomeIndex): Config => topicSection(openingsPart(index));

// the ways in: the locks, gates and garage doors, each with its controls (the alarm panels are
// posters in the row at the top)
const accessPart = (index: HomeIndex): Topic => {
  const { hass } = index;
  const { locks, gates } = securityOf(index);
  const all = [...locks, ...gates];
  if (!all.length) return { pieces: [], popups: [] };
  return {
    pieces: [
      {
        rows: HEADING_ROWS + listRows(all.length, false),
        cards: [
          sectionHeading(st(hass, "access"), locks.length ? "mdi:lock" : "mdi:garage-variant"),
          list(all.map((entity) => ({ entity }))),
        ],
      },
    ],
    popups: [],
  };
};
export const accessSection = (index: HomeIndex): Config => topicSection(accessPart(index));

// a detector's line, its battery and faults as badges while they say so
const detectorTile = (index: HomeIndex, entity: string, detectors: string[]): Config => ({
  entity,
  // (the device's name where it is its only detector: Smoke detector Kitchen, not Smoke detector
  // Kitchen Smoke)
  ...(onlyDetector(index, entity, detectors) && { name: [{ type: "device" }] }),
  badges: healthOf(index, entity).map((id) => ({
    entity: id,
    color: "amber",
    style: "soft",
    visibility: [{ condition: "state", entity: id, state: "on" }],
  })),
  tap_action: MORE_INFO,
});

// while a detector needs care: it alerts, it is gone, its battery is low, it has a fault
const needsCare = (index: HomeIndex, entity: string): Config =>
  anyOf([
    { condition: "state", entity, state: ["on", "unavailable"] },
    ...healthOf(index, entity).map((id) => ({ condition: "state", entity: id, state: "on" })),
  ]);

// the detectors that need care; while none does, one line saying all are fine, which opens them
// all (planned as one line: the house is fine most of the time)
const detectorsPart = (index: HomeIndex): Topic => {
  const { hass } = index;
  const { detectors } = securityOf(index);
  if (!detectors.length) return { pieces: [], popups: [] };
  const care = detectors.map((d) => needsCare(index, d));
  return {
    pieces: [
      {
        rows: HEADING_ROWS + listRows(1, false),
        cards: [
          sectionHeading(st(hass, "detectors"), "mdi:smoke-detector-variant"),
          list([
            {
              name: st(hass, "detectors_ok").replace("{n}", String(detectors.length)),
              icon: "mdi:shield-check-outline",
              color: "green",
              control: false,
              visibility: [{ condition: "not", conditions: [anyOf(care)] }],
              tap_action: { action: "navigate", navigation_path: `#${DETECTORS_HASH}` },
            },
            ...detectors.map((d, i) => ({
              ...detectorTile(index, d, detectors),
              visibility: [care[i]],
            })),
          ]),
        ],
      },
    ],
    popups: [
      {
        type: "custom:popup-card-pro",
        hash: DETECTORS_HASH,
        title: st(hass, "detectors"),
        icon: "mdi:smoke-detector-variant",
        cards: [list(detectors.map((d) => detectorTile(index, d, detectors)))],
      },
    ],
  };
};
export const detectorsSection = (index: HomeIndex): Config => topicSection(detectorsPart(index));

// the view's topics in reading order and its aside, and the counts its bands take from them
const topicsOf = (index: HomeIndex) => [
  openingsPart(index),
  detectorsPart(index),
  accessPart(index),
];
const countsOfView = (index: HomeIndex) => {
  const { panels, cameras } = securityOf(index);
  return countsOf(
    planOf(topicsOf(index), logAside(index)),
    Math.max(panels.length, cameras.length),
  );
};

// the alarm panels, a band: armed or not is the view's headline; each with its modes as buttons
// (armed away, home … and disarmed; one that wants a code opens Home Assistant's dialog), red
// while triggered
export const alarmSection = (index: HomeIndex): Config => {
  const { panels } = securityOf(index);
  return bandSection({
    heading: sectionHeading(st(index.hass, "alarm"), "mdi:shield-home"),
    posters: panels.map((entity) => ({
      type: "custom:poster-card-pro",
      entity,
      control: { type: "segments" },
    })),
    counts: countsOfView(index),
  });
};

// the cameras with their pictures, a band; a tap opens the stream
export const camerasSection = (index: HomeIndex): Config => {
  const { cameras } = securityOf(index);
  return bandSection({
    heading: sectionHeading(st(index.hass, "cameras"), "mdi:cctv"),
    posters: cameras.map((entity) => ({
      type: "custom:poster-card-pro",
      entity,
      visual: { type: "image", src: entity },
      show_value: false,
      status: false,
      tap_action: MORE_INFO,
    })),
    counts: countsOfView(index),
  });
};

// the people Home Assistant tracks (not the hidden ones, nor accounts without a tracker)
export const trackedPeople = (hass: StrategyHass) =>
  Object.keys(hass.states)
    .filter((id) => {
      if (!id.startsWith("person.") || hass.entities?.[id]?.hidden) return false;
      const trackers = hass.states[id]?.attributes?.device_trackers;
      return !Array.isArray(trackers) || trackers.length > 0;
    })
    .sort();

// what the log follows: everything the view watches, and the people coming and going
const loggedOf = (index: HomeIndex) => {
  const { panels, detectors } = securityOf(index);
  return [...panels, ...watchedOf(index), ...detectors, ...trackedPeople(index.hass)];
};

const logbook = (entities: string[]): Config => ({
  type: "logbook",
  target: { entity_id: entities },
  hours_to_show: 24,
  grid_options: { columns: "full" },
});

// the last day's activity with its heading (none: nothing to log)
const logAside = (index: HomeIndex): Aside | null => {
  const entities = loggedOf(index);
  return entities.length
    ? {
        rows: LOG_ROWS,
        cards: [sectionHeading(st(index.hass, "activity"), "mdi:history"), logbook(entities)],
      }
    : null;
};

// the columns: the log beside the windows and doors, the detectors and the ways in
export const securityColumnsSection = (index: HomeIndex): Config =>
  columnsSection(topicsOf(index), logAside(index));

// the last day's activity in a pop-up, for the header's badge; null where there is nothing to log
export const activityPopup = (index: HomeIndex): Config | null => {
  const entities = loggedOf(index);
  if (!entities.length) return null;
  return {
    type: "custom:popup-card-pro",
    hash: ACTIVITY_HASH,
    title: st(index.hass, "activity"),
    icon: "mdi:history",
    cards: [logbook(entities)],
  };
};
