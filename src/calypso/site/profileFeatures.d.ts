export interface Reading {
  pressureDbar: number;
  temperatureC: number;
  salinityPsu: number;
}
type Key = "pressureDbar" | "temperatureC" | "salinityPsu";

export function valueAt(profile: Reading[], key: Key, p: number): number;
export function mixedLayerDepth(
  profile: Reading[],
  opts?: { ref?: number; threshold?: number },
): number | null;
export function thermocline(
  profile: Reading[],
  opts?: { maxP?: number; window?: number; step?: number },
): { p: number; perHundred: number } | null;
export function firstBelow(profile: Reading[], key: Key, value: number): number | "above" | null;
export function salinityMinimum(profile: Reading[]): { p: number; s: number } | null;
export function lightZone(p: number): "sunlight zone" | "twilight zone" | "midnight zone";
