export interface Bob {
  status: string | null;
  dur: number;
  amp: number;
  delay: number;
}

export const BOB: Record<"reporting on schedule" | "overdue" | "gone quiet", Bob>;

export function bobFor(
  float: { wmo: number; time: string },
  isLive: boolean,
  now?: Date,
): Bob;

export function splash(marker: Element, x: number, y: number): void;
