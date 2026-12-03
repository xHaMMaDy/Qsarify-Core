import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import type { NextRequest } from "next/server"
import { GET as collectMeasurements } from "@/app/api/chembl-data-stream/route"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// The web Space runs Next in /srv/web beside the Flask Python environment in
// /srv/backend. Legacy raw results still need the Python curation adapter.
// Reading the fixed entry point here also includes it in Next standalone tracing.
const curate = readFileSync(path.join(process.cwd(), "app/DataCollection/curate_collection.py"), "utf8")

function curateResult(rows: unknown[], cutoff: string, target: string, signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    const python = process.env.QSARIFY_COLLECTION_PYTHON ?? "python"
    const child = execFile(python, ["-X", "utf8", "-c", curate], {
      cwd: path.resolve(process.cwd(), "../backend"),
      maxBuffer: 256 * 1024 * 1024,
      signal,
    }, (error, output) => {
      if (error) reject(error)
      else resolve(output)
    })
    child.stdin!.on("error", reject)
    child.stdin!.end(JSON.stringify({ rows, cutoff, target }))
  })
}

export async function GET(request: NextRequest) {
  const upstream = await collectMeasurements(request)
  if (!upstream.ok || !upstream.body || !upstream.headers.get("content-type")?.includes("text/event-stream")) {
    return upstream
  }
  const cutoff = request.nextUrl.searchParams.get("threshold") ?? "10000"
  const target = (request.nextUrl.searchParams.get("uniprot_id") ?? "P43490").trim().toUpperCase()
  let pending = ""
  const curated = upstream.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream({
    async transform(chunk: string, controller: TransformStreamDefaultController<string>) {
      pending += chunk
      let end
      while ((end = pending.indexOf("\n\n")) !== -1) {
        const frame = pending.slice(0, end)
        pending = pending.slice(end + 2)
        let payload
        try {
          payload = frame.startsWith("data:") ? JSON.parse(frame.slice(5)) : null
        } catch {
          controller.enqueue('data: {"type":"error","message":"ChEMBL returned a malformed collection event. Please retry."}\n\n')
          controller.terminate()
          return
        }
        // B1 counts exclusions before it discards measurements and groups.
        // An empty curated array can therefore carry a nonempty audit.
        if (payload?.type !== "result" || (
          payload.summary?.aggregation_policy === "target_canonical_smiles_agreement_exact_median_v1" &&
          payload.summary?.qualifier_policy === "directional_bounds_v1" &&
          Array.isArray(payload.data) &&
          payload.data.every((row: { curated_smiles?: unknown, activity_measurements?: unknown } | null) =>
            typeof row?.curated_smiles === "string" && Array.isArray(row.activity_measurements) &&
            row.activity_measurements.length > 0)
        )) {
          controller.enqueue(frame + "\n\n")
          continue
        }
        controller.enqueue('data: {"type":"progress","message":"Curating structures and aggregating measurements…"}\n\n')
        try {
          const result = await curateResult(payload.data, cutoff, target, request.signal)
          controller.enqueue("data: " + result + "\n\n")
        } catch {
          controller.enqueue('data: {"type":"error","message":"Could not curate the collected measurements. Please retry."}\n\n')
        }
      }
    },
  })).pipeThrough(new TextEncoderStream())
  return new Response(curated, { headers: upstream.headers })
}
