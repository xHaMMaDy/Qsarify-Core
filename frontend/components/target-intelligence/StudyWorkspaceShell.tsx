"use client"

import { useState } from "react"
import Link from "next/link"
import { Archive, ArrowLeft, ArrowRight, Beaker, BookOpen, CheckCircle2, Database, FileCheck2, FlaskConical, Menu, Network, PlaySquare, Settings2, ShieldCheck, Users } from "lucide-react"
import type { StudyStep, WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"
import type { StudySummary } from "@/lib/target-intelligence/workspace-types"

const STEP_META: Array<{ id: StudyStep; label: string; description: string; icon: typeof BookOpen }> = [
  { id: "overview", label: "Overview", description: "Study and targets", icon: BookOpen },
  { id: "plan", label: "AI study plan", description: "Review recommendations", icon: Settings2 },
  { id: "data", label: "Collect data", description: "Per-target jobs", icon: Database },
  { id: "datasets", label: "Review datasets", description: "Audit versions", icon: FileCheck2 },
  { id: "training", label: "Train models", description: "Run candidates", icon: FlaskConical },
  { id: "review", label: "Review candidates", description: "Metrics and approval", icon: ShieldCheck },
  { id: "deploy", label: "Deploy", description: "Publish a version", icon: Network },
  { id: "playground", label: "Playground", description: "Predict compounds", icon: PlaySquare },
]

const ROLE_LABELS: Record<WorkspaceRole, string> = { owner: "Owner", editor: "Editor", reviewer: "Reviewer", viewer: "Viewer", admin: "Administrator" }

type StudyWorkspaceShellProps = {
  study: StudySummary
  role: WorkspaceRole
  activeStep: StudyStep
  onStepChange: (step: StudyStep) => void
  onArchive?: () => void
  children: React.ReactNode
}

export function StudyWorkspaceShell({ study, role, activeStep, onStepChange, onArchive, children }: StudyWorkspaceShellProps) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const activeIndex = Math.max(0, STEP_META.findIndex((step) => step.id === activeStep))
  const canEdit = role === "owner" || role === "admin" || role === "editor"

  function navigate(step: StudyStep) {
    const nextIndex = STEP_META.findIndex((candidate) => candidate.id === step)
    if (nextIndex > activeIndex) return
    onStepChange(step)
    setMobileNavOpen(false)
  }

  return (
    <div className="min-h-screen px-3 pb-32 pt-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1440px]">
        <header className="flex items-center justify-between gap-3 pb-5">
          <Link href="/TargetModelingWorkspace" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700/80 px-3 py-2 text-sm font-semibold text-stone-300 transition hover:border-rose-400/50 hover:text-white"><ArrowLeft className="h-4 w-4" />Studies</Link>
          <div className="flex items-center gap-2"><span className="hidden rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1.5 text-xs font-semibold text-violet-200 sm:inline-flex"><Users className="mr-1.5 h-3.5 w-3.5" />{ROLE_LABELS[role]}</span><button type="button" onClick={() => setMobileNavOpen((open) => !open)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-sm font-semibold text-stone-300 md:hidden" aria-expanded={mobileNavOpen} aria-controls="study-step-navigation"><Menu className="h-4 w-4" />Steps</button></div>
        </header>

        <div className="grid gap-5 lg:grid-cols-[230px_minmax(0,1fr)_260px]">
          <aside id="study-step-navigation" className={`${mobileNavOpen ? "block" : "hidden"} lg:block`} aria-label="Study workflow steps">
            <div className="sticky top-6 rounded-2xl border border-stone-700/80 bg-stone-950/85 p-3 shadow-xl">
              <div className="border-b border-stone-800 px-3 pb-4"><div className="flex items-center gap-2 text-rose-300"><Beaker className="h-4 w-4" /><span className="text-[10px] font-semibold uppercase tracking-[0.18em]">Protocol</span></div><p className="mt-2 truncate text-sm font-semibold text-white">{study.name}</p><p className="mt-1 text-xs text-stone-500">{study.target_count} targets · v{study.version || 1}</p></div>
              <nav className="mt-3 space-y-1">{STEP_META.map((step, index) => { const Icon = step.icon; const complete = index < activeIndex; const current = index === activeIndex; const disabled = index > activeIndex; return <button key={step.id} type="button" onClick={() => navigate(step.id)} disabled={disabled} className={`group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${current ? "bg-rose-500/12 text-white ring-1 ring-rose-400/30" : complete ? "text-stone-300 hover:bg-stone-900" : "text-stone-600"} disabled:cursor-not-allowed`} aria-current={current ? "step" : undefined}><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${current ? "border-rose-400/40 bg-rose-500/15 text-rose-200" : complete ? "border-emerald-400/25 bg-emerald-500/10 text-emerald-300" : "border-stone-800 text-stone-600"}`}>{complete ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Icon className="h-3.5 w-3.5" />}</span><span className="min-w-0"><span className="block truncate text-xs font-semibold">{step.label}</span><span className="block truncate text-[10px] text-stone-500">{step.description}</span></span></button> })}</nav>
              {canEdit && onArchive && <button type="button" onClick={onArchive} className="mt-4 flex w-full items-center gap-2 rounded-xl border border-stone-800 px-3 py-2 text-xs font-semibold text-stone-400 transition hover:border-amber-400/30 hover:text-amber-200"><Archive className="h-3.5 w-3.5" />Archive Study</button>}
            </div>
          </aside>

          <section className="min-w-0" aria-labelledby="study-title"><div className="mb-5 flex flex-wrap items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-rose-300">Target Modeling Workspace</p><h1 id="study-title" className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">{study.name}</h1><p className="mt-2 text-sm text-stone-400">Study protocol · <span className="text-stone-300">{STEP_META[activeIndex]?.label}</span></p></div><span className="inline-flex items-center gap-2 rounded-full border border-stone-700 bg-stone-950/80 px-3 py-2 text-xs font-semibold text-stone-300 sm:hidden"><Users className="h-3.5 w-3.5 text-violet-300" />{ROLE_LABELS[role]}</span></div>{children}<div className="mt-6 flex items-center justify-between gap-3 border-t border-stone-800 pt-4"><button type="button" onClick={() => navigate(STEP_META[activeIndex - 1]?.id || "overview")} disabled={activeIndex === 0} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 hover:border-stone-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"><ArrowLeft className="h-4 w-4" />Back</button><span className="text-xs text-stone-500">Station {activeIndex + 1} of {STEP_META.length}</span><button type="button" onClick={() => onStepChange(STEP_META[activeIndex + 1]?.id || activeStep)} disabled={activeIndex >= STEP_META.length - 1} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40">Next <ArrowRight className="h-4 w-4" /></button></div></section>

          <aside className="hidden lg:block"><div className="sticky top-6 space-y-3"><div className="rounded-2xl border border-violet-400/25 bg-violet-500/5 p-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-violet-300">Study state</p><p className="mt-2 text-sm font-semibold capitalize text-white">{study.status.replaceAll("_", " ")}</p><p className="mt-1 text-xs leading-5 text-stone-400">Progress is autosaved at each station. Scientific execution remains confirmation-gated.</p></div><div className="rounded-2xl border border-stone-800 bg-stone-950/70 p-4"><p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-stone-500">Identity</p><dl className="mt-3 space-y-3 text-xs"><div><dt className="text-stone-500">Study ID</dt><dd className="mt-1 break-all font-mono text-stone-300" dir="ltr">{study.id}</dd></div><div><dt className="text-stone-500">Targets</dt><dd className="mt-1 text-stone-200">{study.target_count} / 20</dd></div><div><dt className="text-stone-500">Last updated</dt><dd className="mt-1 text-stone-300">{new Date(study.last_activity_at || study.updated_at).toLocaleString()}</dd></div></dl></div></div></aside>
        </div>
      </div>
      <div className="fixed bottom-4 left-4 z-40 hidden items-center gap-2 rounded-xl border border-emerald-400/25 bg-stone-950/95 px-3 py-2 text-xs text-emerald-200 shadow-2xl backdrop-blur-xl sm:flex" role="status" aria-live="polite"><CheckCircle2 className="h-3.5 w-3.5" />Autosaved</div>
    </div>
  )
}
