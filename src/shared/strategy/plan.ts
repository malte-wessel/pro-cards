// The strategy's layout planner (pure): blocks of known height (estimated from what they hold,
// never from a state) split into columns without changing their order, so the columns read top to
// bottom and then left to right, and the tallest of them is as short as it can be. A view stays
// about as tall as its tallest column, whatever the house holds.

// the column (0 …) of each block: `heights` in reading order into at most `k` columns; a column
// may stay empty where there are fewer blocks than columns
export const partition = (heights: readonly number[], k: number): number[] => {
  const m = heights.length;
  const cols = Math.max(1, Math.floor(k));
  if (!m) return [];
  if (cols === 1) return heights.map(() => 0);
  // prefix sums: the height of blocks a … b-1 is sum[b] - sum[a]
  const sum = [0];
  for (const h of heights) sum.push(sum[sum.length - 1] + Math.max(0, h));
  // best[j][i]: the tallest column at its shortest for the first i blocks in j columns; cut[j][i]:
  // where the last of those columns starts
  const best = Array.from({ length: cols + 1 }, () => new Array<number>(m + 1).fill(Infinity));
  const cut = Array.from({ length: cols + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 0; i <= m; i++) best[1][i] = sum[i];
  for (let j = 2; j <= cols; j++)
    for (let i = 0; i <= m; i++)
      for (let p = 0; p <= i; p++) {
        const v = Math.max(best[j - 1][p], sum[i] - sum[p]);
        // (on a tie the later cut: the earlier columns take more, the last ones stay short)
        if (v <= best[j][i]) {
          best[j][i] = v;
          cut[j][i] = p;
        }
      }
  const out = new Array<number>(m).fill(0);
  let end = m;
  for (let j = cols; j >= 1; j--) {
    const start = j === 1 ? 0 : cut[j][end];
    for (let b = start; b < end; b++) out[b] = j - 1;
    end = start;
  }
  return out;
};

// the height of each column of a partition
export const columnHeights = (heights: readonly number[], cols: readonly number[], k: number) => {
  const out = new Array<number>(Math.max(1, k)).fill(0);
  heights.forEach((h, i) => (out[cols[i]] += h));
  return out;
};
