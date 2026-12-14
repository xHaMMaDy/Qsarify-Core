"use client"

import { useCallback, useEffect, useState } from "react"
import { Check, CircleAlert, Download, FileCheck2, Loader2, X } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import type { StudyWorkspacePayload } from "@/lib/target-intelligence/workspace-types"

type Artifact = { id: string; own_artifact: boolean; workspace_id: string; root_run_id: string; attempt_count: number; workspace_target_id: string | null; model_family: string; status: string; task_type: string; architecture: string; metrics: Record<string, unknown>; applicability_domain: Record<string, unknown>; model_card: Record<string, unknown>; target_vocabulary?: string[]; created_at: string; approved_at?: string | null }
function sourceLabel(item: Artifact) {
  const scope = item.workspace_target_id ? "Target " + item.workspace_target_id : "Pooled targets"
  return item.root_run_id ? `Run ${item.root_run_id} · Attempt ${item.attempt_count} · ${scope}` : "Run details unavailable"
}

function errorText(reason: unknown) { return reason instanceof ApiRequestError ? reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "") : reason instanceof Error ? reason.message : "The candidate review action could not be completed" }
function label(value: string) { return value.replaceAll("_", " ") }
const metricLabels: Record<string, string> = {
  mcc: "MCC", r2: "R²", rmse: "RMSE", mae: "MAE", roc_auc: "ROC AUC", pr_auc: "PR AUC", f1: "F1",
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function metricValue(value: unknown): React.ReactNode {
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "Unavailable"
  if (typeof value === "string" && value.trim()) return value
  if (typeof value === "boolean") return value ? "Yes" : "No"
  if (Array.isArray(value) && value.length) {
    return <ul className="list-inside list-disc">{value.map((item, index) => <li key={index}>{metricValue(item)}</li>)}</ul>
  }
  if (isRecord(value) && Object.keys(value).length) {
    return <dl className="space-y-1 text-sm">{Object.entries(value).map(([key, item]) => (
      <div key={key}>
        <dt className="font-normal text-stone-400">{label(key)}</dt>
        <dd className="ml-2">{metricValue(item)}</dd>
      </div>
    ))}</dl>
  }
  return "Unavailable"
}

function CandidateMetrics({ artifact }: { artifact: Artifact }) {
  const card = artifact.model_card || {}
  const metrics = artifact.metrics || {}
  const selection = isRecord(card.selection) ? card.selection : null
  const partition = isRecord(selection?.partition) ? selection.partition : null
  const criterion = selection?.criterion
  const known = selection?.role === "exploratory_model_selection" && selection.independent_evaluation === false
    && selection.direction === "maximize"
    && ((criterion === "mcc" && artifact.task_type === "classification") || (criterion === "r2" && artifact.task_type === "regression"))
    && partition?.method === "GroupShuffleSplit" && partition.grouping === "RDKit Bemis-Murcko"
    && partition.code === "test" && typeof partition.schema_version === "string"
    && typeof partition.seed === "number" && typeof partition.comparison_records === "number"
  const keys = known ? [criterion, ...Object.keys(metrics).filter(key => key !== criterion)] : Object.keys(metrics)
  return <>
    <div className="mt-4 rounded-xl border border-amber-400/25 bg-amber-500/5 p-3 text-sm leading-5 text-amber-100">
      {known ? <>
        <p className="font-semibold">Exploratory model selection · Rank by highest {metricLabels[criterion]}</p>
        <p>One scaffold-disjoint split guides selection. These scores cannot independently estimate the selected model’s performance.</p>
        {typeof selection.unavailable_reason === "string" ? <p>{selection.unavailable_reason}</p> : null}
        {Array.isArray(selection.tied_best_models) && selection.tied_best_models.length > 1 && selection.tie_break === "first_requested"
          ? <p>The top scores tied. Request order determined which family was listed first.</p> : null}
      </> : <p>Score provenance unavailable. Independent performance has not been established.</p>}
    </div>
    <dl className="mt-3 grid grid-cols-2 gap-2">
      {keys.map(key => (
        <div key={key} className="min-w-0 break-words rounded-xl border border-stone-800 bg-stone-950/50 p-3">
          <dt className="text-xs capitalize text-stone-400">{Object.hasOwn(metricLabels, key) ? metricLabels[key] : label(key)}</dt>
          <dd className="mt-1 font-semibold text-stone-100">{metricValue(metrics[key])}</dd>
        </div>
      ))}
    </dl>
    <div className="mt-3 text-xs leading-5 text-stone-400">
      Training rows {metricValue(card.train_records)} · {known
        ? <>Comparison rows {partition.comparison_records} · Scaffold split seed {partition.seed}</>
        : <>Other rows {metricValue(card.test_records)}</>} · Scaffolds {metricValue(card.scaffold_count)}
    </div>
  </>
}

export default function StudyCandidateReviewPanel(props: { workspaceId: string; payload: StudyWorkspacePayload }) {
  return <Panel key={props.workspaceId} {...props} />
}

function Panel({ workspaceId, payload }: { workspaceId: string; payload: StudyWorkspacePayload }) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<{ artifact: Artifact; status: "approved" | "rejected" } | null>(null)

  const load = useCallback(async () => { try { const result = await fetchJson<{ artifacts: Artifact[] }>(`/api/target-intelligence/workspaces/${workspaceId}/artifacts`, { cache: "no-store" }); setArtifacts(result.artifacts || []) } catch (reason) { setArtifacts([]); setError(errorText(reason)) } finally { setLoading(false) } }, [workspaceId])
  useEffect(() => { void load() }, [load])

  const canReview = ["owner", "admin", "reviewer"].includes(String(payload.role))
  async function review() {
    if (!pending || !canReview || !artifacts.includes(pending.artifact)) return
    setBusy(true); setError(null)
    try { const result = await fetchJson<{ artifact: Artifact }>(`/api/target-intelligence/workspaces/${workspaceId}/artifacts`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ artifact_id: pending.artifact.id, status: pending.status }) }); setArtifacts((current) => current.map((item) => item.id === pending.artifact.id ? { ...item, ...result.artifact } : item)); setPending(null) } catch (reason) { setPending(null); setArtifacts([]); setError(errorText(reason)); await load() } finally { setBusy(false) }
  }

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />Loading model candidates…</div>
  const reviewable = artifacts.filter((artifact) => ["trained", "ready_for_review"].includes(artifact.status))
  return <>
    <div className="space-y-5">
      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><div className="flex items-start gap-3"><FileCheck2 className="mt-0.5 h-5 w-5 text-violet-300" /><div><p className="font-semibold text-violet-100">Candidate review gate · Study history</p><p className="mt-1 text-xs leading-5 text-stone-400">Review metrics and applicability-domain summaries before approving a model for deployment. Ranking does not approve or deploy a model.</p></div></div></div>
      {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      {!artifacts.length ? <div className="min-w-0 rounded-2xl border border-dashed border-stone-700 p-8 text-center"><CircleAlert className="mx-auto h-6 w-6 text-amber-300" /><p className="mt-3 font-semibold text-stone-200">No model candidates yet</p><p className="mt-2 text-sm leading-6 text-stone-500">Complete a confirmed training run. Candidates will appear here as ready_for_review.</p></div> : <div className="grid gap-4 lg:grid-cols-2">{artifacts.map((artifact) => {
        const isReviewable = canReview && ["trained", "ready_for_review"].includes(artifact.status)
        const canDownload = payload.role === "admin" || (payload.role === "owner" && artifact.own_artifact !== false)
        return <article key={artifact.id} className="min-w-0 break-words rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold capitalize text-stone-100">{label(artifact.model_family)}</h3><p className="mt-1 text-xs capitalize text-stone-500">{label(artifact.architecture)} · {artifact.task_type} · {new Date(artifact.created_at).toLocaleString()}</p></div><span className={`rounded-lg border px-2 py-1 text-[11px] font-semibold capitalize ${artifact.status === "approved" ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : artifact.status === "rejected" ? "border-stone-700 text-stone-500" : "border-amber-400/30 bg-amber-500/10 text-amber-200"}`}>{label(artifact.status)}</span></div>
          <p className="mt-2 break-all text-xs text-stone-300">{sourceLabel(artifact)}</p>
          <CandidateMetrics artifact={artifact} />
          <div className="mt-4 flex flex-wrap gap-2">{isReviewable && <><button type="button" onClick={() => setPending({ artifact, status: "approved" })} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"><Check className="h-3.5 w-3.5" />Approve for deployment</button><button type="button" onClick={() => setPending({ artifact, status: "rejected" })} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-rose-400/40 hover:text-rose-200 disabled:opacity-50"><X className="h-3.5 w-3.5" />Reject</button></>}{canDownload && <><a href={`/api/target-intelligence/workspaces/${workspaceId}/artifacts/${artifact.id}/download?kind=model`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-violet-400/40 hover:text-white"><Download className="h-3.5 w-3.5" />Download model</a><a href={`/api/target-intelligence/workspaces/${workspaceId}/artifacts/${artifact.id}/download?kind=manifest`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-violet-400/40 hover:text-white">Manifest</a><a href={`/api/target-intelligence/workspaces/${workspaceId}/artifacts/${artifact.id}/download?kind=bundle`} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-violet-400/40 hover:text-white">Bundle</a></>}</div>
        </article>
      })}</div>}
      <p className="text-xs text-stone-500">{reviewable.length} candidate{reviewable.length === 1 ? "" : "s"} awaiting review · {payload.summary.target_count} Study target{payload.summary.target_count === 1 ? "" : "s"}</p>
    </div>
    <InAppConfirmDialog open={canReview && Boolean(pending)} title={pending?.status === "approved" ? "Approve this model candidate?" : "Reject this model candidate?"} description={pending?.status === "approved" ? "Approval makes this immutable artifact eligible for the deployment step. It does not publish a public URL automatically." : "Rejection keeps the candidate in Study history but prevents deployment through the normal workflow."} confirmLabel={pending?.status === "approved" ? "Approve candidate" : "Reject candidate"} destructive={pending?.status === "rejected"} busy={busy} onCancel={() => { if (!busy) setPending(null) }} onConfirm={() => void review()}>{pending && <p className="break-all text-sm">{label(pending.artifact.model_family)} · {sourceLabel(pending.artifact)}</p>}</InAppConfirmDialog>
  </>
}
