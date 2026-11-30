"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { AlertTriangle, Check, CircleHelp, Loader2, Save, Sparkles } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import type { StudyWorkspacePayload } from "@/lib/target-intelligence/workspace-types"

type StudyPlan = {
  architecture: "separate_models" | "pooled_multitarget" | "both" | "user_choice_required"
  task_types: string[]
  endpoint_policy: { compatible_groups?: Array<{ endpoints?: string[]; units?: string[] }>; incompatible_combinations?: string[]; pactivity_conversion?: Record<string, unknown> }
  target_encoding: "none" | "one_hot_target_identity"
  candidate_models: string[]
  split_strategy: string
  applicability_domain: Record<string, unknown>
  activity_transform?: Record<string, unknown>
  classification_thresholds?: Array<Record<string, unknown>>
  feature_strategy?: Record<string, unknown>
  class_balance_strategy?: Record<string, unknown>
  evaluation_metrics?: string[]
  estimated_records?: Record<string, unknown>
  warnings: string[]
  rationale: string[]
  estimated_runtime_minutes: number
  confidence: number
  requires_user_confirmation: boolean
}

type PlanVersion = { id: string; version_number: number; plan: StudyPlan; user_edits?: Record<string, unknown>; provider_route?: Record<string, unknown>; deterministic_validation?: Record<string, unknown> }
type PlanPayload = { plan: { id: string; status: string; current_version: number; confirmed_version_id?: string | null; confirmed_at?: string | null; execution_snapshot?: StudyPlan } | null; version: PlanVersion | null; versions: PlanVersion[]; requires_user_confirmation?: boolean }

const MODELS = ["linear_regression", "logistic_regression", "random_forest", "extra_trees", "hist_gradient_boosting", "xgboost", "support_vector_machine", "neural_network"]

function message(reason: unknown) {
  if (reason instanceof ApiRequestError) return reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "")
  return reason instanceof Error ? reason.message : "The study plan action could not be completed"
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function diffFields(before: StudyPlan | null, after: StudyPlan | null) {
  if (!before || !after) return []
  return Object.keys(after).filter((key) => JSON.stringify(before[key as keyof StudyPlan]) !== JSON.stringify(after[key as keyof StudyPlan]))
}

export default function StudyPlanEditor({ workspaceId, payload }: { workspaceId: string; payload: StudyWorkspacePayload }) {
  const [plan, setPlan] = useState<StudyPlan | null>(null)
  const [originalPlan, setOriginalPlan] = useState<StudyPlan | null>(null)
  const [versionId, setVersionId] = useState<string | null>(null)
  const [versionNumber, setVersionNumber] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmed, setConfirmed] = useState(Boolean(payload.workspace.confirmed_at))

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await fetchJson<PlanPayload>("/api/target-intelligence/workspaces/" + workspaceId + "/study-plan", { cache: "no-store" })
      const current = result.version?.plan || null
      setPlan(current ? clone(current) : null)
      setOriginalPlan(current ? clone(current) : null)
      setVersionId(result.version?.id || null)
      setVersionNumber(result.version?.version_number || null)
      setConfirmed(Boolean(result.plan?.confirmed_at))
    } catch (reason) {
      setError(message(reason))
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => { void load() }, [load])

  async function generate() {
    setBusy(true)
    setError(null)
    try {
      const result = await fetchJson<PlanPayload>("/api/target-intelligence/workspaces/" + workspaceId + "/study-plan", { method: "POST" })
      if (!result.version) throw new Error("The provider returned no plan version")
      setPlan(clone(result.version.plan))
      setOriginalPlan(clone(result.version.plan))
      setVersionId(result.version.id)
      setVersionNumber(result.version.version_number)
      setConfirmed(false)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  async function saveEdits() {
    if (!plan) return
    setBusy(true)
    setError(null)
    try {
      const result = await fetchJson<{ version: PlanVersion }>("/api/target-intelligence/workspaces/" + workspaceId + "/study-plan", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, user_edits: { source_version_id: versionId, edited_fields: diffFields(originalPlan, plan) } }),
      })
      setOriginalPlan(clone(plan))
      setVersionId(result.version.id)
      setVersionNumber(result.version.version_number)
      setConfirmed(false)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  async function confirmPlan() {
    if (!plan || !versionId) return
    setBusy(true)
    setError(null)
    try {
      await fetchJson("/api/target-intelligence/workspaces/" + workspaceId + "/study-plan/validate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan }) })
      await fetchJson("/api/target-intelligence/workspaces/" + workspaceId + "/study-plan/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version_id: versionId, plan }) })
      setConfirmed(true)
      setConfirmOpen(false)
    } catch (reason) {
      setError(message(reason))
    } finally {
      setBusy(false)
    }
  }

  function updatePlan(next: Partial<StudyPlan>) {
    if (!plan) return
    setPlan({ ...plan, ...next })
    setConfirmed(false)
  }

  function toggleTask(task: string) {
    if (!plan) return
    updatePlan({ task_types: plan.task_types.includes(task) ? plan.task_types.filter((item) => item !== task) : [...plan.task_types, task] })
  }

  function toggleModel(model: string) {
    if (!plan) return
    updatePlan({ candidate_models: plan.candidate_models.includes(model) ? plan.candidate_models.filter((item) => item !== model) : [...plan.candidate_models, model] })
  }

  function chooseArchitecture(architecture: StudyPlan["architecture"]) {
    updatePlan({ architecture, target_encoding: (architecture === "pooled_multitarget" || architecture === "both") && payload.targets.length > 1 ? "one_hot_target_identity" : "none" })
  }

  const changedFields = useMemo(() => diffFields(originalPlan, plan), [originalPlan, plan])
  const pooledEligible = payload.targets.length > 1 && Boolean(plan?.endpoint_policy?.compatible_groups?.length)

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 animate-spin" />Loading plan versions…</div>

  return (
    <>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-violet-400/25 bg-violet-500/5 p-4">
          <div className="flex items-start gap-3"><Sparkles className="mt-0.5 h-5 w-5 text-violet-300" /><div><p className="font-semibold text-violet-100">AI recommendation — review before execution</p><p className="mt-1 text-xs leading-5 text-stone-400">The assistant proposes a protocol from the selected target dossier. It cannot collect data or train a model.</p></div></div>
          {!plan && <button type="button" onClick={() => void generate()} disabled={busy || payload.targets.length === 0} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Generate recommendation</button>}
        </div>
        {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
        {!plan ? <div className="rounded-2xl border border-dashed border-stone-700 p-8 text-center text-sm text-stone-400">{payload.targets.length ? "Generate an AI recommendation when you are ready to review the modeling protocol." : "Add at least one source-backed target before generating a plan."}</div> : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <label className="block text-sm font-semibold text-stone-200">Modeling scope<select value={plan.architecture} onChange={(event) => chooseArchitecture(event.target.value as StudyPlan["architecture"])} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400"><option value="user_choice_required">User choice required</option><option value="separate_models">Separate target models</option><option value="pooled_multitarget" disabled={!pooledEligible}>Pooled multi-target model</option><option value="both" disabled={!pooledEligible}>Both architectures</option></select></label>
              <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3"><p className="text-xs text-stone-500">Target identity encoding</p><p className="mt-2 text-sm font-semibold text-stone-100">{plan.target_encoding === "one_hot_target_identity" ? "One-hot identity" : "None"}</p><p className="mt-1 text-xs leading-5 text-stone-500">{plan.target_encoding === "one_hot_target_identity" ? "Eligible only for a pooled model with multiple targets. It represents target identity as a categorical input, not the biological response." : "Correct for separate target-specific models and single-target Studies."}</p></div>
              <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3"><p className="text-xs text-stone-500">Split strategy</p><p className="mt-2 text-sm font-semibold capitalize text-stone-100">{plan.split_strategy.replaceAll("_", " ")}</p><p className="mt-1 text-xs leading-5 text-stone-500">Required to test chemical scaffold generalisation.</p></div>
            </div>
            <div className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><div className="flex items-center gap-2"><CircleHelp className="h-4 w-4 text-amber-300" /><p className="text-sm font-semibold text-stone-100">Scientific compatibility</p></div><p className="mt-2 text-xs leading-5 text-stone-400">Incompatible endpoints such as IC50 and Ki are never silently pooled. Units must be normalized, and any pActivity conversion requires separate user confirmation.</p><div className="mt-3 flex flex-wrap gap-2">{(plan.endpoint_policy.compatible_groups || []).map((group, index) => <span key={index} className="rounded-lg border border-emerald-400/20 bg-emerald-500/5 px-2.5 py-1.5 text-xs text-emerald-200">{(group.endpoints || []).join(" + ") || "Compatible group"} · {(group.units || []).join(" / ") || "units unresolved"}</span>)}{!(plan.endpoint_policy.compatible_groups || []).length && <span className="rounded-lg border border-amber-400/25 bg-amber-500/5 px-2.5 py-1.5 text-xs text-amber-200">No compatible endpoint group returned</span>}</div></div>
            <div className="grid gap-5 md:grid-cols-2">
              <fieldset className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><legend className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Tasks</legend><div className="mt-3 flex flex-wrap gap-2">{["regression", "classification"].map((task) => <label key={task} className={"inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold capitalize " + (plan.task_types.includes(task) ? "border-rose-400/45 bg-rose-500/10 text-rose-100" : "border-stone-700 text-stone-400")}><input type="checkbox" checked={plan.task_types.includes(task)} onChange={() => toggleTask(task)} className="sr-only" />{plan.task_types.includes(task) && <Check className="h-3.5 w-3.5" />}{task}</label>)}</div>{plan.classification_thresholds?.length ? <p className="mt-3 text-xs leading-5 text-amber-200">AI threshold metadata is available. Confirm endpoint, unit, threshold, and resulting class balance before classification.</p> : null}</fieldset>
              <fieldset className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><legend className="px-1 text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Candidate models</legend><div className="mt-3 flex flex-wrap gap-2">{MODELS.map((model) => <label key={model} className={"inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold " + (plan.candidate_models.includes(model) ? "border-rose-400/45 bg-rose-500/10 text-rose-100" : "border-stone-700 text-stone-400")}><input type="checkbox" checked={plan.candidate_models.includes(model)} onChange={() => toggleModel(model)} className="sr-only" />{plan.candidate_models.includes(model) && <Check className="h-3.5 w-3.5" />}{model.replaceAll("_", " ")}</label>)}</div></fieldset>
            </div>
            <div className="grid gap-5 md:grid-cols-2"><div className="rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">Why AI recommends this</p><ul className="mt-3 space-y-2 text-sm leading-6 text-stone-300">{plan.rationale.map((item) => <li key={item}>· {item}</li>)}</ul><p className="mt-3 text-xs text-violet-200">Recommendation confidence: {Math.round(plan.confidence * 100)}%</p></div><div className="rounded-2xl border border-amber-400/20 bg-amber-500/5 p-4"><div className="flex items-center gap-2 text-amber-200"><AlertTriangle className="h-4 w-4" /><p className="text-xs font-semibold uppercase tracking-[0.16em]">Warnings and limitations</p></div><ul className="mt-3 space-y-2 text-sm leading-6 text-amber-100">{plan.warnings.length ? plan.warnings.map((item) => <li key={item}>· {item}</li>) : <li>No additional warnings returned.</li>}</ul></div></div>
            {changedFields.length > 0 && <div className="rounded-2xl border border-stone-700 bg-stone-900/60 p-4"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Your edits since the AI recommendation</p><div className="mt-3 space-y-2">{changedFields.map((field) => <p key={field} className="text-sm text-stone-300"><span className="font-semibold capitalize text-stone-100">{field.replaceAll("_", " ")}</span> changed · save a new plan version before confirmation.</p>)}</div></div>}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-950/60 p-4"><div className="flex items-center gap-2 text-xs text-stone-400">{confirmed ? <><Check className="h-4 w-4 text-emerald-300" />Confirmed version {versionNumber}</> : <><AlertTriangle className="h-4 w-4 text-amber-300" />Version {versionNumber || "draft"} requires your confirmation</>}</div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void saveEdits()} disabled={busy || changedFields.length === 0} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:border-stone-500 hover:text-white disabled:opacity-40"><Save className="h-3.5 w-3.5" />Save new version</button><button type="button" onClick={() => setConfirmOpen(true)} disabled={busy || !versionId || changedFields.length > 0 || confirmed} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-40">Confirm plan</button></div></div>
          </>
        )}
      </div>
      <InAppConfirmDialog open={confirmOpen} title="Confirm this study plan?" description="This records the exact plan version and allows later collection/training actions to use it. No data will be collected and no model will be trained by this confirmation." confirmLabel="Confirm plan" busy={busy} onCancel={() => { if (!busy) setConfirmOpen(false) }} onConfirm={() => void confirmPlan()} />
    </>
  )
}
