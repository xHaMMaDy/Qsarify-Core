"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { CheckCircle2, CircleAlert, Database, Loader2, PauseCircle, RefreshCw, Square, Wifi, WifiOff } from "lucide-react"
import { getSupabase } from "@/lib/supabase/client"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import type { StudyWorkspacePayload } from "@/lib/target-intelligence/workspace-types"

type CollectionJob = {
  id: string
  workspace_target_id: string
  status: "queued" | "validating" | "collecting" | "completed" | "failed" | "cancelling" | "cancelled" | "retrying"
  progress_percent: number
  progress_stage: string
  record_count: number
  error_message?: string | null
  attempt_count: number
  max_attempts: number
}

type JobsPayload = { jobs: CollectionJob[] }
const ACTIVE = ["queued", "validating", "collecting", "retrying", "cancelling"]

function errorText(reason: unknown) {
  if (reason instanceof ApiRequestError) return reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "")
  return reason instanceof Error ? reason.message : "The collection action could not be completed"
}

export default function StudyCollectionPanel({ workspaceId, payload }: { workspaceId: string; payload: StudyWorkspacePayload }) {
  const [jobs, setJobs] = useState<CollectionJob[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [activityType, setActivityType] = useState("IC50")
  const [threshold, setThreshold] = useState("10000")
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [realtime, setRealtime] = useState(false)

  const load = useCallback(async () => {
    try {
      const result = await fetchJson<JobsPayload>("/api/target-intelligence/workspaces/" + workspaceId + "/collection-jobs", { cache: "no-store" })
      setJobs(result.jobs || [])
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    let cancelled = false
    let timer: number | undefined
    const poll = (delay = 5000) => {
      timer = window.setTimeout(async () => {
        if (cancelled) return
        await load()
        poll(Math.min(30000, Math.round(delay * 1.5)))
      }, delay)
    }
    if (jobs.some((job) => ACTIVE.includes(job.status))) poll()
    return () => { cancelled = true; if (timer) window.clearTimeout(timer) }
  }, [jobs, load])

  useEffect(() => {
    let cancelled = false
    let channel: { unsubscribe: () => void } | null = null
    async function subscribe() {
      const supabase = await getSupabase()
      if (!supabase || cancelled) return
      const next = supabase.channel("study-job-events-" + workspaceId)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "ti_job_events", filter: "workspace_id=eq." + workspaceId }, () => { void load() })
      channel = next
      next.subscribe((status: string) => { if (!cancelled) setRealtime(status === "SUBSCRIBED") })
    }
    void subscribe()
    return () => { cancelled = true; if (channel) void channel.unsubscribe() }
  }, [load, workspaceId])

  const jobByTarget = useMemo(() => new Map([...jobs].reverse().map((job) => [job.workspace_target_id, job])), [jobs])
  const eligibleTargets = payload.targets.filter((target) => Boolean(target.target_snapshot.identifiers?.uniprot))
  const allSelected = eligibleTargets.length > 0 && eligibleTargets.every((target) => selected.includes(target.id))
  const activeJobs = jobs.filter((job) => ACTIVE.includes(job.status))

  function toggleTarget(targetId: string) {
    setSelected((current) => current.includes(targetId) ? current.filter((id) => id !== targetId) : [...current, targetId])
  }

  async function collect() {
    if (!selected.length || busy) return
    setBusy(true); setError(null)
    try {
      const result = await fetchJson<JobsPayload>("/api/target-intelligence/workspaces/" + workspaceId + "/collection-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "collect-" + Date.now().toString(36) },
        body: JSON.stringify({ workspace_target_ids: selected, activity_type: activityType, threshold_nm: Number(threshold) }),
      })
      setJobs((current) => [...result.jobs, ...current.filter((item) => !result.jobs.some((next) => next.id === item.id))])
      setSelected([])
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  async function jobAction(job: CollectionJob, action: "cancel" | "retry") {
    if (busy) return
    setBusy(true); setError(null)
    try {
      const result = await fetchJson<{ job: CollectionJob }>("/api/target-intelligence/workspaces/" + workspaceId + "/collection-jobs/" + job.id + "/" + action, { method: "POST" })
      setJobs((current) => current.map((item) => item.id === job.id ? { ...item, ...result.job } : item))
    } catch (reason) {
      setError(errorText(reason))
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading collection jobs…</div>

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-4"><div className="flex items-start gap-3"><Database className="mt-0.5 h-5 w-5 text-emerald-300" /><div><p className="font-semibold text-emerald-100">Study-owned ChEMBL collection</p><p className="mt-1 text-xs leading-5 text-stone-400">Each selected target receives its own durable job and dataset version. Collection runs inside this Study.</p></div></div><span className="inline-flex items-center gap-2 text-xs text-stone-400">{realtime ? <><Wifi className="h-3.5 w-3.5 text-emerald-300" />Live updates</> : <><WifiOff className="h-3.5 w-3.5 text-amber-300" />Polling fallback</>}</span></div>
      {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold text-stone-200">Activity endpoint<select value={activityType} onChange={(event) => setActivityType(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-emerald-400"><option>IC50</option><option>Ki</option><option>Kd</option><option>EC50</option></select></label><label className="block text-sm font-semibold text-stone-200">Activity threshold <span className="font-normal text-stone-500">(nM)</span><input type="number" min="0.000001" step="any" value={threshold} onChange={(event) => setThreshold(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-emerald-400" /></label></div>
      <div className="overflow-hidden rounded-2xl border border-stone-800"><div className="flex items-center justify-between gap-3 bg-stone-900/80 px-4 py-3"><label className="inline-flex items-center gap-3 text-sm font-semibold text-stone-200"><input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? [] : eligibleTargets.map((target) => target.id))} className="h-4 w-4 rounded border-stone-600 bg-stone-900 text-emerald-500 focus:ring-emerald-400" />Select all eligible targets</label><span className="text-xs text-stone-500">{selected.length} selected</span></div><div className="divide-y divide-stone-800">{payload.targets.map((target) => { const name = target.target_snapshot.canonical_name || target.target_key; const job = jobByTarget.get(target.id); const eligible = Boolean(target.target_snapshot.identifiers?.uniprot); const checked = selected.includes(target.id); const locked = Boolean(job && ACTIVE.includes(job.status)); return <div key={target.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between"><label className={"flex min-w-0 items-start gap-3 " + (eligible ? "cursor-pointer" : "cursor-not-allowed opacity-60")}><input type="checkbox" checked={checked} disabled={!eligible || locked} onChange={() => toggleTarget(target.id)} className="mt-1 h-4 w-4 rounded border-stone-600 bg-stone-900 text-emerald-500 focus:ring-emerald-400" /><span className="min-w-0"><span className="block truncate text-sm font-semibold text-stone-100">{name}</span><span className="mt-1 block text-xs text-stone-500">{eligible ? "UniProt " + target.target_snapshot.identifiers?.uniprot : "Cannot collect: unresolved UniProt accession"}</span></span></label><div className="flex flex-wrap items-center gap-3 text-xs">{job ? <><span className={"inline-flex items-center gap-1.5 capitalize " + (job.status === "completed" ? "text-emerald-200" : job.status === "failed" ? "text-rose-200" : job.status === "cancelled" ? "text-stone-400" : "text-amber-200")}>{job.status === "completed" ? <CheckCircle2 className="h-3.5 w-3.5" /> : job.status === "failed" ? <CircleAlert className="h-3.5 w-3.5" /> : <PauseCircle className="h-3.5 w-3.5" />}{statusLabel(job.status)}</span><span className="text-stone-400">{job.progress_percent}% · {job.record_count.toLocaleString()} records</span>{activeJobs.some((item) => item.id === job.id) && <button type="button" onClick={() => void jobAction(job, "cancel")} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-stone-700 px-2 py-1 text-xs font-semibold text-stone-300 hover:border-rose-400/40 hover:text-rose-200"><Square className="h-3 w-3" />Cancel</button>}{job.status === "failed" || job.status === "cancelled" ? <button type="button" onClick={() => void jobAction(job, "retry")} className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-amber-400/30 px-2 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/10"><RefreshCw className="h-3 w-3" />Retry</button> : null}</> : <span className="text-stone-600">Not collected</span>}</div></div>})}</div></div>
      <button type="button" onClick={() => void collect()} disabled={busy || selected.length === 0} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Collect data for {selected.length || "selected"} target{selected.length === 1 ? "" : "s"}</button>
    </div>
  )
}

function statusLabel(status: CollectionJob["status"]) { return status.replaceAll("_", " ") }
