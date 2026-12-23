import type { Drawing } from "./charts.js";

export type Block =
  | { title: string; lines: string[] }
  | { heading: string; plain?: boolean }
  | { abstract: string }
  | { text: string; size?: number }
  | { references: string[] }
  | {
      table: {
        caption: string;
        groups?: [name: string, from: number, to: number][];
        head?: string[];
        rows: string[][];
        left?: boolean;
      };
    }
  | { drawings: Drawing[] };
export function toPdf(report: { title: string; blocks: Block[] }): Uint8Array;
