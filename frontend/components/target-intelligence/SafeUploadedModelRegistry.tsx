"use client"

import { useCallback, useEffect, useState } from "react"
import { CheckCircle2, CircleAlert, FileKey2, Loader2, RefreshCw, UploadCloud } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { useAuth } from "@/lib/contexts/AuthContext"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"

type Model = {
  id: string
  display_name: string
  checksum_sha256: string
  artifact_size_bytes: number
  artifact_format: string
  capability_profile: { model_type?: string; feature_count?: number; has_predict?: boolean; has_predict_proba?: boolean; pipeline_steps?: string[] }
  metadata_confirmed: boolean
  status: string
  created_at: string
}

function errorText(reason: unknown) {
  if (reason instanceof ApiRequestError) return reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "")
  return reason instanceof Error ? reason.message : "The model registry action could not be completed"
}

export default function SafeUploadedModelRegistry() {
  const { user } = useAuth()
  const [models, setModels] = useState<Model[]>([])
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState("")
  const [features, setFeatures] = useState("[[0, 0, 0]]")
  const [predictionResult, setPredictionResult] = useState<Array<Record<string, unknown>> | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState("")
  const [confirmId, setConfirmId] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    setLoading(true)
    try {
      const result = await fetchJson<{ models: Model[] }>("/api/model-playground/uploaded-models", { cache: "no-store" })
      setModels(result.models || [])
      setSelectedId((current) => current || result.models?.[0]?.id || "")
    } catch (reason) { setError(errorText(reason)) } finally { setLoading(false) }
  }, [user])

  useEffect(() => { void load() }, [load])
  const selected = models.find((model) => model.id === selectedId)

  async function upload() {
    if (!file || busy) return
    setBusy(true); setError(null)
    try {
      const form = new FormData(); form.set("model", file, file.name); form.set("display_name", name.trim() || file.name)
      const result = await fetchJson<{ model: Model }>("/api/model-playground/uploaded-models", { method: "POST", body: form })
      setModels((current) => [result.model, ...current]); setSelectedId(result.model.id); setFile(null); setName("")
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  async function confirmProfile() {
    if (!confirmId) return
    setBusy(true); setError(null)
    try {
      const model = models.find((item) => item.id === confirmId)
      if (!model) return
      const result = await fetchJson<{ model: Model }>(`/api/model-playground/uploaded-models/${confirmId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metadata_confirmed: true, feature_schema: { detected_feature_count: model.capability_profile.feature_count || null, user_confirmed_input: "numeric_feature_vector" }, target_semantics: "User-confirmed model target semantics; inspect the uploaded model documentation before use." }) })
      setModels((current) => current.map((item) => item.id === confirmId ? { ...item, ...result.model } : item)); setConfirmId(null)
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  async function predict() {
    if (!selected) return
    setBusy(true); setError(null); setPredictionResult(null)
    try {
      const parsed = JSON.parse(features)
      const result = await fetchJson<{ results: Array<Record<string, unknown>> }>(`/api/model-playground/uploaded-models/${selected.id}/predict`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ features: parsed }) })
      setPredictionResult(result.results || [])
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  if (!user) return <div className="rounded-3xl border border-stone-800 bg-stone-950/70 p-5"><p className="text-sm text-stone-400">Sign in to register a PKL/joblib model for isolated inspection.</p></div>
  return <>
    <section className="rounded-3xl border border-stone-800 bg-stone-950/85 p-5 shadow-2xl sm:p-7" aria-labelledby="safe-model-registry-title">
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="flex items-start gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/10 text-violet-200"><FileKey2 className="h-5 w-5" /></span><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">Isolated model registry</p><h2 id="safe-model-registry-title" className="mt-1 text-2xl font-semibold text-white">Inspect a custom model safely</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-stone-400">Upload a PKL or joblib file for isolated capability inspection. The web process never deserializes the file, and prediction stays locked until you confirm the scientific input profile.</p></div></div><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:text-white disabled:opacity-50"><RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />Refresh</button></div>
      {error && <p className="mt-5 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      <div className="mt-6 grid gap-4 md:grid-cols-[1fr_0.65fr]"><div className="space-y-3"><label className="block text-sm font-semibold text-stone-200">Model file<input type="file" accept=".pkl,.joblib" onChange={(event) => setFile(event.target.files?.[0] || null)} className="mt-2 block w-full rounded-xl border border-stone-700 bg-stone-900 p-3 text-sm text-stone-300 file:mr-3 file:rounded-lg file:border-0 file:bg-violet-600 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white" /></label><label className="block text-sm font-semibold text-stone-200">Display name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="My QSAR model" className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white" /></label><button type="button" onClick={() => void upload()} disabled={busy || !file} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}<UploadCloud className="h-4 w-4" />Upload and inspect</button></div><div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 p-4 text-xs leading-5 text-amber-100"><CircleAlert className="mb-2 h-4 w-4 text-amber-300" />Custom models are treated as untrusted. Uploading does not make a model public, deployable, or trusted by QSARify.</div></div>
      {models.length > 0 && <div className="mt-7 space-y-3"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Your uploaded models</p>{models.map((model) => <article key={model.id} className={`rounded-2xl border p-4 ${selectedId === model.id ? "border-violet-400/40 bg-violet-500/5" : "border-stone-800 bg-stone-900/45"}`}><div className="flex flex-wrap items-start justify-between gap-3"><button type="button" onClick={() => { setSelectedId(model.id); setPredictionResult(null) }} className="text-left"><p className="font-semibold text-stone-100">{model.display_name}</p><p className="mt-1 text-xs text-stone-500">{model.artifact_format} · {Math.round(model.artifact_size_bytes / 1024)} KB · {model.capability_profile.model_type || "Unknown type"}</p></button><span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${model.metadata_confirmed ? "text-emerald-200" : "text-amber-200"}`}>{model.metadata_confirmed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}{model.metadata_confirmed ? "Profile confirmed" : "Profile needs confirmation"}</span></div>{selectedId === model.id && <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl border border-stone-800 bg-stone-950/50 p-3"><p className="text-xs text-stone-500">Feature count</p><p className="mt-1 font-semibold text-stone-100">{model.capability_profile.feature_count || "Unknown"}</p></div><div className="rounded-xl border border-stone-800 bg-stone-950/50 p-3"><p className="text-xs text-stone-500">Probability output</p><p className="mt-1 font-semibold text-stone-100">{model.capability_profile.has_predict_proba ? "Available" : "Not detected"}</p></div><div className="rounded-xl border border-stone-800 bg-stone-950/50 p-3"><p className="text-xs text-stone-500">Pipeline</p><p className="mt-1 truncate font-semibold text-stone-100">{model.capability_profile.pipeline_steps?.join(", ") || "Direct estimator"}</p></div></div>}{selectedId === model.id && !model.metadata_confirmed && <button type="button" onClick={() => setConfirmId(model.id)} disabled={busy} className="mt-4 min-h-10 rounded-xl border border-amber-400/30 px-3 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/10">Review and confirm input profile</button>}</article>)}</div>}
      {selected && selected.metadata_confirmed && <div className="mt-6 rounded-2xl border border-stone-800 bg-stone-900/50 p-4"><label className="block text-sm font-semibold text-stone-200">Numeric feature rows <span className="font-normal text-stone-500">(JSON, exactly {selected.capability_profile.feature_count || "the detected number of"} values per row)</span><textarea value={features} onChange={(event) => setFeatures(event.target.value)} rows={4} className="mt-2 w-full rounded-xl border border-stone-700 bg-stone-950 p-3 font-mono text-xs text-white" /></label><button type="button" onClick={() => void predict()} disabled={busy} className="mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Run isolated prediction</button>{predictionResult && <pre className="mt-4 max-h-72 overflow-auto rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3 text-xs leading-5 text-emerald-100">{JSON.stringify(predictionResult, null, 2)}</pre>}<p className="mt-2 text-xs text-stone-500">Inputs are validated against the detected feature count; the model file remains inside the isolated worker boundary.</p></div>}
    </section>
    <InAppConfirmDialog open={Boolean(confirmId)} title="Confirm this model input profile?" description="You are confirming the detected feature count and numeric feature-vector input. QSARify will not infer SMILES descriptors or target semantics for this uploaded model." confirmLabel="Confirm profile" busy={busy} onCancel={() => { if (!busy) setConfirmId(null) }} onConfirm={() => void confirmProfile()} />
  </>
}
