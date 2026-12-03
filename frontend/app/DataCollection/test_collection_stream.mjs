import assert from "node:assert/strict"
import childProcess from "node:child_process"
import { registerHooks, syncBuiltinESMExports } from "node:module"
import test, { mock } from "node:test"

// Exercise the results route with an in-memory upstream instead of calling Flask.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@/app/api/chembl-data-stream/route") {
      return { url: "data:text/javascript,export const GET = request => request.upstream", shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const { GET: collect } = await import("./results/route.ts")
const request = {
  nextUrl: new URL("http://localhost/DataCollection/results?uniprot_id=TEST1&threshold=50"),
  signal: new AbortController().signal,
}

const summary = {
  aggregation_policy: "target_canonical_smiles_agreement_exact_median_v1",
  qualifier_policy: "directional_bounds_v1",
  input_rows: 9, invalid_activity_rows: 2, conflicting_duplicate_groups: 1, ambiguous_groups_dropped: 1,
}
const row = { curated_smiles: "CCO", activity_measurements: [{ standard_value: 10 }] }

async function replay(payload) {
  const frame = `data: ${JSON.stringify(payload)}\n\n`
  const upstream = new Response(frame, { headers: { "Content-Type": "text/event-stream" } })
  return { frame, output: await (await collect({ ...request, upstream })).text() }
}

test("B1 results preserve the complete frame and bypass the Python runner", async () => {
  const runner = mock.method(childProcess, "execFile", () => { throw new Error("unexpected Python launch") })
  syncBuiltinESMExports()
  try {
    for (const payload of [
      { type: "result", data: [row, { ...row, curated_smiles: "CCN" }], summary },
      { type: "result", data: [], summary: { ...summary, input_rows: 1, invalid_activity_rows: 1 } },
    ]) {
      const { output, frame } = await replay(payload)
      assert.equal(output, frame)
    }
    assert.equal(runner.mock.callCount(), 0)

    for (const legacy of [
      { type: "result", data: [{ standard_value: 10 }] },
      { type: "result", data: [row, { standard_value: 10 }], summary },
      { type: "result", data: [row], summary: { ...summary, qualifier_policy: "unknown" } },
      { type: "result", data: [row], summary: { ...summary, aggregation_policy: "unknown" } },
    ]) {
      const before = runner.mock.callCount()
      await replay(legacy)
      assert.equal(runner.mock.callCount(), before + 1)
    }
  } finally {
    runner.mock.restore()
    syncBuiltinESMExports()
  }
})

test("a split malformed frame delivers one error, closes the reader and cancels collection", { timeout: 3000 }, async () => {
  let cancelled = false
  const upstream = new Response(new ReadableStream({
    start(controller) {
      const encoder = new TextEncoder()
      controller.enqueue(encoder.encode('data: {"type":"progress"}\n\ndata: {"value":-'))
      controller.enqueue(encoder.encode('Infinity}\n\ndata: {"type":"result","data":[]}\n\n'))
    },
    cancel() { cancelled = true },
  }), { headers: { "Content-Type": "text/event-stream" } })
  const output = await (await collect({ ...request, upstream })).text()
  const events = output.trimEnd().split("\n\n").map(frame => JSON.parse(frame.slice(5)))
  assert.deepEqual(events.map(event => event.type), ["progress", "error"])
  assert.match(events[1].message, /malformed/)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(cancelled, true)
})

test("an upstream quota response passes through intact", async () => {
  const upstream = new Response("quota", { status: 429, headers: { "Retry-After": "60" } })
  assert.equal(await collect({ ...request, upstream }), upstream)
})
