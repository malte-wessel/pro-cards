// The layout compiler's cards (LAYOUT.md): a view's slots are bands (a heading and a row of posters
// across the view) and columns (an aside, the log, in the first, and topics beside it, each a
// heading with what belongs to it). The planner (src/shared/strategy/plan.ts) decides how many
// columns a view has at each breakpoint and where each piece goes; this writes the sections.
import type { CardConfigBase } from "../shared/ha.ts";
import { floorHeadings, type RoomLayout } from "../shared/strategy/options.ts";
import {
  bandCounts,
  packMosaic,
  planGrid,
  type Counts,
  type GridPlan,
  type Span,
} from "../shared/strategy/plan.ts";
import { posterRow } from "./room.ts";

type Config = CardConfigBase;

// a piece of a topic: cards that stay together (a floor's list, the topic's heading with the
// first), and its estimated height in the sections view's rows (56 px)
export interface Piece {
  rows: number;
  cards: Config[];
}
// a topic: its pieces, and pop-ups (cards that take no room)
export interface Topic {
  pieces: Piece[];
  popups: Config[];
}
// a companion of fixed height in the first column (the log)
export interface Aside {
  rows: number;
  cards: Config[];
}

export const emptySection = (): Config => ({ type: "grid", cards: [], disabled: true });

// a topic as a section of its own (one's own dashboard)
export const topicSection = (topic: Topic): Config =>
  topic.pieces.length
    ? { type: "grid", cards: [...topic.pieces.flatMap((p) => p.cards), ...topic.popups] }
    : emptySection();

// the plan of a view's columns
export const planOf = (topics: Topic[], aside: Aside | null): GridPlan | null => {
  const pieces = topics.flatMap((t) => t.pieces);
  return planGrid(
    pieces.map((p) => p.rows),
    topics.flatMap((t, i) => t.pieces.map(() => i)),
    aside?.rows ?? null,
  );
};

// the counts a view's bands take: its columns' where it has columns, else as many as its largest
// band has posters, four at most on a wide screen, three on a tablet
export const countsOf = (plan: GridPlan | null, largestBand: number): Counts =>
  plan?.count ?? bandCounts(largestBand);

// how a view's rooms are laid out (its `room_layout`) and the counts its bands take
export interface RoomBand {
  layout: RoomLayout;
  counts: Counts;
}

// a band of a view's rooms: its heading where the floors show theirs, its posters as the view lays
// them out
export const roomBand = (
  band: RoomBand,
  heading: Config,
  posters: Config[],
  popups: Config[],
): Config =>
  bandSection({
    heading: floorHeadings(band.layout) ? heading : null,
    posters,
    popups,
    counts: band.counts,
    overflow: band.layout.overflow,
  });

// a band: its heading (none: no heading), its posters as the view's counts have them, swiping or
// wrapping, and its pop-ups
export const bandSection = (band: {
  heading?: Config | null;
  posters: Config[];
  popups?: Config[];
  counts: Counts;
  overflow?: "swipe" | "wrap";
}): Config =>
  band.posters.length
    ? {
        type: "grid",
        cards: [
          ...(band.heading ? [band.heading] : []),
          posterRow(band.posters, band.counts, band.overflow),
          ...(band.popups ?? []),
        ],
      }
    : emptySection();

// the columns: the aside in the first, the topics' pieces as planned, each card pinned to its
// column per breakpoint in a masonry layout card; on a phone one below the other, the aside last
export const columnsSection = (topics: Topic[], aside: Aside | null): Config => {
  const pieces = topics.flatMap((t) => t.pieces);
  const popups = topics.flatMap((t) => t.popups);
  const plan = planOf(topics, aside);
  if (!plan) return aside ? { type: "grid", cards: [...aside.cards, ...popups] } : emptySection();
  const pin = (card: Config, c2: number, c3: number): Config => ({
    ...card,
    view_layout: { column: { 1: 1, 2: c2 + 1, 3: c3 + 1 } },
  });
  return {
    type: "grid",
    cards: [
      {
        type: "custom:layout-card-pro",
        layout: "masonry",
        columns: 1,
        breakpoints: { "2": { columns: plan.count["2"] }, "3": { columns: plan.count["3"] } },
        grid_options: { columns: "full" },
        cards: [
          ...pieces.flatMap((p, i) =>
            p.cards.map((card) => pin(card, plan.cols["2"][i], plan.cols["3"][i])),
          ),
          ...(aside ? aside.cards.map((card) => pin(card, 0, 0)) : []),
          ...popups,
        ],
      },
    ],
  };
};

// a card of a mosaic and its size on a wide screen (four columns, from two view columns on) and on
// a phone (two)
export interface MosaicItem {
  card: Config;
  wide: Span;
  phone: Span;
}

// a mosaic: cards of different sizes on one grid of 56 px rows, placed in their order, each widened
// into an empty place beside it (packMosaic), so the grid has no hole at the end of a row
export const mosaicSection = (items: MosaicItem[]): Config => {
  if (!items.length) return emptySection();
  const wide = packMosaic(
    items.map((i) => i.wide),
    4,
  );
  const phone = packMosaic(
    items.map((i) => i.phone),
    2,
  );
  return {
    type: "grid",
    cards: [
      {
        type: "custom:layout-card-pro",
        columns: 2,
        breakpoints: { "2": { columns: 4 } },
        grid_options: { columns: "full" },
        cards: items.map((it, i) => ({
          ...it.card,
          view_layout: {
            span: { 1: [phone[i].w, phone[i].h], 2: [wide[i].w, wide[i].h] },
          },
        })),
      },
    ],
  };
};
