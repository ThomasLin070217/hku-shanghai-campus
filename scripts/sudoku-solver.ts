/** Tiny Sudoku solver for the offline checks and the AI playtest.
 *
 * The game content carries the blanks and the solution; the browser never needs to
 * solve. The automation does: a normal 9×9 with dozens of blanks can no longer be
 * read off by "the one missing digit in each row", so the playtest solves it.
 */
type Grid = number[][];

function parse(rows: readonly string[]): Grid {
 if (rows.length !== 9 || rows.some(row => !/^[1-9*]{9}$/.test(row))) {
  throw new Error('malformed sudoku rows');
 }
 return rows.map(row => [...row].map(ch => (ch === '*' ? 0 : Number(ch))));
}

function candidates(grid: Grid, row: number, column: number): number[] {
 const used = new Set<number>();
 for (let i = 0; i < 9; i++) {
  used.add(grid[row][i]);
  used.add(grid[i][column]);
 }
 const top = Math.floor(row / 3) * 3, left = Math.floor(column / 3) * 3;
 for (let r = top; r < top + 3; r++) for (let c = left; c < left + 3; c++) used.add(grid[r][c]);
 const result: number[] = [];
 for (let digit = 1; digit <= 9; digit++) if (!used.has(digit)) result.push(digit);
 return result;
}

function search(grid: Grid, limit: number, found: Grid[]): void {
 let bestRow = -1, bestColumn = -1, best: number[] | null = null;
 outer: for (let row = 0; row < 9; row++) for (let column = 0; column < 9; column++) {
  if (grid[row][column]) continue;
  const options = candidates(grid, row, column);
  if (!options.length) return;
  if (!best || options.length < best.length) {
   best = options; bestRow = row; bestColumn = column;
   if (options.length === 1) break outer;
  }
 }
 if (!best) {
  found.push(grid.map(row => [...row]));
  return;
 }
 for (const digit of best) {
  grid[bestRow][bestColumn] = digit;
  search(grid, limit, found);
  grid[bestRow][bestColumn] = 0;
  if (found.length >= limit) return;
 }
}

/** Up to `limit` solutions, in search order. A valid normal puzzle should return one. */
export function sudokuSolutions(rows: readonly string[], limit = 2): Grid[] {
 const found: Grid[] = [];
 search(parse(rows), Math.max(1, limit), found);
 return found;
}

export function countSudokuSolutions(rows: readonly string[], limit = 2): number {
 return sudokuSolutions(rows, limit).length;
}

/** The digits for the blanks in row-major order — the `sudoku_` action payload. */
export function sudokuBlankDigits(rows: readonly string[]): string {
 const solved = sudokuSolutions(rows, 1)[0];
 if (!solved) throw new Error('unsolvable sudoku');
 return rows.map((row, r) => [...row].map((ch, c) => (ch === '*' ? String(solved[r][c]) : '')).join('')).join('');
}
