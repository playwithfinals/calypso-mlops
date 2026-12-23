import { createFileRoute } from "@tanstack/react-router";

import { floatFile } from "@/calypso/ask/floatFiles.server";
import { allowRequest, clientKey } from "@/calypso/ask/rateLimit.server";
import { validateFloat } from "@/calypso/ask/wholeLife.functions";

const TYPES = { pdf: "application/pdf", csv: "text/csv; charset=utf-8" };

// The downloads: /files/argo-2902770.pdf?dac=csio, or argo-2902770-2024.csv
// for one year. 404 if there are no good dives, 503 if Argo doesn't answer.
export const Route = createFileRoute("/files/$name")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const m = /^argo-(\d{5,7})(?:-(\d{4}))?\.(pdf|csv)$/.exec(params.name);
        if (!m) return new Response("Not found", { status: 404 });
        let float;
        try {
          float = validateFloat({
            wmo: Number(m[1]),
            dac: new URL(request.url).searchParams.get("dac"),
            year: m[2] ? Number(m[2]) : null,
          });
        } catch {
          return new Response("Not found", { status: 404 });
        }
        if (!allowRequest(`file:${clientKey(request)}`, 20, 60_000))
          return new Response("Too many downloads, wait a minute", { status: 429 });
        const type = m[3] as "pdf" | "csv";
        try {
          const file = await floatFile(type, float.wmo, float.dac, float.year);
          if (!file) return new Response("No good dives", { status: 404 });
          return new Response(file as BodyInit, {
            headers: {
              "content-type": TYPES[type],
              "content-disposition": `attachment; filename="calypso-${params.name}"`,
              "cache-control": "no-store",
              // The browser counts too, so half a file is never saved (site/save.js).
              "x-file-size": String(file.length),
            },
          });
        } catch {
          return new Response("Argo didn't answer", { status: 503 });
        }
      },
    },
  },
});
