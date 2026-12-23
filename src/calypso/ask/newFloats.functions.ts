import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { newerProfiles } from "./fleet.server";
import { allowRequest, clientKey } from "./rateLimit.server";

// The floats on the visitor's map: [wmo, time of its profile].
export function validateHave(data: unknown): [number, string][] {
  const ok =
    Array.isArray(data) &&
    data.length <= 100 &&
    data.every(
      (r) => Array.isArray(r) && Number.isInteger(r[0]) && Number.isFinite(Date.parse(r[1])),
    );
  if (!ok) throw new Error("invalid floats");
  return data as [number, string][];
}

// Asked on every visit and download: which of these floats have surfaced since?
// Null if Argo can't be reached.
export const getNewerFloats = createServerFn({ method: "POST" })
  .inputValidator(validateHave)
  .handler(async ({ data }) => {
    if (!allowRequest(`new:${clientKey(getRequest())}`, 10, 60_000)) return null;
    return newerProfiles(data).catch(() => null);
  });
