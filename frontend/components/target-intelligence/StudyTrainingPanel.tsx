"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Check, CircleAlert, FlaskConical, Loader2, LoaderCircle, RefreshCw, Square, Wifi, WifiOff } from "lucide-react"
import { getSupabase } from "@/lib/supabase/client"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import type { StudyWorkspacePayload } from "@/lib/target-intelligence/workspace-types"

type Dataset = { id: string; workspace_target_id: string; status: string; record_count: number | null; dataset_version: number; collection_config?: Record<string, unknown> }
type Run = { id: string; own_run: boolean; parent_run_id?: string | null; execution_scope?: string; dataset_ids: string[]; task_type: "classification" | "regression"; architecture: "separate_models" | "pooled_multitarget" | "both"; model_names: string[]; status: string; progress_stage: string; progress_percent: number; attempt_count: number; cancel_requested: boolean; queued_at?: string; max_attempts: number; result_summary?: Record<string, unknown>; artifact_ids?: string[]; publication_unverified?: boolean; last_error?: string | null; created_at: string; started_at?: string | null; completed_at?: string | null; expected_runtime_seconds?: number | null }
type Payload = { datasets: Dataset[]; runs: Run[] }

const MODELS = ["linear_regression", "logistic_regression", "random_forest", "extra_trees", "hist_gradient_boosting", "xgboost", "support_vector_machine", "neural_network"]
const ACTIVE = ["queued", "validating", "training", "evaluating", "cancelling", "retrying"]

function errorText(reason: unknown) { return reason instanceof ApiRequestError ? reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "") : reason instanceof Error ? reason.message : "The training action could not be completed" }
function label(value: string) { return value.replaceAll("_", " ") }
function formatDuration(seconds: number | null) {
  if (!Number.isFinite(seconds) || seconds === null || seconds < 0) return "Not available"
  const rounded = Math.floor(seconds)
  if (rounded < 60) return rounded + "s"
  const minutes = Math.floor(rounded / 60)
  if (minutes < 60) return minutes + "m " + String(rounded % 60).padStart(2, "0") + "s"
  return Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2, "0") + "m"
}
function elapsedSeconds(run: Run, now: number) {
  const started = Date.parse(run.started_at || run.queued_at || run.created_at)
  const finished = run.completed_at ? Date.parse(run.completed_at) : now
  if (!Number.isFinite(started)) return 0
  return Math.max(0, (finished - started) / 1000)
}
function etaLabel(run: Run, now: number) {
  const progress = Math.min(99, Math.max(1, Number(run.progress_percent || 0)))
  const elapsed = elapsedSeconds(run, now)
  const expected = Number(run.expected_runtime_seconds || 0)
  if (!expected || !elapsed || progress <= 0) return "Estimating..."
  const observedTotal = elapsed / (progress / 100)
  const remaining = Math.max(0, Math.max(expected, observedTotal) - elapsed)
  return remaining > 0 ? "~" + formatDuration(remaining) : "Finishing..."
}

export default function StudyTrainingPanel(props: { workspaceId: string; payload: StudyWorkspacePayload }) {
  return <Panel key={props.workspaceId} {...props} />
}

function Panel({ workspaceId, payload }: { workspaceId: string; payload: StudyWorkspacePayload }) {
  const [data, setData] = useState<Payload>({ datasets: [], runs: [] })
  const [selectedDatasets, setSelectedDatasets] = useState<string[]>([])
  const [taskType, setTaskType] = useState<"regression" | "classification">("regression")
  const [architecture, setArchitecture] = useState<"separate_models" | "pooled_multitarget" | "both">("separate_models")
  const [models, setModels] = useState<string[]>(["random_forest", "extra_trees"])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [realtime, setRealtime] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  const revision = useRef(0)
  const load = useCallback(async () => {
    const generation = ++revision.current
    try {
      const [datasets, runs] = await Promise.all([
        fetchJson<{ datasets: Dataset[] }>(`/api/target-intelligence/workspaces/${workspaceId}/datasets`, { cache: "no-store" }),
        fetchJson<{ runs: Run[] }>(`/api/target-intelligence/workspaces/${workspaceId}/training-runs`, { cache: "no-store" }),
      ])
      if (generation !== revision.current) return
      setData({ datasets: datasets.datasets || [], runs: runs.runs || [] })
    } catch (reason) { if (generation === revision.current) setError(errorText(reason)) } finally { if (generation === revision.current) setLoading(false) }
  }, [workspaceId])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const poll = (delay = 5000) => { timer = window.setTimeout(async () => { if (cancelled) return; await load(); poll(Math.min(30000, Math.round(delay * 1.5))) }, delay) }
    if (data.runs.some((run) => !run.parent_run_id && ACTIVE.includes(run.status))) poll()
    return () => { cancelled = true; if (timer) window.clearTimeout(timer) }
  }, [data.runs, load])
  useEffect(() => {
    let cancelled = false
    let channel: { unsubscribe: () => void } | null = null
    async function subscribe() {
      const supabase = await getSupabase()
      if (!supabase || cancelled) return
      const next = supabase.channel("study-training-events-" + workspaceId).on("postgres_changes", { event: "INSERT", schema: "public", table: "ti_job_events", filter: "workspace_id=eq." + workspaceId }, () => { void load() })
      channel = next
      next.subscribe((status: string) => { if (!cancelled) setRealtime(status === "SUBSCRIBED") })
    }
    void subscribe()
    return () => { cancelled = true; if (channel) void channel.unsubscribe() }
  }, [load, workspaceId])

  const canTrain = ["owner", "admin", "editor"].includes(payload.role)
  const readyDatasets = useMemo(() => data.datasets.filter((dataset) => dataset.status === "ready_for_training"), [data.datasets])
  const selectedRows = readyDatasets.filter((dataset) => selectedDatasets.includes(dataset.id))
  const targetCount = new Set(selectedRows.map((dataset) => dataset.workspace_target_id)).size
  const latestRun = data.runs.find((run) => !run.parent_run_id)
  const canPool = targetCount >= 2
  const hasActiveRuns = data.runs.some((run) => !run.parent_run_id && ACTIVE.includes(run.status))
  useEffect(() => {
    if (!hasActiveRuns) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [hasActiveRuns])

  function toggleModel(model: string) { setModels((current) => current.includes(model) ? current.filter((item) => item !== model) : [...current, model]) }
  function toggleDataset(id: string) { setSelectedDatasets((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]) }

  function attempt(run: Run) {
    return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ attempt_count: run.attempt_count }) }
  }

  async function createRun() {
    setBusy(true); setError(null)
    try {
      const result = await fetchJson<{ run: Run }>(`/api/target-intelligence/workspaces/${workspaceId}/training-runs`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "train-" + crypto.randomUUID() }, body: JSON.stringify({ confirm_training: true, dataset_ids: selectedDatasets, task_type: taskType, architecture, model_names: models, configuration_snapshot: { source: "study_workspace_training_station", selected_target_count: targetCount } }) })
      ++revision.current
      setData((current) => ({ ...current, runs: [result.run, ...current.runs.filter(run => run.id !== result.run.id)] }))
      setSelectedDatasets([]); setConfirmOpen(false)
      await fetchJson(`/api/target-intelligence/workspaces/${workspaceId}/training-runs/${result.run.id}/execute`, attempt(result.run))
    } catch (reason) { setError(errorText(reason)) } finally { await load(); setBusy(false) }
  }

  async function runAction(run: Run, action: "cancel" | "retry") {
    setBusy(true); setError(null)
    try {
      const url = `/api/target-intelligence/workspaces/${workspaceId}/training-runs/${run.id}`
      const result = await fetchJson<{ run: Run }>(`${url}/${action}`, attempt(run))
      ++revision.current
      setData(current => ({ ...current, runs: current.runs.map(item =>
        item.id === run.id && item.attempt_count === run.attempt_count ? result.run : item) }))
      if (action === "retry") await fetchJson(`${url}/execute`, attempt(result.run))
    } catch (reason) { setError(errorText(reason)) } finally { await load(); setBusy(false) }
  }

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />Loading training inputs…</div>
  return <>
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-rose-400/20 bg-rose-500/5 p-4"><div className="flex items-start gap-3"><FlaskConical className="mt-0.5 h-5 w-5 text-rose-300" /><div><p className="font-semibold text-rose-100">Confirmed datasets only</p><p className="mt-1 text-xs leading-5 text-stone-400">Select versioned datasets, choose the task and architecture, then review the exact run before it starts.</p></div></div><span className="inline-flex items-center gap-2 text-xs text-stone-400">{realtime ? <><Wifi className="h-3.5 w-3.5 text-emerald-300" />Live updates</> : <><WifiOff className="h-3.5 w-3.5 text-amber-300" />Polling fallback</>}</span></div>
      {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      {!readyDatasets.length ? <div className="rounded-2xl border border-dashed border-stone-700 p-8 text-center"><CircleAlert className="mx-auto h-6 w-6 text-amber-300" /><p className="mt-3 font-semibold text-stone-200">No dataset is ready for training</p><p className="mt-2 text-sm leading-6 text-stone-500">Complete collection and dataset review first. Collected rows must be explicitly marked ready_for_training.</p></div> : <>
        <fieldset className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><legend className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Dataset versions</legend><div className="mt-3 space-y-2">{readyDatasets.map((dataset) => { const target = payload.targets.find((item) => item.id === dataset.workspace_target_id); const checked = selectedDatasets.includes(dataset.id); return <label key={dataset.id} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-3 transition ${checked ? "border-rose-400/45 bg-rose-500/10" : "border-stone-800 bg-stone-950/30 hover:border-stone-700"}`}><input type="checkbox" checked={checked} onChange={() => toggleDataset(dataset.id)} className="h-4 w-4 rounded border-stone-600 bg-stone-900 text-rose-500 focus:ring-rose-400" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-stone-100">{target?.target_snapshot.canonical_name || target?.target_key || "Target"}</span><span className="mt-1 block text-xs text-stone-500">Dataset v{dataset.dataset_version} · {(dataset.record_count || 0).toLocaleString()} records</span></span>{checked && <Check className="h-4 w-4 shrink-0 text-rose-300" />}</label> })}</div></fieldset>
        <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold text-stone-200">Task type<select value={taskType} onChange={(event) => setTaskType(event.target.value as typeof taskType)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400"><option value="regression">Regression</option><option value="classification">Classification</option></select></label><label className="block text-sm font-semibold text-stone-200">Modeling scope<select value={architecture} onChange={(event) => setArchitecture(event.target.value as typeof architecture)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400"><option value="separate_models">Separate model per target</option><option value="pooled_multitarget" disabled={!canPool}>Pooled multi-target model</option><option value="both" disabled={!canPool}>Run both scopes</option></select></label></div>
        <fieldset className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><legend className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Candidate model families</legend><div className="mt-3 flex flex-wrap gap-2">{MODELS.map((model) => <label key={model} className={`inline-flex focus-within:ring-2 min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold ${models.includes(model) ? "border-rose-400/45 bg-rose-500/10 text-rose-100" : "border-stone-700 text-stone-400"}`}><input type="checkbox" checked={models.includes(model)} onChange={() => toggleModel(model)} className="sr-only" />{models.includes(model) && <Check className="h-3.5 w-3.5" />}{label(model)}</label>)}</div></fieldset>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-950/60 p-4"><p className="text-xs leading-5 text-stone-400">{selectedRows.length} dataset version{selectedRows.length === 1 ? "" : "s"} · {targetCount} target{targetCount === 1 ? "" : "s"} · {models.length} model families</p><button type="button" onClick={() => setConfirmOpen(true)} disabled={!canTrain || busy || !selectedRows.length || !models.length || ((architecture === "pooled_multitarget" || architecture === "both") && !canPool)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 motion-safe:animate-spin" />}Review and start training</button></div>
      </>}
      <div className="space-y-3">{data.runs.filter((run) => !run.parent_run_id).map((run) => <div key={run.id} className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-sm font-semibold capitalize text-stone-100">{label(run.architecture)} · {run.task_type}</p><p className="mt-1 text-xs text-stone-500">{new Date(run.queued_at || run.created_at).toLocaleString()} · {run.model_names.map(label).join(", ")}</p><p className="mt-1 break-all text-xs text-stone-300">Run {run.id} · Attempt {run.attempt_count}</p></div><span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold capitalize ${run.status === "ready_for_review" ? "border-emerald-400/25 bg-emerald-500/5 text-emerald-200" : run.status === "failed" ? "border-rose-400/25 bg-rose-500/5 text-rose-200" : "border-amber-400/25 bg-amber-500/5 text-amber-200"}`}>{run.status === "failed" ? <CircleAlert className="h-3.5 w-3.5" /> : run.status === "ready_for_review" ? <Check className="h-3.5 w-3.5" /> : <LoaderCircle className="h-3.5 w-3.5 motion-safe:animate-spin motion-reduce:animate-none" />}{label(run.status)}</span></div><div className="mt-3 grid grid-cols-2 gap-2 text-xs" aria-live="polite"><div className="rounded-lg border border-stone-800 bg-stone-950/40 px-3 py-2"><span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-600">Elapsed</span><span className="mt-1 block font-medium text-stone-300">{formatDuration(elapsedSeconds(run, now))}</span></div><div className="rounded-lg border border-stone-800 bg-stone-950/40 px-3 py-2"><span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-stone-600">{ACTIVE.includes(run.status) ? "ETA" : "Duration"}</span><span className="mt-1 block font-medium text-stone-300">{ACTIVE.includes(run.status) ? etaLabel(run, now) : formatDuration(elapsedSeconds(run, now))}</span></div></div><div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.max(0, Math.min(100, run.progress_percent || 0))} aria-label={label(run.status) + " progress"} className="mt-4 h-2 overflow-hidden rounded-full bg-stone-800"><div className={`h-full rounded-full transition-all ${ACTIVE.includes(run.status) ? "bg-amber-300 motion-safe:animate-pulse motion-reduce:animate-none" : run.status === "ready_for_review" ? "bg-emerald-400" : "bg-rose-500"}`} style={{ width: `${Math.max(0, Math.min(100, run.progress_percent || 0))}%` }} /></div><div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500"><span>{label(run.progress_stage)} · {run.progress_percent}%</span><span>{["completed", "ready_for_review"].includes(run.status) && run.cancel_requested === false ? run.artifact_ids?.length || 0 : 0} candidates{run.publication_unverified && " · Some results could not be verified"}</span><span className="flex gap-2">{canTrain && run.own_run && ACTIVE.includes(run.status) && <button type="button" onClick={() => void runAction(run, "cancel")} disabled={busy} className="inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 min-h-8 items-center gap-1 rounded-lg border border-stone-700 px-2 py-1 font-semibold text-stone-300 hover:text-white disabled:opacity-50"><Square className="h-3 w-3" />Cancel</button>}{canTrain && run.own_run && ["failed", "cancelled", "expired"].includes(run.status) && <button type="button" onClick={() => void runAction(run, "retry")} disabled={busy || run.attempt_count >= run.max_attempts} className="inline-flex focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 min-h-8 items-center gap-1 rounded-lg border border-amber-400/30 px-2 py-1 font-semibold text-amber-200 hover:bg-amber-500/10 disabled:opacity-50"><RefreshCw className="h-3 w-3" />Retry</button>}</span></div>{run.last_error && <p role="alert" className="mt-3 break-words rounded-lg border border-rose-400/20 bg-rose-500/5 p-2 text-xs text-rose-200">{run.last_error}</p>}</div>)}</div>
      {latestRun && data.runs.some((run) => run.parent_run_id === latestRun.id) && <p className="text-xs text-stone-500">Both-scope execution is recorded as one parent run with separate and pooled child scopes.</p>}
    </div>
    <InAppConfirmDialog open={confirmOpen} title="Start this training run?" description={`This will train ${models.length} candidate model families on ${selectedRows.length} dataset version${selectedRows.length === 1 ? "" : "s"} across ${targetCount} target${targetCount === 1 ? "" : "s"}. The resulting candidates will be held for review before deployment.`} confirmLabel="Start training" busy={busy} onCancel={() => { if (!busy) setConfirmOpen(false) }} onConfirm={() => void createRun()} />
  </>
}
