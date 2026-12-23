type Sea = { name: string; in?: string; rings: number[][] };
type Place = { wmo: number; lat: number; lon: number; seas?: string[] };
export function loadSeas(): Promise<Sea[]>;
export function seasAt(seas: Sea[], lon: number, lat: number): string[];
export function nameSeas(seas: Sea[], floats: Place[]): void;
export function matches(f: Place, query: string): boolean;
export function search(
  seas: Sea[],
  floats: Place[],
  query: string,
): { hits: Place[]; nearest?: Place; text: string };
export function wireSeaSearch(
  floats: Place[],
  pick: (wmo: number) => void,
): (() => void) | undefined;
