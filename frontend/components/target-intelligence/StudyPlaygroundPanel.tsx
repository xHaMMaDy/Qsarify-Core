"use client"

import { useCallback, useEffect, useState } from "react"
import { CircleAlert, ExternalLink, FlaskConical, Loader2, Play, RotateCcw, ShieldCheck } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"

type DetectedProfile = { model_type?: string; feature_count?: number; has_predict?: boolean; has_predict_proba?: boolean; pipeline_steps?: string[] }
type Deployment = { id: string; workspace_id: string; name: string; status: string; task_type: string; architecture: string; model_family: string; target_vocabulary?: string[]; model_card?: { detected_profile?: DetectedProfile } }
type PredictionPayload = { deployment?: Record<string, unknown>; results?: Array<Record<string, unknown>> }

function errorText(reason: unknown) { return reason instanceof ApiRequestError ? reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "") : reason instanceof Error ? reason.message : "The prediction action could not be completed" }

export default function StudyPlaygroundPanel({ workspaceId }: { workspaceId: string }) {
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [deploymentId, setDeploymentId] = useState("")
  const [smiles, setSmiles] = useState("CCO")
  const [target, setTarget] = useState("")
  const [result, setResult] = useState<PredictionPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [profileConfirmOpen, setProfileConfirmOpen] = useState(false)
  const [profileAcknowledged, setProfileAcknowledged] = useState(false)

  const load = useCallback(async () => {
    try {
      const response = await fetchJson<{ deployments: Deployment[] }>(`/api/target-intelligence/deployments?workspace_id=${workspaceId}`, { cache: "no-store" })
      const available = (response.deployments || []).filter((item) => item.status === "ready")
      setDeployments(available)
      setDeploymentId((current) => current && available.some((item) => item.id === current) ? current : available[0]?.id || "")
    } catch (reason) { setError(errorText(reason)) } finally { setLoading(false) }
  }, [workspaceId])

  useEffect(() => { void load() }, [load])
  const selected = deployments.find((item) => item.id === deploymentId)
  const profile = selected?.model_card?.detected_profile || {}
  const profileComplete = Boolean(profile?.model_type && profile?.has_predict && Number(profile.feature_count || 0) > 0)

  async function predict(allowIncompleteProfile = false) {
    if (!selected) return
    if (!profileComplete && !profileAcknowledged && !allowIncompleteProfile) { setProfileConfirmOpen(true); return }
    setBusy(true); setError(null); setResult(null)
    try {
      const rows = smiles.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)
      setResult(await fetchJson<PredictionPayload>(`/api/target-intelligence/workspaces/${workspaceId}/deployments/${selected.id}/predict`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ smiles: rows, target_identity: target || undefined }) }))
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading Study deployments…</div>
  return <>
    <div className="space-y-5">
      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><div className="flex items-start gap-3"><FlaskConical className="mt-0.5 h-5 w-5 text-violet-300" /><div><p className="font-semibold text-violet-100">Study Model Playground</p><p className="mt-1 text-xs leading-5 text-stone-400">Run single or bulk predictions against an approved deployment. The detected model profile and target vocabulary remain visible.</p></div></div></div>
      {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      {!deployments.length ? <div className="rounded-2xl border border-dashed border-stone-700 p-8 text-center"><CircleAlert className="mx-auto h-6 w-6 text-amber-300" /><p className="mt-3 font-semibold text-stone-200">No ready deployment</p><p className="mt-2 text-sm leading-6 text-stone-500">Approve a candidate and create a deployment before running predictions.</p></div> : <>
        <label className="block text-sm font-semibold text-stone-200">Model deployment<select value={deploymentId} onChange={(event) => { setDeploymentId(event.target.value); setResult(null); setProfileAcknowledged(false) }} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-violet-400">{deployments.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.model_family.replaceAll("_", " ")}</option>)}</select></label>
        {selected && <><div className="grid gap-3 sm:grid-cols-4"><InfoCell label="Task" value={selected.task_type} /><InfoCell label="Architecture" value={selected.architecture.replaceAll("_", " ")} /><InfoCell label="Features" value={profile?.feature_count ? String(profile.feature_count) : "Unknown"} /><InfoCell label="Profile" value={profileComplete ? "Detected" : "Needs review"} tone={profileComplete ? "text-emerald-200" : "text-amber-200"} /></div><div className={`flex items-start gap-2 rounded-xl border p-3 text-xs leading-5 ${profileComplete ? "border-emerald-400/20 bg-emerald-500/5 text-emerald-100" : "border-amber-400/25 bg-amber-500/5 text-amber-100"}`}><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /><span>{profileComplete ? `Detected ${profile.model_type}; probability output ${profile.has_predict_proba ? "available" : "not available"}. Pipeline: ${(profile.pipeline_steps || []).join(", ") || "direct estimator"}.` : "The deployment profile is incomplete. Prediction requires explicit acknowledgement and may remain unavailable until the owner confirms the scientific schema."}</span></div></>}
        <div className="grid gap-5 md:grid-cols-[1fr_0.7fr]"><label className="block text-sm font-semibold text-stone-200">SMILES input <span className="font-normal text-stone-500">(one per line)</span><textarea value={smiles} onChange={(event) => setSmiles(event.target.value)} rows={8} className="mt-2 w-full rounded-2xl border border-stone-700 bg-stone-950 p-4 font-mono text-sm text-white outline-none focus:border-violet-400" /></label><div className="space-y-4"><label className="block text-sm font-semibold text-stone-200">Target identity <span className="font-normal text-stone-500">(pooled only)</span><select value={target} onChange={(event) => setTarget(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white"><option value="">Select target</option>{(selected?.target_vocabulary || []).map((item) => <option key={item} value={item}>{item}</option>)}</select></label><button type="button" onClick={() => void predict()} disabled={busy || !selected || !smiles.trim()} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}Run prediction</button><a href="/ModelPlayground" className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-stone-500 hover:text-white">Open full Model Playground <ExternalLink className="h-3.5 w-3.5" /></a></div></div>
        {result && <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-4"><div className="flex items-center gap-2 text-sm font-semibold text-emerald-100"><RotateCcw className="h-4 w-4" />Prediction results</div><pre className="mt-3 max-h-96 overflow-auto text-xs leading-6 text-emerald-100">{JSON.stringify(result, null, 2)}</pre></div>}
      </>}
    </div>
    <InAppConfirmDialog open={profileConfirmOpen} title="Confirm this model profile?" description="The deployment did not expose a complete feature profile. QSARify will not silently infer descriptors or target semantics. Acknowledgement allows one prediction attempt to continue, but the result must still be interpreted with the published model card." confirmLabel="Acknowledge and continue" busy={busy} onCancel={() => { if (!busy) setProfileConfirmOpen(false) }} onConfirm={() => { setProfileAcknowledged(true); setProfileConfirmOpen(false); void predict(true) }} />
  </>
}

function InfoCell({ label, value, tone = "text-stone-100" }: { label: string; value: string; tone?: string }) { return <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3"><p className="text-xs text-stone-500">{label}</p><p className={`mt-1 text-sm font-semibold capitalize ${tone}`}>{value}</p></div> }
