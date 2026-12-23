import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { floatGraphs } from "./floatFiles.server";
import { allowRequest, clientKey } from "./rateLimit.server";

// A float, and one year of its dives or (null) all of them.
export function validateFloat(data: unknown): { wmo: number; dac: string; year: number | null } {
  const { wmo, dac, year = null } = (data ?? {}) as Record<string, unknown>;
  if (
    !Number.isInteger(wmo) ||
    (wmo as number) < 1 ||
    (wmo as number) > 9_999_999 ||
    typeof dac !== "string" ||
    !/^[a-z]{2,12}$/.test(dac) ||
    (year !== null &&
      !(Number.isInteger(year) && (year as number) >= 1997 && (year as number) < 2100))
  )
    throw new Error("invalid float");
  return { wmo: wmo as number, dac, year: year as number | null };
}

// The graphs of one float's dives, as SVG. Null if Argo can't be read.
export const getFloatGraphs = createServerFn({ method: "POST" })
  .inputValidator(validateFloat)
  .handler(async ({ data }) => {
    if (!allowRequest(`life:${clientKey(getRequest())}`, 30, 60_000)) return null;
    return floatGraphs(data.wmo, data.dac, data.year).catch(() => null);
  });
