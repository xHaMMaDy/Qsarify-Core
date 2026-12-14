"use client"

import { FormEvent, useEffect, useState } from "react"
import Link from "next/link"
import { Archive, ArrowRight, FlaskConical, FolderPlus, History, Loader2, RotateCcw, Trash2, X } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { fetchJson, ApiRequestError } from "@/lib/target-intelligence/client-api"
import type { StudySummary } from "@/lib/target-intelligence/workspace-types"

type HubPayload = {
  workspaces?: StudySummary[]
  workspace?: StudySummary | null
  workspace_v2?: boolean
  request_id?: string
}

type PendingAction = { type: "archive" | "restore" | "delete"; study: StudySummary }

const STUDIES_PER_PAGE = 12

function statusTone(status: string) {
  if (["ready", "completed", "deployed"].includes(status)) return "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
  if (["failed", "cancelled", "rejected"].includes(status)) return "border-rose-400/30 bg-rose-500/10 text-rose-200"
  if (status === "archived") return "border-stone-600 bg-stone-800/60 text-stone-300"
  return "border-amber-400/25 bg-amber-500/10 text-amber-200"
}

export default function StudyHub({ archivedOnly = false }: { archivedOnly?: boolean } = {}) {
  const [payload, setPayload] = useState<HubPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [needsSignIn, setNeedsSignIn] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [name, setName] = useState("")
  const [question, setQuestion] = useState("")
  const [creating, setCreating] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [actionBusy, setActionBusy] = useState(false)
  const [deleteName, setDeleteName] = useState("")
  const [page, setPage] = useState(1)

  async function load() {
    setLoading(true)
    setError(null)
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10000)
    try {
      setPayload(await fetchJson<HubPayload>("/api/target-intelligence/workspaces", { cache: "no-store", signal: controller.signal }))
    } catch (reason) {
      if (reason instanceof ApiRequestError && reason.status === 401) {
        setNeedsSignIn(true)
      } else {
        setError(reason instanceof ApiRequestError ? `${reason.message}${reason.requestId ? ` (Request ${reason.requestId})` : ""}` : reason instanceof DOMException && reason.name === "AbortError" ? "Loading Studies timed out. Retry when the authentication service is available." : "Unable to load Studies")
      }
    } finally {
      window.clearTimeout(timeout)
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  async function createStudy(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim() || creating) return
    setCreating(true)
    setError(null)
    try {
      const result = await fetchJson<{ workspace: { id: string } }>("/api/target-intelligence/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), original_question: question.trim() || undefined }),
      })
      window.location.assign(`/TargetModelingWorkspace/${result.workspace.id}`)
    } catch (reason) {
      setError(reason instanceof ApiRequestError ? `${reason.message}${reason.requestId ? ` (Request ${reason.requestId})` : ""}` : "Unable to create Study")
      setCreating(false)
    }
  }

  async function completeAction() {
    if (!pendingAction) return
    setActionBusy(true)
    setError(null)
    try {
      const { type, study } = pendingAction
      if (type === "delete") {
        if (deleteName !== study.name) throw new Error("Type the Study name exactly to delete it")
        await fetchJson(`/api/target-intelligence/workspaces/${study.id}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm_delete: true, name: deleteName }) })
      } else {
        await fetchJson(`/api/target-intelligence/workspaces/${study.id}/${type}`, { method: "POST" })
      }
      setPendingAction(null)
      setDeleteName("")
      await load()
    } catch (reason) {
      setError(reason instanceof ApiRequestError || reason instanceof Error ? `${reason.message}${reason instanceof ApiRequestError && reason.requestId ? ` (Request ${reason.requestId})` : ""}` : "Unable to update Study")
    } finally {
      setActionBusy(false)
    }
  }

  const allStudies = payload?.workspaces || (payload?.workspace ? [payload.workspace] : [])
  const studies = allStudies.filter((study) => archivedOnly ? study.status === "archived" : study.status !== "archived")
  const pageCount = Math.max(1, Math.ceil(studies.length / STUDIES_PER_PAGE))
  const visibleStudies = studies.slice((page - 1) * STUDIES_PER_PAGE, page * STUDIES_PER_PAGE)
  useEffect(() => { setPage((current) => Math.min(current, pageCount)) }, [pageCount])
  const v2Enabled = payload?.workspace_v2 === true

  if (needsSignIn) {
    return (
      <section className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-semibold text-white">Target Modeling Workspace</h1>
        <Link href="/login?next=%2FTargetModelingWorkspace" className="mt-4 inline-block text-violet-200 underline">
          Sign in to save work to a Study and deploy workspace models
        </Link>
      </section>
    )
  }

  return (
    <div className="min-h-screen px-4 py-10 pb-28 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="relative overflow-hidden rounded-3xl border border-stone-700/80 bg-stone-950/90 p-6 shadow-2xl sm:p-10">
          <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-rose-500/10 blur-3xl" aria-hidden="true" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-3 text-rose-300"><FlaskConical className="h-6 w-6" /><span className="text-xs font-semibold uppercase tracking-[0.2em]">{archivedOnly ? "Archived Studies" : "Study workspace"}</span></div>
              <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-white sm:text-5xl">{archivedOnly ? "Archived Studies" : "Your research, carried forward."}</h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-stone-300">Create a persistent QSAR Study, keep every target and dataset connected to its evidence, and resume the next protocol step when you return.</p>
            </div>
            <button type="button" onClick={() => { setName(""); setQuestion(""); setCreateOpen(true) }} className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-950/30 transition hover:bg-rose-500"><FolderPlus className="h-4 w-4" />New Study</button>
          </div>
        </header>
        <nav aria-label="Study views" className="flex flex-wrap items-center gap-2">
          <Link href={archivedOnly ? "/TargetModelingWorkspace" : "/TargetModelingWorkspace/archived"} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 transition hover:border-violet-400/50 hover:bg-violet-500/10 hover:text-white">
            <History className="h-3.5 w-3.5" />
            {archivedOnly ? "Active Studies" : "Archived Studies"}
          </Link>
        </nav>

        {error && <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 text-sm text-rose-100" role="alert">{error}</div>}
        {!v2Enabled && payload && <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4 text-sm text-amber-100" role="status"><span className="font-semibold">Study Workspace V2 is not enabled.</span> The existing workspace remains available; enable the V2 feature flag after applying its migration to use multiple Studies and collaboration.</div>}

        <section aria-labelledby="study-list-heading">
          <div className="flex items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Persistent projects</p><h2 id="study-list-heading" className="mt-2 text-2xl font-semibold text-white">Studies</h2></div><span className="text-sm text-stone-500">{studies.length} {studies.length === 1 ? "Study" : "Studies"}</span></div>
          {loading ? <div className="mt-5 flex min-h-48 items-center justify-center rounded-3xl border border-stone-800 bg-stone-950/70 text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading Studiesâ€¦</div> : studies.length === 0 ? (
            <div className="mt-5 rounded-3xl border border-dashed border-stone-700 bg-stone-950/70 p-12 text-center"><History className="mx-auto h-9 w-9 text-violet-300" /><h3 className="mt-4 text-lg font-semibold text-white">No Study yet</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-stone-400">Start from a ranked target or create a Study now. Your research question and source-backed targets remain attached to the Study.</p><button type="button" onClick={() => setCreateOpen(true)} className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"><FolderPlus className="h-4 w-4" />Create your first Study</button></div>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">{visibleStudies.map((study) => (
              <article key={study.id} className={`rounded-3xl border bg-stone-950/80 p-5 shadow-xl transition ${study.status === "archived" ? "border-stone-800 opacity-80" : "border-stone-700/80 hover:border-rose-400/35"}`}>
                <div className="flex items-start justify-between gap-4"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h3 className="truncate text-lg font-semibold text-white">{study.name}</h3><span className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider ${statusTone(study.status)}`}>{study.status.replaceAll("_", " ")}</span></div><p className="mt-2 text-xs text-stone-500">Created {new Date(study.created_at).toLocaleDateString()} Â· Updated {new Date(study.updated_at).toLocaleDateString()}</p></div><span className="shrink-0 rounded-xl border border-violet-400/25 bg-violet-500/10 px-3 py-2 text-center text-violet-200"><span className="block text-lg font-bold tabular-nums">{study.target_count ?? 0}</span><span className="block text-[10px] uppercase tracking-wider">targets</span></span></div>
                {study.original_question && <p className="mt-5 line-clamp-2 text-sm leading-6 text-stone-300">{study.original_question}</p>}
                <div className="mt-5 grid grid-cols-3 gap-2 text-xs"><div className="rounded-xl border border-stone-800 bg-stone-900/60 p-3"><span className="block text-stone-500">Dataset</span><span className="mt-1 block font-semibold text-stone-200">{(study.dataset_status || "not started").replaceAll("_", " ")}</span></div><div className="rounded-xl border border-stone-800 bg-stone-900/60 p-3"><span className="block text-stone-500">Training</span><span className="mt-1 block break-words font-semibold text-stone-200">{(study.training_status || "unavailable").replaceAll("_", " ")}</span></div><div className="rounded-xl border border-stone-800 bg-stone-900/60 p-3"><span className="block text-stone-500">Deployments</span><span className="mt-1 block font-semibold text-stone-200">{(study.deployment_status || "not started").replaceAll("_", " ")}</span></div></div>
                {study.target_names?.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{study.target_names.slice(0, 4).map((target) => <span key={target} className="max-w-full truncate rounded-lg border border-stone-800 px-2.5 py-1.5 text-xs text-stone-400">{target}</span>)}{study.target_count > 4 && <span className="rounded-lg border border-stone-800 px-2.5 py-1.5 text-xs text-stone-500">+{study.target_count - 4} more</span>}</div>}
                <div className="mt-6 flex flex-wrap items-center gap-2"><Link href={`/TargetModelingWorkspace/${study.id}`} className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500">Open Study <ArrowRight className="h-4 w-4" /></Link>{v2Enabled && study.status === "archived" ? <><button type="button" onClick={() => setPendingAction({ type: "restore", study })} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-emerald-400/30 px-3 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/10"><RotateCcw className="h-3.5 w-3.5" />Restore</button><button type="button" onClick={() => setPendingAction({ type: "delete", study })} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-400/30 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" />Delete</button></> : v2Enabled ? <button type="button" onClick={() => setPendingAction({ type: "archive", study })} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-amber-400/40 hover:text-amber-200"><Archive className="h-3.5 w-3.5" />Archive</button> : null}</div>
              </article>
            ))}
            {pageCount > 1 && <nav className="mt-6 flex flex-wrap items-center justify-center gap-3" aria-label="Study pagination"><button type="button" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1} className="inline-flex min-h-10 items-center rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 transition hover:border-rose-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Previous</button><span className="text-sm tabular-nums text-stone-500" aria-live="polite">Page {page} of {pageCount}</span><button type="button" onClick={() => setPage((current) => Math.min(pageCount, current + 1))} disabled={page === pageCount} className="inline-flex min-h-10 items-center rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 transition hover:border-rose-400/50 hover:text-white disabled:cursor-not-allowed disabled:opacity-40">Next</button></nav>}
             </div>
           )}
        </section>
      </div>

      {createOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation"><form onSubmit={createStudy} className="w-full max-w-lg rounded-3xl border border-stone-700 bg-stone-950 p-6 shadow-2xl sm:p-8" role="dialog" aria-modal="true" aria-labelledby="new-study-title"><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300">New research project</p><h2 id="new-study-title" className="mt-2 text-2xl font-semibold text-white">Create a Study</h2></div><button type="button" onClick={() => setCreateOpen(false)} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-700 text-stone-400 hover:text-white" aria-label="Close new Study dialog"><X className="h-4 w-4" /></button></div><label className="mt-6 block text-sm font-semibold text-stone-200">Study name<input value={name} onChange={(event) => setName(event.target.value)} required maxLength={200} autoFocus className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20" placeholder="e.g. Parkinson target prioritisation" /></label><label className="mt-4 block text-sm font-semibold text-stone-200">Original research question <span className="font-normal text-stone-500">(optional)</span><textarea value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={10000} rows={3} className="mt-2 w-full resize-y rounded-xl border border-stone-700 bg-stone-900 px-3 py-3 text-sm leading-6 text-white outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20" placeholder="Keep the scientific question attached to this Study" /></label><p className="mt-3 text-xs leading-5 text-stone-500">The Study starts empty. Add source-backed targets from Target Intelligence after creation.</p><div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setCreateOpen(false)} className="min-h-11 rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 hover:text-white">Cancel</button><button type="submit" disabled={creating || !name.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50">{creating && <Loader2 className="h-4 w-4 animate-spin" />}Create Study</button></div></form></div>}
      <InAppConfirmDialog open={Boolean(pendingAction)} title={pendingAction?.type === "archive" ? "Archive this Study?" : pendingAction?.type === "restore" ? "Restore this Study?" : "Delete this archived Study?"} description={pendingAction?.type === "archive" ? "The Study will leave active lists but can be restored for 30 days. Its data and artifacts remain preserved." : pendingAction?.type === "restore" ? "The Study will return to its previous workflow state and become active again." : "Deletion is permanent. This action removes the archived Study and its dependent records after the required confirmation."} confirmLabel={pendingAction?.type === "archive" ? "Archive Study" : pendingAction?.type === "restore" ? "Restore Study" : "Delete Study"} destructive={pendingAction?.type === "delete"} busy={actionBusy} onCancel={() => { if (!actionBusy) { setPendingAction(null); setDeleteName("") } }} onConfirm={() => void completeAction()}>{pendingAction?.type === "delete" && <label className="block text-sm font-medium text-stone-200">Type <span className="font-semibold text-white">{pendingAction.study.name}</span> to confirm<input value={deleteName} onChange={(event) => setDeleteName(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400" /></label>}</InAppConfirmDialog>
    </div>
  )
}





