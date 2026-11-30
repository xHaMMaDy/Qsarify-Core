"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { ArrowRight, Beaker, ChevronUp, FolderPlus, History, Loader2, X } from "lucide-react"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/contexts/AuthContext"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import type { StudySummary } from "@/lib/target-intelligence/workspace-types"

type TrayPayload = { workspaces?: StudySummary[]; workspace?: StudySummary | null; workspace_v2?: boolean }

function relevantRoute(pathname: string | null) {
  return Boolean(pathname && (pathname.startsWith("/TargetIntelligence") || pathname.startsWith("/TargetModelingWorkspace") || pathname.startsWith("/ModelPlayground")))
}

export default function StudyTray() {
  const pathname = usePathname()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [payload, setPayload] = useState<TrayPayload | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user || !relevantRoute(pathname)) return
    let cancelled = false
    setLoading(true)
    fetchJson<TrayPayload>("/api/target-intelligence/workspaces", { cache: "no-store" })
      .then((next) => { if (!cancelled) setPayload(next) })
      .catch((reason) => { if (!cancelled) setError(reason instanceof ApiRequestError ? reason.message : "Unable to load Studies") })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [pathname, user])

  if (!user || !relevantRoute(pathname)) return null
  const studies = (payload?.workspaces || (payload?.workspace ? [payload.workspace] : [])).filter((study) => study.status !== "archived")
  const activeCount = studies.filter((study) => study.status !== "archived").length
  const targetCount = studies.reduce((sum, study) => sum + (study.target_count || 0), 0)
  if (studies.length === 0) return null

  return <div className="fixed bottom-4 left-4 z-[70]" aria-label="Study tray"><button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-controls="study-tray-panel" className="inline-flex min-h-12 items-center gap-3 rounded-2xl border border-emerald-400/35 bg-stone-950/95 px-4 py-3 text-sm font-semibold text-emerald-100 shadow-2xl shadow-black/40 backdrop-blur-xl transition hover:border-emerald-300/60 hover:bg-stone-900"><Beaker className="h-5 w-5 text-emerald-300" /><span className="hidden sm:inline">Studies</span><span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs tabular-nums">{activeCount} &middot; {targetCount}</span><ChevronUp className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" /></button>{open && <section id="study-tray-panel" className="absolute bottom-14 left-0 w-[min(90vw,380px)] rounded-2xl border border-stone-700 bg-stone-950/98 p-4 shadow-2xl backdrop-blur-xl" role="dialog" aria-label="Studies"><div className="flex items-start justify-between gap-3 border-b border-stone-800 pb-3"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Study tray</p><h2 className="mt-1 text-lg font-semibold text-white">Research projects</h2></div><button type="button" onClick={() => setOpen(false)} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-700 text-stone-400 hover:text-white" aria-label="Close Study tray"><X className="h-4 w-4" /></button></div>{loading ? <div className="flex items-center justify-center py-8 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading Studies...</div> : error ? <p className="py-5 text-sm text-rose-200" role="alert">{error}</p> : studies.length === 0 ? <p className="py-5 text-sm text-stone-400">No Studies yet.</p> : <div className="mt-3 max-h-[min(60vh,420px)] space-y-2 overflow-y-auto">{studies.slice(0, 20).map((study) => <Link key={study.id} href={`/TargetModelingWorkspace/${study.id}`} onClick={() => setOpen(false)} className="block rounded-xl border border-stone-800 p-3 transition hover:border-rose-400/40 hover:bg-stone-900"><div className="flex items-center justify-between gap-3"><span className="truncate text-sm font-semibold text-stone-100">{study.name}</span><ArrowRight className="h-4 w-4 shrink-0 text-stone-500" /></div><p className="mt-1 text-xs text-stone-500">{study.target_count || 0} targets &middot; <span className="capitalize">{study.status.replaceAll("_", " ")}</span></p></Link>)}</div>}<Link href="/TargetModelingWorkspace" onClick={() => setOpen(false)} className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-sm font-semibold text-stone-300 hover:border-rose-400/40 hover:text-white"><FolderPlus className="h-4 w-4" />Manage Studies</Link><Link href="/TargetModelingWorkspace/archived" onClick={() => setOpen(false)} className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl border border-stone-800 px-3 py-2 text-xs font-semibold text-stone-400 hover:border-violet-400/40 hover:text-violet-200"><History className="h-3.5 w-3.5" />Archived Studies</Link></section>}</div>
}


