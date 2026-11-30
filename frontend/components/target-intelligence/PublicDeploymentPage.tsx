"use client"

import { useEffect, useState } from "react"
import { CircleAlert, FlaskConical, Loader2, Sparkles } from "lucide-react"

type Deployment = {
  id: string
  name: string
  display_name?: string | null
  description?: string | null
  scientific_notes?: string | null
  task_type: string
  architecture: string
  model_family: string
  target_vocabulary: string[]
  model_card: Record<string, unknown>
  public_batch_limit: number
  allow_public_download?: boolean
}

function label(value: string) { return value.replaceAll("_", " ") }

export default function PublicDeploymentPage({ deploymentId }: { deploymentId: string }) {
  const [deployment, setDeployment] = useState<Deployment | null>(null)
  const [smiles, setSmiles] = useState("CCO")
  const [target, setTarget] = useState("")
  const [result, setResult] = useState<Record<string, unknown> | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    fetch(`/api/public/deployments/${deploymentId}`, { cache: "no-store", signal: controller.signal }).then(async (response) => {
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || "Deployment not found")
      setDeployment(payload.deployment)
    }).catch((reason) => setError(reason instanceof DOMException && reason.name === "AbortError" ? "Public deployment lookup timed out. Please retry." : reason instanceof Error ? reason.message : "Deployment not found")).finally(() => { window.clearTimeout(timeout); setLoading(false) })
    return () => { window.clearTimeout(timeout); controller.abort() }
  }, [deploymentId])

  async function predict() {
    if (!deployment) return
    setBusy(true); setError(null); setResult(null)
    try {
      const rows = smiles.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
      const response = await fetch(`/api/public/deployments/${deploymentId}/predict`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ smiles: rows, target_identity: target || undefined }) })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || "Prediction failed")
      setResult(payload)
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Prediction failed") } finally { setBusy(false) }
  }

  if (loading) return <main className="min-h-screen bg-stone-950 px-4 py-16 text-stone-200"><div className="mx-auto flex max-w-3xl items-center justify-center rounded-3xl border border-stone-800 p-12"><Loader2 className="mr-3 h-5 w-5 animate-spin text-rose-300" />Loading deployment…</div></main>
  return <main className="min-h-screen bg-stone-950 px-4 py-12 text-stone-200 sm:px-6 lg:px-8"><div className="mx-auto max-w-4xl"><div className="rounded-3xl border border-stone-800 bg-stone-900/60 p-6 shadow-2xl sm:p-9"><div className="flex items-start gap-4"><span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-500/10 text-rose-300"><FlaskConical className="h-6 w-6" /></span><div className="min-w-0 flex-1"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-300">QSARify public deployment</p><h1 className="mt-2 text-3xl font-semibold text-white">{deployment?.display_name || deployment?.name || "Model deployment"}</h1><p className="mt-2 text-sm text-stone-400">{deployment ? `${label(deployment.model_family)} · ${label(deployment.task_type)} · ${label(deployment.architecture)}` : ""}</p></div></div>{error && <p className="mt-6 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}{deployment && <><p className="mt-7 max-w-2xl text-sm leading-6 text-stone-300">{deployment.description || "Run predictions against this owner-published QSAR model."}</p><div className="mt-7 grid gap-5 md:grid-cols-[1fr_0.75fr]"><label className="block text-sm font-semibold text-stone-200">SMILES input <span className="font-normal text-stone-500">(one per line, max {deployment.public_batch_limit})</span><textarea value={smiles} onChange={(event) => setSmiles(event.target.value)} rows={8} className="mt-2 w-full rounded-2xl border border-stone-700 bg-stone-950 p-4 font-mono text-sm text-white outline-none focus:border-rose-400" /></label><div className="space-y-4"><label className="block text-sm font-semibold text-stone-200">Target identity <span className="font-normal text-stone-500">(pooled models only)</span><select value={target} onChange={(event) => setTarget(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-950 px-3 text-sm text-white outline-none focus:border-rose-400"><option value="">Select target</option>{(deployment.target_vocabulary || []).map((item) => <option key={item} value={item}>{item}</option>)}</select></label><div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4 text-xs leading-5 text-stone-400"><Sparkles className="mb-2 h-4 w-4 text-stone-400" />The public page exposes prediction only. Model changes, training, metadata edits, and deployment controls remain owner-only.</div><button type="button" onClick={() => void predict()} disabled={busy || !smiles.trim()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Run prediction</button>{deployment.allow_public_download && <div className="border-t border-stone-800 pt-4"><p className="text-xs leading-5 text-stone-500">The owner enabled public artifact access for reproducibility.</p><div className="mt-2 flex flex-wrap gap-2"><a href={`/api/public/deployments/${deployment.id}/download?kind=model`} className="inline-flex min-h-10 items-center rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-violet-400/40 hover:text-white">Download model</a><a href={`/api/public/deployments/${deployment.id}/download?kind=manifest`} className="inline-flex min-h-10 items-center rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-violet-400/40 hover:text-white">Manifest</a></div></div>}</div></div>{result && <pre className="mt-7 max-h-96 overflow-auto rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-4 text-xs leading-6 text-emerald-100">{JSON.stringify(result, null, 2)}</pre>}</>}</div><p className="mt-5 flex items-center gap-2 text-xs text-stone-500"><CircleAlert className="h-3.5 w-3.5" />Research support only. Interpret predictions with the published model card and scientific notes.</p></div></main>
}
