# Strategy layout: scaffolds, primitives and one compiler

Status: draft for discussion. Nothing here is built yet.

## Why

Each view arranges its cards by hand today. The security view picked up a set of layout rules that
are not about security at all:

- no empty columns;
- topics stay whole;
- a column must earn its place;
- poster rows follow the columns below.

The other views have none of these. This spec moves the rules into one compiler. Each view only
declares what comes first (its **scaffold**) and what fills each place (the **primitives**).

## Goals

- **Answer the view's question first.** The scaffold sets the order, on every screen.
- **About three poster rows tall on a desktop,** for any house, without hiding status.
- **Predictable.** The layout depends on the registries and the options only, never on states. It
  changes when devices come or go, not when a window opens.
- **One grid per view.** Every row of a view uses the same column count, so edges line up.
- **Compiled.** The output is the plain cards and sections we generate today, with no runtime
  layout logic beyond the layout and swipe cards' own breakpoints.

## Scaffolds

Each view declares an ordered list of **slots**. A slot is filled by primitives, and an empty slot
disappears. The order is the view's order top to bottom, and the phone's order:

| View     | Scaffold                                                                                                         |
| -------- | ---------------------------------------------------------------------------------------------------------------- |
| Home     | header · rooms                                                                                                   |
| Lights   | header · rooms                                                                                                   |
| Climate  | header · rooms                                                                                                   |
| Covers   | header · rooms · outside                                                                                         |
| Security | header · alarm · cameras · columns (aside: log; openings · access · detectors)                                   |
| Weather  | header · weather (a mosaic: forecast, sun, sun over the house, last 24 hours, rain, pressure, wind, small tiles) |

- A view's `sections` option is how a dashboard changes its scaffold. It already orders the
  generated parts and takes sections of one's own between them, so the slots are those parts.
- The compiler lays out within a slot (how many per row, columns, swiping). It never moves a slot.

## Primitives

What fills a slot:

| Kind      | What it is                                                                                                                                         | Height                                                               | Examples                                                        |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------- |
| **Band**  | A heading (optional, with badges) and posters across the view. `overflow: swipe` keeps one row, more than N swipe; `wrap` breaks into the next row | swipe: a heading and 3 rows; wrap: a heading and 3 rows per row of N | a floor's room posters; all rooms; cameras; alarm panels        |
| **Topic** | A heading and what belongs to it, kept together. It is made of **pieces** (a floor's list) and may split only between them                         | the sum of its pieces; a list piece is title + lines + ½             | windows & doors (a piece per floor); ways in; detectors; "more" |
| **Aside** | A companion of fixed height that takes the first column of its slot                                                                                | fixed                                                                | the log; later a weather or energy summary                      |

On a phone, posters wrap in twos, whatever a band's overflow.

**Mosaic:** a fourth kind, for a view of cards in different sizes (the weather view). Each card
has a size in grid cells (columns × rows of 56 px) for a wide screen (four columns, from two view
columns on) and a phone (two). The compiler places them in their order, as CSS grid places them,
and widens a card into the empty cells beside it (`packMosaic`), so what a house does not have
closes up instead of leaving a hole. It is one layout card with each card's span per breakpoint.

**Reservations:** a topic whose visible size follows a state (the detectors that need care, an
alert list) declares the height it is planned for (1 line). It may grow past that at run time; the
plan does not move.

## The compiler

Input: the scaffold with its filled slots, and the options. Output: the view's sections.

1. **Each band is a full-width section:** its heading and a poster row of N per row (swiping or
   wrapping).
2. **A columns slot is one full-width section holding one `layout-card-pro`.** It is masonry, every
   card pinned to its column per breakpoint. The aside takes column 1, and the topics fill the
   others in their order.
3. **N per breakpoint** (desktop = 3 view columns, tablet = 2) is chosen once per view, from the
   candidates (desktop 2–4, tablet 2–3), by the view's columns slot. Of the candidates:
   1. **No empty column.** A count that leaves a column empty is out.
   2. **Topics whole.** A topic is split, only between its pieces, only when it is taller than
      `SPLIT_ROWS` (20) alone.
   3. **Shortest wins.** The height is the tallest column, including the aside.
   4. **A further column must earn its place:** at least `COLUMN_GAIN` (2) rows shorter than the
      count before it.
4. **A view without a columns slot** (bands only) uses the default N: 4 on a desktop, 3 on a
   tablet. Poster widths then match across those views.
5. **Phone:** one column for topics, bands in twos, everything in the scaffold's order; an aside
   comes last in its slot.

`planColumns` (`src/shared/strategy/plan.ts`) already does step 3 for one count; the compiler
wraps it.

## The rooms slot and its options

The rooms slot (room posters in Home, Lights, Climate and Covers) has three options:

| Option           | Values                     | What it does                                                           |
| ---------------- | -------------------------- | ---------------------------------------------------------------------- |
| `by`             | `floor` (default) · `none` | one band per floor, or one band of all rooms in the order of the areas |
| `overflow`       | `swipe` (default) · `wrap` | more than N swipe within the row, or break into the next row           |
| `floor_headings` | `true` (default) · `false` | each floor's band with its heading or without (only with `by: floor`)  |

Written once for every view, and per view where one should differ:

```yaml
strategy:
  type: custom:pro-cards
  room_layout: { by: floor, overflow: swipe, floor_headings: true } # every view
  lights:
    room_layout: { by: none, overflow: wrap } # every room after another, breaking into rows
```

**A floor's actions move to the header** where its heading is gone (`floor_headings: false` or
`by: none`): Lights' all on / all off per floor becomes the header's (all off is there already, all
on joins it); Covers' all up / all down per floor becomes all up / all down for the house in the
header. With floor headings shown, they stay on the floors as now.

## The views in these terms

| View     | Bands                                              | Topics                                                                               | Aside |
| -------- | -------------------------------------------------- | ------------------------------------------------------------------------------------ | ----- |
| Home     | rooms (per floor or all)                           | –                                                                                    | –     |
| Lights   | rooms (floor headings with all on / off)           | –                                                                                    | –     |
| Climate  | rooms                                              | –                                                                                    | –     |
| Covers   | rooms (floor headings with all up / down); outside | –                                                                                    | –     |
| Security | alarm; cameras                                     | windows & doors (a piece per floor); ways in; detectors (care only, 1 line reserved) | log   |

The other views are bands only today, so for them the compiler mostly replaces `posterRow` and
brings the room options. Their gain from columns comes later: a "more" topic in Home, a scene topic
in Lights, a history aside in Climate.

## Code

- `src/shared/strategy/plan.ts` (pure, tested once the design settles): `planColumns` (topics into
  k columns), `planGrid` (a view's counts and columns per breakpoint), `bandCounts` (a bands-only
  view's counts).
- `src/strategy/compile.ts`: plan → the sections and cards: `bandSection` / `roomBand` (heading,
  `posterRow`, pop-ups), `columnsSection` (the layout card with its pins), `topicSection` (a topic
  alone, for one's own dashboard), `countsOf`.
- The views fill their slots: a room view's floor section is a `roomBand`, the security view's
  alarm and cameras are bands, its columns a `columnsSection` of its topics beside the log. Every
  section of a view works out the same counts on its own (`bandOf` in `index.ts`, `countsOfView` in
  `security.ts`), so the section strategies stay independent.
- `room_layout`: `src/shared/strategy/options.ts` (`roomLayoutOf`, `floorHeadings`), at the top and
  per view, passed to the view's sections.

## Decided

1. **No alert band.** The header says what is wrong (the alerts, what is open); the security
   scaffold is header · alarm · cameras · columns.
2. **N follows what there is to show.** A view never has more columns than its largest band has
   posters: a bands-only view whose floors have at most 3 rooms uses 3 on a desktop, not 4 with an
   empty place. With a columns slot the planner's count holds, capped the same way where bands
   alone would need fewer.
3. **Floors stay bands,** however many rooms: more swipe (or wrap with `overflow: wrap`).
4. **A band may follow a columns slot** (slots come in any order); it takes the view's N like any
   other band.
