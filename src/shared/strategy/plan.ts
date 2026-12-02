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
