// Run by the daily data job: brings src/calypso/data/argo_sample.json, the 100
// floats on the map, up to date with Argo (see `nextFloats`). If Argo can't be
// read, nothing is written and yesterday's file stays.
// Usage: bun scripts/build-floats.ts, then python pipeline/fingerprint.py --stamp
import { readFileSync, writeFileSync } from "node:fs";
import { nextFloats, type Row } from "../src/calypso/ask/fleet.server";

const FILE = "src/calypso/data/argo_sample.json";
const before: Row[] = JSON.parse(readFileSync(FILE, "utf8")).floats;
const floats = await nextFloats(before);
if (floats.length < 100) throw new Error(`only ${floats.length} floats; nothing written`);

writeFileSync(
  FILE,
  JSON.stringify({
    source: "live GDAC (https direct)",
    generated_at: new Date().toISOString().slice(0, 16) + "Z",
    floats,
  }) + "\n",
);
const was = new Map(before.map((f) => [f.wmo, f.time]));
console.log(
  `${floats.filter((f) => was.has(f.wmo) && f.time > was.get(f.wmo)!).length} floats have a newer dive, ` +
    `${floats.filter((f) => !was.has(f.wmo)).length} are new on the map`,
);
