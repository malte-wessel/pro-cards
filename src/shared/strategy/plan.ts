// The strategy's layout planner (pure): topics (a view's windows and doors, its detectors …) of
// pieces (a floor's list) with known heights (estimated from what they hold, never from a state)
// put into columns without changing their order, so the columns read top to bottom and then left
// to right. Every column holds something; a topic stays in one column unless it may be split (it
// is too tall to read whole), and then only between its pieces.

export interface ColumnPlan {
  // the column (0 …) of each piece
  cols: number[];
  // the tallest column's height
  tallest: number;
}

// `heights` in reading order, `topics` the topic of each (equal for a topic's pieces, which are
// next to each other), into exactly `k` columns, none empty, the tallest as short as it can be;
// `split(topic)` says whether a topic may be cut. Null where `k` columns cannot all be filled.
export const planColumns = (
  heights: readonly number[],
  topics: readonly unknown[],
  k: number,
  split: (topic: unknown) => boolean,
): ColumnPlan | null => {
  const m = heights.length;
  const cols = Math.floor(k);
  if (cols < 1 || cols > m) return null;
  // prefix sums: the height of pieces a … b-1 is sum[b] - sum[a]
  const sum = [0];
  for (const h of heights) sum.push(sum[sum.length - 1] + Math.max(0, h));
  // where a column may start: between two topics, or inside one that may be split
  const cuttable = (c: number) => topics[c] !== topics[c - 1] || split(topics[c]);
  let best: ColumnPlan | null = null;
  // every way to cut the pieces into `cols` runs, each holding something: a handful of pieces and
  // at most a few columns, so trying them all is cheap
  const walk = (from: number, left: number, cuts: number[]) => {
    if (left === 0) {
      const edges = [0, ...cuts, m];
      let tallest = 0;
      for (let i = 1; i < edges.length; i++)
        tallest = Math.max(tallest, sum[edges[i]] - sum[edges[i - 1]]);
      // (on a tie the first found: the earlier cuts, the later columns taking more)
      if (!best || tallest < best.tallest) {
        const out = new Array<number>(m).fill(0);
        for (let c = 1; c < edges.length; c++)
          for (let i = edges[c - 1]; i < edges[c]; i++) out[i] = c - 1;
        best = { cols: out, tallest };
      }
      return;
    }
    // (room left for the columns still to come, one piece each)
    for (let c = from; c <= m - left; c++) if (cuttable(c)) walk(c + 1, left - 1, [...cuts, c]);
  };
  walk(1, cols - 1, []);
  return best;
};

// ----- a view's grid: how many columns at each breakpoint, the same for every row of the view

// the view columns a breakpoint counts (a tablet's two, three and more on a wide screen)
export type Breakpoint = "2" | "3";
export type Counts = Record<Breakpoint, number>;
const BREAKPOINTS: readonly Breakpoint[] = ["2", "3"];

// a view of poster rows only: four on a wide screen, three on a tablet, but never more than its
// largest row has posters (two at least: one poster across the whole view is no row)
export const bandCounts = (largest: number): Counts => ({
  "2": Math.max(2, Math.min(3, largest)),
  "3": Math.max(2, Math.min(4, largest)),
});

// the counts a view with columns may choose from, by breakpoint
const CHOICES: Record<Breakpoint, readonly number[]> = { "2": [2, 3], "3": [2, 3, 4] };
// a topic taller than this (about two screens) cannot be read whole anyway: only it may be split
// over columns, between its pieces
export const SPLIT_ROWS = 20;
// how much shorter, in rows, a further column has to make the view: more columns, narrower and
// emptier, only where they pay
export const COLUMN_GAIN = 2;

export interface GridPlan {
  count: Counts;
  // the column (0 …) of each piece, by breakpoint; the aside, where there is one, is column 0 and
  // the pieces start after it
  cols: Record<Breakpoint, number[]>;
}

// the grid of a view's columns: its pieces (heights, in reading order, `topics` the topic of each)
// beside an aside of `aside` rows (null: none). Of the counts there is a choice of, the one that
// leaves no column empty and splits no topic that can be read whole, with the shortest tallest
// column; a further column only where it makes the view COLUMN_GAIN rows shorter. Null: no pieces.
export const planGrid = (
  heights: readonly number[],
  topics: readonly unknown[],
  aside: number | null,
): GridPlan | null => {
  if (!heights.length) return null;
  const first = aside === null ? 0 : 1;
  const total = (t: unknown) => heights.reduce((n, h, i) => (topics[i] === t ? n + h : n), 0);
  const tall = new Set(topics.filter((t) => total(t) > SPLIT_ROWS));
  const at = (bp: Breakpoint) => {
    let best: { count: number; cols: number[]; height: number } | null = null;
    for (const count of CHOICES[bp]) {
      const plan = planColumns(heights, topics, count - first, (t) => tall.has(t));
      if (!plan) continue;
      const height = Math.max(plan.tallest, aside ?? 0);
      if (!best || height <= best.height - COLUMN_GAIN)
        best = { count, cols: plan.cols.map((c) => c + first), height };
    }
    // (always one: a single column beside the aside takes everything)
    return best ?? { count: 1 + first, cols: heights.map(() => first), height: 0 };
  };
  const plans = BREAKPOINTS.map(at);
  return {
    count: { "2": plans[0].count, "3": plans[1].count },
    cols: { "2": plans[0].cols, "3": plans[1].cols },
  };
};

// ----- a mosaic: cards of different sizes on one grid (the weather view)

// a card's size on the grid: columns and rows (of 56 px)
export interface Span {
  w: number;
  h: number;
}

// where cards of these sizes land as CSS grid places them (each after the one before, the first
// place it fits, as `grid-auto-flow: row` does), in `cols` columns: their columns and rows
const place = (spans: readonly Span[], cols: number) => {
  const taken: boolean[][] = [];
  const free = (r: number, c: number, s: Span) => {
    if (c + s.w > cols) return false;
    for (let y = r; y < r + s.h; y++)
      for (let x = c; x < c + s.w; x++) if (taken[y]?.[x]) return false;
    return true;
  };
  let row = 0;
  let col = 0;
  return spans.map((raw) => {
    const s = { w: Math.min(raw.w, cols), h: raw.h };
    while (!free(row, col, s)) {
      col++;
      if (col + s.w > cols) {
        col = 0;
        row++;
      }
    }
    for (let y = row; y < row + s.h; y++) {
      taken[y] ??= [];
      for (let x = col; x < col + s.w; x++) taken[y][x] = true;
    }
    const at = { row, col, ...s };
    col += s.w;
    return at;
  });
};

// the cards' sizes on `cols` columns, each widened into the empty places to its right where that
// leaves the others where they are: a card alone at the end of a row takes the row, no hole beside it
export const packMosaic = (spans: readonly Span[], cols: number): Span[] => {
  let out = spans.map((s) => ({ w: Math.min(s.w, cols), h: s.h }));
  const same = (a: ReturnType<typeof place>, b: ReturnType<typeof place>, skip: number) =>
    a.every((p, i) => i === skip || (p.row === b[i].row && p.col === b[i].col));
  for (let i = out.length - 1; i >= 0; i--) {
    for (;;) {
      const before = place(out, cols);
      if (before[i].col + before[i].w >= cols) break;
      const wider = out.map((s, j) => (j === i ? { w: s.w + 1, h: s.h } : s));
      const after = place(wider, cols);
      // (the wider card where it was, the others too, and nothing now on top of another)
      if (after[i].row !== before[i].row || after[i].col !== before[i].col) break;
      if (!same(before, after, i)) break;
      const cells = new Set<string>();
      let overlap = false;
      for (const p of after)
        for (let y = p.row; y < p.row + p.h; y++)
          for (let x = p.col; x < p.col + p.w; x++) {
            const k = `${y},${x}`;
            if (cells.has(k)) overlap = true;
            cells.add(k);
          }
      if (overlap) break;
      out = wider;
    }
  }
  return out;
};
