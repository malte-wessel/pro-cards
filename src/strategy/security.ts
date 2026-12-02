// The security view's cards, short enough to take in at a glance: the cameras as a row of posters
// across the view, then columns: the last day's activity, and beside it, spread by height, the
// windows and doors by room (how many are open; a tap opens the room's pop-up), the detectors, of
// which only those that need care show (an alarm, a low battery, a fault, gone) with one tile
// saying all is well otherwise, and the alarm panels, locks and gates with their controls.
import type { CardConfigBase } from "../shared/ha.ts";
import type { HomeIndex, StrategyHass } from "../shared/strategy/index.ts";
import { planColumns } from "../shared/strategy/plan.ts";
import { roomsOf, type Room } from "../shared/strategy/room.ts";
import { hasOpenings, healthOf, onlyDetector, securityOf } from "../shared/strategy/security.ts";
import { heading, open, posterRow } from "./room.ts";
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

const none = (): Config => ({ type: "grid", cards: [], disabled: true });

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

// how tall a part is, in the sections view's rows (56 px): a heading one, a list one a line, its
// title one more and its padding half of one; the logbook is Home Assistant's at a fixed 385 px
// outside a sections grid
const HEADING_ROWS = 1;
const listRows = (lines: number, titled: boolean) => (titled ? 1 : 0) + lines + 0.5;
const LOG_ROWS = HEADING_ROWS + 7;
// a part taller than this (about two screens) cannot be read whole anyway: only it may be split
// over columns, between its floors
const SPLIT_ROWS = 20;
// the view's columns the planner may choose from, by the view columns there are (a tablet's two,
// three and more): the cameras' row and the columns below share the count, so they line up
const GRID_CHOICES: Record<"2" | "3", readonly number[]> = { "2": [2, 3], "3": [2, 3, 4] };
// how much shorter, in rows, a further column has to make the view: more columns, narrower and
// emptier, only where they pay
const COLUMN_GAIN = 2;

// a part of the view: cards that stay together in one column, and how tall they are
interface Block {
  rows: number;
  cards: Config[];
}
// a part's blocks, and its pop-ups (no room of their own)
interface Part {
  blocks: Block[];
  popups: Config[];
}

// a part as a section of its own
const asSection = (part: Part): Config =>
  part.blocks.length
    ? { type: "grid", cards: [...part.blocks.flatMap((b) => b.cards), ...part.popups] }
    : none();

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
const openingsPart = (index: HomeIndex): Part => {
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
    blocks: groups.map((g, i) => ({
      rows: (i === 0 ? HEADING_ROWS : 0) + listRows(g.tiles.length, titled),
      cards: [
        ...(i === 0 ? [sectionHeading(st(hass, "openings"), "mdi:window-open-variant")] : []),
        list(g.tiles, titled ? g : undefined),
      ],
    })),
    popups: rooms.map((room) => roomPopup(hass, room)),
  };
};
export const openingsSection = (index: HomeIndex): Config => asSection(openingsPart(index));

// "Alarm & cameras": the names of what is there
const joinNames = (parts: string[]) =>
  parts.length > 1
    ? `${parts.slice(0, -1).join(", ")} & ${parts[parts.length - 1]}`
    : (parts[0] ?? "");

// the ways in: the locks, gates and garage doors, each with its controls (the alarm panels are
// posters in the row at the top)
const accessPart = (index: HomeIndex): Part => {
  const { hass } = index;
  const { locks, gates } = securityOf(index);
  const all = [...locks, ...gates];
  if (!all.length) return { blocks: [], popups: [] };
  return {
    blocks: [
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
export const accessSection = (index: HomeIndex): Config => asSection(accessPart(index));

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
const detectorsPart = (index: HomeIndex): Part => {
  const { hass } = index;
  const { detectors } = securityOf(index);
  if (!detectors.length) return { blocks: [], popups: [] };
  const care = detectors.map((d) => needsCare(index, d));
  return {
    blocks: [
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
export const detectorsSection = (index: HomeIndex): Config => asSection(detectorsPart(index));

// the row at the top: the alarm panels first (armed or not is the view's headline; each with its
// buttons, red while triggered), then the cameras with their pictures; one row of posters across
// the view, as many a row as the columns below
export const camerasSection = (index: HomeIndex): Config => {
  const { hass } = index;
  const { panels, cameras } = securityOf(index);
  if (!panels.length && !cameras.length) return none();
  const grid = gridOf(index);
  return {
    type: "grid",
    cards: [
      sectionHeading(
        joinNames([
          ...(panels.length ? [st(hass, "alarm")] : []),
          ...(cameras.length ? [st(hass, "cameras")] : []),
        ]),
        panels.length ? "mdi:shield-home" : "mdi:cctv",
      ),
      posterRow(
        [
          // (its modes as segments: armed away, home … and disarmed; one that wants a code opens
          // Home Assistant's dialog)
          ...panels.map((entity) => ({
            type: "custom:poster-card-pro",
            entity,
            control: { type: "segments" },
          })),
          ...cameras.map((entity) => ({
            type: "custom:poster-card-pro",
            entity,
            visual: { type: "image", src: entity },
            show_value: false,
            status: false,
            tap_action: MORE_INFO,
          })),
        ],
        grid?.count,
      ),
    ],
  };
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
const logBlock = (index: HomeIndex): Block | null => {
  const entities = loggedOf(index);
  return entities.length
    ? {
        rows: LOG_ROWS,
        cards: [sectionHeading(st(index.hass, "activity"), "mdi:history"), logbook(entities)],
      }
    : null;
};

// the view's parts in reading order: the windows and doors, the detectors, the alarm, locks and
// gates, and the log beside them
const viewParts = (index: HomeIndex) => {
  const parts = [openingsPart(index), detectorsPart(index), accessPart(index)];
  return {
    blocks: parts.flatMap((p) => p.blocks),
    // the part of each block: a part stays in one column unless it is too tall to read whole
    topics: parts.flatMap((p, i) => p.blocks.map(() => i)),
    popups: parts.flatMap((p) => p.popups),
    log: logBlock(index),
  };
};

// the view's grid at each breakpoint (two view columns, three and more): how many columns, and the
// column of each block (the log, where there is one, in the first). Of the counts there is a
// choice of, the one that leaves no column empty and splits no part that can be read whole, with
// the shortest tallest column; a further column only where it makes the view at least
// COLUMN_GAIN rows shorter. Null: nothing beside the log.
type Breakpoint = "2" | "3";
interface Grid {
  count: Record<Breakpoint, number>;
  cols: Record<Breakpoint, number[]>;
}
const gridOf = (index: HomeIndex): Grid | null => {
  const { blocks, topics, log } = viewParts(index);
  if (!blocks.length) return null;
  const first = log ? 1 : 0;
  const rows = blocks.map((b) => b.rows);
  const tall = new Set(
    topics.filter((t) => rows.reduce((n, r, i) => (topics[i] === t ? n + r : n), 0) > SPLIT_ROWS),
  );
  const at = (bp: Breakpoint) => {
    let best: { count: number; cols: number[]; height: number } | null = null;
    for (const count of GRID_CHOICES[bp]) {
      const plan = planColumns(rows, topics, count - first, (t) => tall.has(t as number));
      if (!plan) continue;
      const height = Math.max(plan.tallest, log ? log.rows : 0);
      // (a further column must earn its place: the view clearly shorter, not a row less)
      if (!best || height <= best.height - COLUMN_GAIN) best = { count, cols: plan.cols, height };
    }
    // (always one: a single column beside the log takes everything)
    return best ?? { count: 1 + first, cols: rows.map(() => 0), height: 0 };
  };
  const g2 = at("2");
  const g3 = at("3");
  return { count: { "2": g2.count, "3": g3.count }, cols: { "2": g2.cols, "3": g3.cols } };
};

// the view's columns: the log in the first, the windows and doors, the detectors, the alarm, locks
// and gates in the others, as the grid has them; on a phone everything one below the other, the
// log last
export const columnsSection = (index: HomeIndex): Config => {
  const { blocks, popups, log } = viewParts(index);
  const grid = gridOf(index);
  if (!grid) return log ? { type: "grid", cards: log.cards } : none();
  const first = log ? 1 : 0;
  const pin = (card: Config, c2: number, c3: number): Config => ({
    ...card,
    view_layout: { column: { 1: 1, 2: c2, 3: c3 } },
  });
  return {
    type: "grid",
    cards: [
      {
        type: "custom:layout-card-pro",
        layout: "masonry",
        columns: 1,
        breakpoints: {
          "2": { columns: grid.count["2"] },
          "3": { columns: grid.count["3"] },
        },
        grid_options: { columns: "full" },
        cards: [
          ...blocks.flatMap((b, i) =>
            b.cards.map((card) =>
              pin(card, grid.cols["2"][i] + 1 + first, grid.cols["3"][i] + 1 + first),
            ),
          ),
          ...(log ? log.cards.map((card) => pin(card, 1, 1)) : []),
          ...popups,
        ],
      },
    ],
  };
};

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
