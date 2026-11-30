"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { AlertTriangle, BrainCircuit, CheckCircle2, FlaskConical, Layers, Loader2, ShieldCheck, Sparkles } from "lucide-react"
import SafeUploadedModelRegistry from "@/components/target-intelligence/SafeUploadedModelRegistry"

type Deployment = {
  id: string
  workspace_id: string
  name: string
  status: string
  task_type: "regression" | "classification"
  architecture: "separate_models" | "pooled_multitarget"
  model_family: string
  target_vocabulary: string[]
  model_card?: { train_records?: number; test_records?: number; scaffold_count?: number; best_model?: string }
  deployed_at: string
}

type PredictionResult = {
  index: number
  smiles: string
  target_identity?: string | null
  prediction?: string | number
  probability_active?: number | null
  confidence?: number | null
  applicability_domain?: { status?: string; max_similarity?: number | null }
  error?: string
}

function deploymentLabel(deployment: Deployment) {
  return `${deployment.name} · ${deployment.architecture === "pooled_multitarget" ? "pooled" : "target-specific"}`
}

export default function WorkspaceModelPlayground() {
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState("")
  const [mode, setMode] = useState<"single" | "bulk">("single")
  const [singleSmiles, setSingleSmiles] = useState("CC(=O)Oc1ccccc1C(=O)O")
  const [bulkSmiles, setBulkSmiles] = useState("")
  const [targetIdentity, setTargetIdentity] = useState("")
  const [results, setResults] = useState<PredictionResult[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function loadDeployments() {
    setLoading(true)
    try {
      const response = await fetch("/api/target-intelligence/deployments", { cache: "no-store" })
      const payload = await response.json().catch(() => ({}))
      if (response.status === 401) {
        setDeployments([])
        return
      }
      if (!response.ok) throw new Error(payload.error || "Unable to load deployed workspace models")
      const available = Array.isArray(payload.deployments) ? payload.deployments as Deployment[] : []
      setDeployments(available)
      setSelectedId((current) => current && available.some((item) => item.id === current) ? current : available[0]?.id || "")
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load deployed workspace models")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void loadDeployments() }, [])

  const selectedDeployment = useMemo(() => deployments.find((item) => item.id === selectedId) || null, [deployments, selectedId])
  const requiresTarget = selectedDeployment?.architecture === "pooled_multitarget"

  useEffect(() => {
    if (!requiresTarget) setTargetIdentity("")
    else if (selectedDeployment && !selectedDeployment.target_vocabulary.includes(targetIdentity)) setTargetIdentity(selectedDeployment.target_vocabulary[0] || "")
  }, [requiresTarget, selectedDeployment, targetIdentity])

  async function predict() {
    if (!selectedDeployment) return
    const smiles = mode === "single" ? [singleSmiles.trim()] : bulkSmiles.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
    if (!smiles.length || smiles.some((value) => !value)) { setError("Enter at least one SMILES string."); return }
    if (requiresTarget && !targetIdentity) { setError("Choose a trained target identity before predicting."); return }
    setBusy(true); setError(null); setResults([])
    try {
      const response = await fetch(`/api/target-intelligence/workspaces/${selectedDeployment.workspace_id}/deployments/${selectedDeployment.id}/predict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ smiles, target_identity: requiresTarget ? targetIdentity : undefined }),
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || "Prediction failed")
      setResults(Array.isArray(payload.results) ? payload.results : [])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Prediction failed")
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
    <section className="rounded-3xl border border-rose-400/25 bg-stone-950/90 p-5 shadow-2xl sm:p-7" aria-labelledby="workspace-playground-title">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-rose-400/30 bg-rose-500/10 text-rose-200"><Sparkles className="h-5 w-5" /></span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-300">Workspace models</p>
            <h2 id="workspace-playground-title" className="mt-1 text-2xl font-semibold text-white">Approved QSAR Playground</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-400">Run single or bulk predictions with models approved from a Target Modeling Workspace. Arbitrary pickle uploads remain disabled.</p>
          </div>
        </div>
        <Link href="/TargetModelingWorkspace" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-400/30 px-3 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-500/10">Open study workspace</Link>
      </div>

      {loading ? <div className="mt-6 rounded-2xl border border-stone-800 bg-stone-900/60 p-6 text-sm text-stone-400">Loading approved workspace models…</div> : deployments.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-stone-700 bg-stone-900/40 p-7 text-center"><BrainCircuit className="mx-auto h-8 w-8 text-rose-300" /><p className="mt-3 font-semibold text-stone-200">No approved workspace model is deployed yet</p><p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-stone-500">Train and review a model in the Target Modeling Workspace, then approve deployment before it appears here.</p></div>
      ) : selectedDeployment ? (
        <>
          <div className="mt-6 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
            <label className="block text-sm font-medium text-stone-300">Deployed model<select value={selectedId} onChange={(event) => { setSelectedId(event.target.value); setResults([]) }} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-stone-100 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30">{deployments.map((item) => <option key={item.id} value={item.id}>{deploymentLabel(item)} · {item.model_family}</option>)}</select></label>
            <div className="flex flex-wrap items-end gap-2"><span className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/5 px-3 text-xs font-semibold text-emerald-200"><ShieldCheck className="h-4 w-4" />Ready · {selectedDeployment.task_type}</span><button type="button" onClick={() => void loadDeployments()} className="min-h-11 rounded-xl border border-stone-700 px-3 text-sm text-stone-300 hover:bg-stone-800" aria-label="Refresh deployed models">Refresh</button></div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border border-stone-800 bg-stone-900/50 p-2" role="tablist" aria-label="Prediction mode"><button type="button" role="tab" aria-selected={mode === "single"} onClick={() => setMode("single")} className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${mode === "single" ? "bg-violet-500/15 text-violet-200" : "text-stone-500 hover:text-stone-200"}`}><FlaskConical className="h-4 w-4" />Single compound</button><button type="button" role="tab" aria-selected={mode === "bulk"} onClick={() => setMode("bulk")} className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold ${mode === "bulk" ? "bg-violet-500/15 text-violet-200" : "text-stone-500 hover:text-stone-200"}`}><Layers className="h-4 w-4" />Bulk prediction</button></div>
          <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(230px,0.35fr)]">
            <label className="block text-sm font-medium text-stone-300">{mode === "single" ? "SMILES" : "SMILES list — one per line"}{mode === "single" ? <input value={singleSmiles} onChange={(event) => setSingleSmiles(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 font-mono text-sm text-stone-100 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30" placeholder="CCO" aria-label="Single compound SMILES" /> : <textarea value={bulkSmiles} onChange={(event) => setBulkSmiles(event.target.value)} rows={5} className="mt-2 w-full resize-y rounded-xl border border-stone-700 bg-stone-900 px-3 py-3 font-mono text-sm text-stone-100 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30" placeholder={'CCO\nCCN\nc1ccccc1'} aria-label="Bulk compound SMILES" />}</label>
            <div className="space-y-4">{requiresTarget ? <label className="block text-sm font-medium text-stone-300">Target identity<select value={targetIdentity} onChange={(event) => setTargetIdentity(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-stone-100 focus:border-violet-400 focus:outline-none focus:ring-2 focus:ring-violet-400/30" aria-label="Target identity for pooled model">{selectedDeployment.target_vocabulary.map((target) => <option key={target} value={target}>{target}</option>)}</select><span className="mt-1 block text-xs leading-5 text-stone-500">Required because this pooled model was trained with a frozen categorical target vocabulary.</span></label> : <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3 text-xs leading-5 text-stone-500">Target-specific model: target identity is fixed by the deployed artifact.</div>}<button type="button" onClick={() => void predict()} disabled={busy} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50">{busy ? <><Loader2 className="h-4 w-4 animate-spin" />Predicting…</> : "Run prediction"}</button></div>
          </div>
          {error && <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-200" role="alert"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{error}</div>}
          {results.length > 0 && <div className="mt-6" aria-live="polite"><div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-stone-400">Prediction results</h3><span className="text-xs text-stone-500">{results.length} row{results.length === 1 ? "" : "s"}</span></div><div className="mt-3 space-y-2">{results.map((result) => <div key={`${result.index}-${result.smiles}`} className={`rounded-2xl border p-4 ${result.error ? "border-rose-400/25 bg-rose-500/5" : "border-stone-800 bg-stone-900/60"}`}><div className="flex flex-wrap items-center justify-between gap-3"><span className="max-w-[70%] truncate font-mono text-xs text-stone-400" title={result.smiles}>{result.smiles}</span>{result.error ? <span className="text-sm text-rose-200">{result.error}</span> : <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-200"><CheckCircle2 className="h-4 w-4" />{String(result.prediction)}</span>}</div>{!result.error && <div className="mt-3 flex flex-wrap gap-2 text-xs text-stone-400">{result.probability_active !== undefined && result.probability_active !== null && <span className="rounded-lg border border-stone-700 px-2 py-1">Active probability: {(result.probability_active * 100).toFixed(1)}%</span>}{result.confidence !== undefined && result.confidence !== null && <span className="rounded-lg border border-stone-700 px-2 py-1">Confidence: {(result.confidence * 100).toFixed(1)}%</span>}{result.applicability_domain?.status && <span className="rounded-lg border border-rose-400/25 px-2 py-1 text-rose-200">AD: {result.applicability_domain.status}{result.applicability_domain.max_similarity !== null && result.applicability_domain.max_similarity !== undefined ? ` · ${result.applicability_domain.max_similarity.toFixed(3)}` : ""}</span>}</div>}</div>)}</div></div>}
          <p className="mt-5 text-xs leading-5 text-stone-500">Predictions are screening outputs tied to this approved artifact and its model card. They do not establish clinical, regulatory, or OECD validity.</p>
        </>
      ) : null}
    </section>
    <SafeUploadedModelRegistry />
    </>
  )
}
