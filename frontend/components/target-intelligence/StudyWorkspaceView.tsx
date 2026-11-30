"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { ArrowRight, Beaker, CircleAlert, Database, FileText, FlaskConical, Loader2, LockKeyhole, Network, RefreshCw, ShieldCheck, Users } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import { STUDY_STEPS, type StudyStep, type WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"
import type { StudySummary, StudyWorkspacePayload } from "@/lib/target-intelligence/workspace-types"
import { StudyWorkspaceShell } from "@/components/target-intelligence/StudyWorkspaceShell"
import StudyMembersPanel from "@/components/target-intelligence/StudyMembersPanel"
import StudyPlanEditor from "@/components/target-intelligence/StudyPlanEditor"
import StudyCollectionPanel from "@/components/target-intelligence/StudyCollectionPanel"
import StudyTrainingPanel from "@/components/target-intelligence/StudyTrainingPanel"
import StudyCandidateReviewPanel from "@/components/target-intelligence/StudyCandidateReviewPanel"
import StudyDeploymentPanel from "@/components/target-intelligence/StudyDeploymentPanel"
import StudyDatasetReviewPanel from "@/components/target-intelligence/StudyDatasetReviewPanel"
import StudyPlaygroundPanel from "@/components/target-intelligence/StudyPlaygroundPanel"

type StudyWorkspaceViewProps = { workspaceId: string; initialStep?: StudyStep }

const stepLabels: Record<StudyStep, { title: string; intro: string }> = {
  overview: { title: "Study overview", intro: "Confirm the research context and target set before moving into the modeling protocol." },
  plan: { title: "AI study plan", intro: "Review the advisory modeling recommendation and confirm the scientific choices before execution." },
  data: { title: "Collect data", intro: "Collect target-specific ChEMBL datasets inside this Study with durable per-target progress." },
  datasets: { title: "Review datasets", intro: "Inspect counts, exclusions, endpoint groups, and dataset versions before training." },
  training: { title: "Train models", intro: "Choose separate, pooled, or both modeling scopes and launch a confirmed training run." },
  review: { title: "Review candidates", intro: "Compare model cards, metrics, scaffold splits, and applicability-domain summaries." },
  deploy: { title: "Deploy a model", intro: "Create an immutable, owner-controlled deployment after candidate approval." },
  playground: { title: "Model Playground", intro: "Run single or bulk predictions against an approved Study deployment." },
}

function friendlyError(reason: unknown) {
  if (reason instanceof ApiRequestError) return `${reason.message}${reason.requestId ? ` (Request ${reason.requestId})` : ""}`
  return reason instanceof Error ? reason.message : "Unable to load Study Workspace"
}

function summaryFromStudy(study: StudySummary): StudySummary {
  return { ...study, target_count: study.target_count || 0, target_names: study.target_names || [], dataset_status: study.dataset_status || "not_started", training_status: study.training_status || "not_started", deployment_status: study.deployment_status || "not_started", role: study.role || "owner", last_step: study.last_step || "overview" }
}

export default function StudyWorkspaceView({ workspaceId, initialStep = "overview" }: StudyWorkspaceViewProps) {
  const [payload, setPayload] = useState<StudyWorkspacePayload | null>(null)
  const [activeStep, setActiveStep] = useState<StudyStep>(initialStep)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [pendingArchive, setPendingArchive] = useState(false)
  const [archiving, setArchiving] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const next = await fetchJson<StudyWorkspacePayload>(`/api/target-intelligence/workspaces/${workspaceId}`, { cache: "no-store" })
      setPayload(next)
      if (initialStep === "overview" && next.workspace.last_step && STUDY_STEPS.includes(next.workspace.last_step as StudyStep)) setActiveStep(next.workspace.last_step as StudyStep)
    } catch (reason) {
      setError(friendlyError(reason))
    } finally {
      setLoading(false)
    }
  }, [initialStep, workspaceId])

  useEffect(() => { void load() }, [load])

  function navigate(step: StudyStep) {
    setActiveStep(step)
    window.history.replaceState(null, "", `/TargetModelingWorkspace/${workspaceId}/${step === "overview" ? "" : step}`.replace(/\/$/, ""))
    if (!payload || payload.workspace.last_step === step) return
    void fetchJson(`/api/target-intelligence/workspaces/${workspaceId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ last_step: step }) }).catch(() => undefined)
  }

  async function archiveStudy() {
    setArchiving(true)
    setError(null)
    try {
      await fetchJson(`/api/target-intelligence/workspaces/${workspaceId}/archive`, { method: "POST" })
      window.location.assign("/TargetModelingWorkspace")
    } catch (reason) {
      setError(friendlyError(reason))
    } finally {
      setArchiving(false)
      setPendingArchive(false)
    }
  }

  const study = payload ? summaryFromStudy({ ...payload.workspace, role: payload.role, target_count: payload.summary.target_count, target_names: payload.summary.target_names, dataset_status: payload.summary.latest_dataset_status, training_status: payload.summary.latest_training_status, deployment_status: payload.summary.latest_deployment_status }) : null
  const currentStep = stepLabels[activeStep]

  const activeContent = useMemo(() => {
    if (!payload || !study) return null
    if (activeStep === "overview") return <OverviewContent payload={payload} />
    if (activeStep === "plan") return <StudyPlanEditor workspaceId={workspaceId} payload={payload} />
    if (activeStep === "data") return <StudyCollectionPanel workspaceId={workspaceId} payload={payload} />
    if (activeStep === "datasets") return <StudyDatasetReviewPanel workspaceId={workspaceId} payload={payload} />
    if (activeStep === "training") return <StudyTrainingPanel workspaceId={workspaceId} payload={payload} />
    if (activeStep === "review") return <StudyCandidateReviewPanel workspaceId={workspaceId} payload={payload} />
    if (activeStep === "deploy") return <StudyDeploymentPanel workspaceId={workspaceId} />
    if (activeStep === "playground") return <StudyPlaygroundPanel workspaceId={workspaceId} />
    return null
  }, [activeStep, payload, study, workspaceId])

  if (loading) return <div className="min-h-screen px-4 py-16 sm:px-6 lg:px-8"><div className="mx-auto flex max-w-3xl items-center justify-center rounded-3xl border border-stone-700 bg-stone-950/85 p-12 text-stone-300"><Loader2 className="mr-3 h-5 w-5 animate-spin text-rose-300" />Loading Study Workspace…</div></div>
  if (error || !payload || !study) return <div className="min-h-screen px-4 py-16 sm:px-6 lg:px-8"><div className="mx-auto max-w-2xl rounded-3xl border border-rose-400/30 bg-stone-950/90 p-8" role="alert"><CircleAlert className="h-6 w-6 text-rose-300" /><h1 className="mt-4 text-2xl font-semibold text-white">Study Workspace unavailable</h1><p className="mt-2 text-sm leading-6 text-stone-300">{error || "The requested Study could not be loaded."}</p><div className="mt-6 flex flex-wrap gap-2"><button type="button" onClick={() => void load()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500"><RefreshCw className="h-4 w-4" />Retry</button><Link href="/TargetModelingWorkspace" className="inline-flex min-h-11 items-center rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 hover:text-white">Back to Studies</Link></div></div></div>

  return <>
    <StudyWorkspaceShell study={study} role={payload.role as WorkspaceRole} activeStep={activeStep} onStepChange={navigate} onArchive={() => setPendingArchive(true)}>
      <section className="rounded-3xl border border-stone-700/80 bg-stone-950/85 p-5 shadow-2xl sm:p-7" aria-labelledby="active-step-title"><div className="flex items-start gap-4"><span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-rose-400/25 bg-rose-500/10 text-rose-300"><StepIcon step={activeStep} /></span><div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-stone-500">Current protocol station</p><h2 id="active-step-title" className="mt-2 text-2xl font-semibold text-white">{currentStep.title}</h2><p className="mt-2 max-w-2xl text-sm leading-6 text-stone-300">{currentStep.intro}</p></div></div><div className="mt-7">{activeContent}{activeStep === "overview" && <div className="mt-6"><StudyMembersPanel workspaceId={workspaceId} role={payload.role as WorkspaceRole} initialMembers={payload.members} /></div>}</div></section>
    </StudyWorkspaceShell>
    <InAppConfirmDialog open={pendingArchive} title="Archive this Study?" description="The Study will leave the active list but remain recoverable for 30 days. Its targets, datasets, model candidates, and provenance will be preserved." confirmLabel="Archive Study" destructive={false} busy={archiving} onCancel={() => { if (!archiving) setPendingArchive(false) }} onConfirm={() => void archiveStudy()} />
  </>
}

function StepIcon({ step }: { step: StudyStep }) {
  const props = { className: "h-5 w-5" }
  if (step === "overview") return <BookOpenIcon {...props} />
  if (step === "plan") return <SettingsIcon {...props} />
  if (step === "data" || step === "datasets") return <Database {...props} />
  if (step === "training") return <FlaskConical {...props} />
  if (step === "review") return <ShieldCheck {...props} />
  if (step === "deploy") return <Network {...props} />
  return <PlayIcon {...props} />
}

function BookOpenIcon(props: { className: string }) { return <FileText {...props} /> }
function SettingsIcon(props: { className: string }) { return <Beaker {...props} /> }
function PlayIcon(props: { className: string }) { return <ArrowRight {...props} /> }

function OverviewContent({ payload }: { payload: StudyWorkspacePayload }) {
  const targetCount = payload.summary.target_count
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4"><p className="text-xs text-stone-500">Targets selected</p><p className="mt-2 text-2xl font-semibold text-white">{targetCount}<span className="text-sm font-normal text-stone-500"> / 20</span></p></div>
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4"><p className="text-xs text-stone-500">Dataset state</p><p className="mt-2 text-sm font-semibold capitalize text-stone-200">{payload.summary.latest_dataset_status.replaceAll("_", " ")}</p></div>
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-4"><p className="text-xs text-stone-500">Access</p><p className="mt-2 text-sm font-semibold capitalize text-stone-200">{payload.role}</p></div>
      </div>
      <div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-5"><div className="flex items-center gap-2 text-violet-200"><FileText className="h-4 w-4" /><p className="text-xs font-semibold uppercase tracking-[0.18em]">Research context</p></div><p className="mt-3 text-base leading-7 text-stone-200">{payload.workspace.original_question || "No original research question was attached when this Study was created."}</p><p className="mt-3 text-xs leading-5 text-stone-500">This context remains attached to the Study. Target snapshots keep their source report and run provenance independently.</p></div>
      {targetCount === 0 ? <div className="rounded-2xl border border-dashed border-stone-700 bg-stone-900/30 p-9 text-center"><LockKeyhole className="mx-auto h-7 w-7 text-stone-500" /><p className="mt-3 font-semibold text-stone-200">No target has been added yet</p><p className="mt-2 text-sm text-stone-500">Run a source-backed search in Target Intelligence, then use Add to Study on a ranked target.</p><Link href="/TargetIntelligence" className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500">Find targets <ArrowRight className="h-4 w-4" /></Link></div> : <div><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Observed target facts</p><p className="mt-1 text-sm text-stone-400">Source-backed snapshots currently attached to this Study.</p></div><span className="text-xs text-stone-500">{targetCount} records</span></div><div className="mt-4 overflow-hidden rounded-2xl border border-stone-800"><div className="hidden grid-cols-[1.5fr_1fr_1fr_0.7fr] gap-4 bg-stone-900/80 px-4 py-3 text-[10px] font-semibold uppercase tracking-wider text-stone-500 sm:grid"><span>Target</span><span>UniProt</span><span>ChEMBL</span><span>QSAR</span></div>{payload.targets.map((item) => <div key={item.id} className="grid gap-2 border-t border-stone-800 px-4 py-4 first:border-t-0 sm:grid-cols-[1.5fr_1fr_1fr_0.7fr] sm:gap-4"><div><p className="font-semibold text-stone-100">{item.target_snapshot.canonical_name || item.target_key}</p><p className="mt-1 text-xs text-stone-500">Added from report <span className="font-mono" dir="ltr">{item.report_id.slice(0, 8)}…</span></p></div><div className="text-xs text-stone-400"><span className="mr-2 text-stone-600 sm:hidden">UniProt:</span><span className="font-mono" dir="ltr">{item.target_snapshot.identifiers?.uniprot || "unresolved"}</span></div><div className="text-xs text-stone-400"><span className="mr-2 text-stone-600 sm:hidden">ChEMBL:</span><span className="font-mono" dir="ltr">{item.target_snapshot.identifiers?.chembl_target || "unresolved"}</span></div><div className="text-xs text-stone-300"><span className="mr-2 text-stone-600 sm:hidden">Readiness:</span>{item.target_snapshot.scores?.qsar_readiness ?? "unavailable"}</div></div>)}</div></div>}
    </div>
  )
}
