// File: app/DataCollection/sseClient.ts
// Drop-in client helpers for the Data Collection page
// Usage shown at bottom.

export type LogEntry = { type: "info" | "success" | "error"; text: string }

/**
 * Open an SSE connection to our Next proxy which forwards to Flask.
 * It emits normal `message` events (progress) and a final custom `end` event.
 */
export function startChemblRun(
  params: { uniprot_id: string; activity_type: string; threshold: number },
  onMessage: (payload: any) => void,
  onEnd: () => void,
  onError: (err: unknown) => void
) {
  const query = new URLSearchParams({
    uniprot_id: params.uniprot_id,
    activity_type: params.activity_type,
    threshold: String(params.threshold ?? 10000),
  })

  const url = `/api/chembl-data-stream?${query.toString()}`
  const es = new EventSource(url)
  let finished = false

  // Normal progress lines arrive on the default "message" event
  es.addEventListener("message", (e) => {
    try {
      const data = JSON.parse(e.data)
      onMessage(data)
    } catch {
      // if backend sends plain text lines, forward as-is
      onMessage(e.data)
    }
  })

  // Our proxy sends this once at the very end (success path)
  es.addEventListener("end", () => {
    finished = true
    try { es.close() } catch {}
    onEnd()
  })

  es.onerror = (err) => {
    // Browsers fire onerror on *any* close; only show if not finished
    if (!finished) onError(err)
    try { es.close() } catch {}
  }

  return () => {
    try { es.close() } catch {}
  }
}

/* ------------------- Example integration in your page -------------------

// 1) import the helper
import { startChemblRun, type LogEntry } from "./sseClient"

export default function DataCollectionPage() {
  const [logs, setLogs] = useState<LogEntry[]>([])
  const [running, setRunning] = useState(false)

  function append(entry: LogEntry) {
    setLogs((prev) => [...prev, entry])
  }

  function handleRun(uniprot_id: string, activity_type: string, threshold: number) {
    setLogs([])
    setRunning(true)

    const stop = startChemblRun(
      { uniprot_id, activity_type, threshold },
      // onMessage
      (payload) => {
        // The Flask app may send either JSON objects with {message, level}
        // or plain strings. Normalize here.
        if (typeof payload === "string") {
          append({ type: "info", text: payload })
        } else if (payload && typeof payload === "object") {
          const level = (payload.level as LogEntry["type"]) || "info"
          const text = payload.message ?? JSON.stringify(payload)
          append({ type: level, text })
        }
      },
      // onEnd
      () => {
        append({ type: "success", text: "Run finished." })
        setRunning(false)
      },
      // onError
      (err) => {
        append({ type: "error", text: "Connection error occurred" })
        setRunning(false)
      }
    )

    // Optional: store `stop` if you want a Cancel button
  }

  // ...your JSX that calls handleRun(...) when clicking the Run button
}

*/
