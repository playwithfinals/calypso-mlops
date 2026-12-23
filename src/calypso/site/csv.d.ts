export function toCsv(table: {
  notes?: string[];
  columns: string[];
  rows: (string | number | null | undefined)[][];
}): Uint8Array;
