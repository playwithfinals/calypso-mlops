export interface Drawing {
  title: string;
  caption: string;
  w: number;
  h: number;
  items: Record<string, unknown>[];
}
export function lifeCharts(life: unknown): Drawing[];
export function trackChart(life: unknown): Drawing | null;
export function toSvg(drawing: Drawing, whole?: { title: string; credit: string }): string;
export function atDepths(dive: unknown, key: string, step: number, rows: number): (number | null)[];
export function contour(
  cols: (number | null)[][],
  xs: number[],
  ys: number[],
  level: number,
  joined?: (i: number) => boolean,
): number[][];
export function simplify(pts: number[], tol?: number): number[];
export function ticks(a: number, b: number, n: number): number[];
