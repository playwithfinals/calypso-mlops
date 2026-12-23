export interface Band {
  max: number;
  word: string;
}
export const TEMP_BANDS: Band[];
export const DEPTH_BANDS: Band[];
export function generateFieldNote(float: {
  wmo: number | string;
  time: string;
  surfaceTempC: number;
  maxDepthDbar: number;
  seas?: string[] | null;
}): string;
