import { createHash } from "node:crypto"
import { NextRequest } from "next/server"
import { getFlaskHeaders, getFlaskUrl } from "@/lib/flask-proxy"
import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getAuthenticatedContext, getWorkspaceAccess, isWorkspaceV2Enabled, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const ALLOWED_MODELS = new Set(["linear_regression", "logistic_regression", "random_forest", "extra_trees", "hist_gradient_boosting", "xgboost", "support_vector_machine", "neural_network"])

function hash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex")
}

function validateEditedPlan(plan: Record<string, unknown>) {
  const architecture = plan.architecture
  if (!(["separate_models", "pooled_multitarget", "both", "user_choice_required"] as unknown[]).includes(architecture)) throw new Error("Unsupported modeling architecture")
  const tasks = plan.task_types
  if (!Array.isArray(tasks) || !tasks.length || tasks.some((task) => task !== "regression" && task !== "classification")) throw new Error("Choose regression and/or classification")
  if (plan.split_strategy !== "scaffold_disjoint") throw new Error("Scaffold-disjoint splitting is required")
  if ((architecture === "pooled_multitarget" || architecture === "both") && plan.target_encoding !== "one_hot_target_identity") throw new Error("Pooled models require target identity encoding")
  if (architecture === "separate_models" && plan.target_encoding !== "none") throw new Error("Separate models cannot use pooled target encoding")
  if (!Array.isArray(plan.candidate_models) || !plan.candidate_models.length || plan.candidate_models.some((model) => typeof model !== "string" || !ALLOWED_MODELS.has(model))) throw new Error("Unsupported model family")
  if (plan.classification_thresholds !== undefined && !Array.isArray(plan.classification_thresholds)) throw new Error("Classification thresholds must be an array")
  if (plan.feature_strategy !== undefined && (!plan.feature_strategy || typeof plan.feature_strategy !== "object" || Array.isArray(plan.feature_strategy))) throw new Error("Feature strategy must be an object")
}

async function loadWorkspace(workspaceId: string, roles: readonly string[] | undefined, currentRequestId: string) {
  const { supabase, user } = await getAuthenticatedContext()
  if (!user) return { response: apiError("Authentication is required for study-plan generation", 401, "auth_required", currentRequestId) }
  if (!UUID_PATTERN.test(workspaceId)) return { response: apiError("Invalid Study ID", 400, "invalid_workspace_id", currentRequestId) }
  if (!await isWorkspaceV2Enabled(supabase)) return { response: apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId) }
  const access = await getWorkspaceAccess(workspaceId, roles as never)
  if (!access.access) return { response: apiError(access.error || "Unable to access Study", access.status || 500, access.code || "workspace_access_failed", currentRequestId) }
  const targets = await supabase.from("ti_workspace_targets").select("id,target_key,target_snapshot,report_id").eq("workspace_id", workspaceId).order("created_at", { ascending: true })
  if (targets.error) return { response: apiError("Unable to load Study targets", 500, "target_list_failed", currentRequestId) }
  return { supabase, user, access: access.access, targets: targets.data || [] }
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const loaded = await loadWorkspace(workspaceId, undefined, currentRequestId)
  if ("response" in loaded) return loaded.response
  const plan = await loaded.supabase.from("ti_study_plans").select("id,workspace_id,status,current_version,confirmed_version_id,confirmed_at,confirmed_by,execution_snapshot,created_at,updated_at").eq("workspace_id", workspaceId).maybeSingle()
  if (plan.error) return apiError("Unable to load study plan", 500, "study_plan_load_failed", currentRequestId)
  if (!plan.data) return apiOk({ plan: null, version: null, versions: [] }, 200, currentRequestId)
  const versions = await loaded.supabase.from("ti_study_plan_versions").select("id,version_number,plan,user_edits,provider_route,input_dossier_hash,recommendation_hash,user_edit_hash,provider_model,deterministic_validation,created_at").eq("study_plan_id", plan.data.id).order("version_number", { ascending: false }).limit(50)
  if (versions.error) return apiError("Unable to load study-plan versions", 500, "study_plan_versions_load_failed", currentRequestId)
  return apiOk({ plan: plan.data, version: versions.data?.[0] || null, versions: versions.data || [] }, 200, currentRequestId)
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const loaded = await loadWorkspace(workspaceId, ["owner", "admin", "editor"], currentRequestId)
  if ("response" in loaded) return loaded.response
  if (!loaded.targets.length) return apiError("Add at least one target to the Study first", 400, "targets_required", currentRequestId)

  const dossier = { workspace_id: workspaceId, target_count: loaded.targets.length, targets: loaded.targets.map((item: { id: string; target_key: string; target_snapshot: unknown; report_id: string }) => ({ id: item.id, target_key: item.target_key, target_snapshot: item.target_snapshot, report_id: item.report_id })) }
  const dossierHash = hash(dossier)
  let flaskResponse: Response
  try {
    flaskResponse = await fetch(getFlaskUrl("/api/target-intelligence/study-plan"), { method: "POST", headers: await getFlaskHeaders(request, "application/json"), body: JSON.stringify({ targets: loaded.targets.map((item: { target_snapshot: Record<string, unknown> }) => item.target_snapshot) }), cache: "no-store", signal: request.signal })
  } catch {
    return apiError("The study-plan provider is unavailable. No plan was saved.", 503, "provider_unavailable", currentRequestId)
  }
  const payload = await flaskResponse.json().catch(() => ({})) as Record<string, unknown>
  if (!flaskResponse.ok) return apiError(typeof payload.error === "string" ? payload.error : "Unable to generate AI study plan", flaskResponse.status, typeof payload.code === "string" ? payload.code : "study_plan_provider_failed", currentRequestId)
  if (!payload.plan || typeof payload.plan !== "object" || Array.isArray(payload.plan)) return apiError("The provider returned an invalid study plan", 502, "invalid_study_plan", currentRequestId)
  try { validateEditedPlan(payload.plan as Record<string, unknown>) } catch (reason) { return apiError(reason instanceof Error ? reason.message : "The generated study plan is invalid", 502, "invalid_study_plan", currentRequestId) }

  const existing = await loaded.supabase.from("ti_study_plans").select("id,current_version").eq("workspace_id", workspaceId).maybeSingle()
  let studyPlan = existing.data
  if (!studyPlan) {
    const created = await loaded.supabase.from("ti_study_plans").insert({ workspace_id: workspaceId, user_id: loaded.user.id, status: "generated", current_version: 0 }).select("id,current_version").single()
    if (created.error || !created.data) return apiError("Unable to persist study plan", 500, "study_plan_persist_failed", currentRequestId)
    studyPlan = created.data
  }
  const versionNumber = Number(studyPlan.current_version || 0) + 1
  const plan = payload.plan as Record<string, unknown>
  const version = await loaded.supabase.from("ti_study_plan_versions").insert({ study_plan_id: studyPlan.id, user_id: loaded.user.id, version_number: versionNumber, plan, input_dossier_hash: dossierHash, recommendation_hash: hash(plan), provider_model: typeof payload.model === "string" ? payload.model : null, deterministic_validation: { status: "passed", checked_at: new Date().toISOString() }, provider_route: { provider: payload.provider || null, model: payload.model || null, usage: payload.usage || {} } }).select("id,version_number,plan,user_edits,provider_route,input_dossier_hash,recommendation_hash,user_edit_hash,provider_model,deterministic_validation,created_at").single()
  if (version.error || !version.data) return apiError("Unable to persist study-plan version", 500, "study_plan_version_persist_failed", currentRequestId)
  await loaded.supabase.from("ti_study_plans").update({ current_version: versionNumber, status: "generated", confirmed_version_id: null, confirmed_at: null, confirmed_by: null, execution_snapshot: {} }).eq("id", studyPlan.id)
  return apiOk({ plan: { ...studyPlan, current_version: versionNumber, status: "generated" }, version: version.data, requires_user_confirmation: true }, 201, currentRequestId)
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await params
  const loaded = await loadWorkspace(workspaceId, ["owner", "admin", "editor"], currentRequestId)
  if ("response" in loaded) return loaded.response
  const body = await request.json().catch(() => null) as { plan?: unknown; user_edits?: Record<string, unknown> } | null
  if (!body?.plan || typeof body.plan !== "object" || Array.isArray(body.plan)) return apiError("Edited plan is required", 400, "edited_plan_required", currentRequestId)
  try { validateEditedPlan(body.plan as Record<string, unknown>) } catch (reason) { return apiError(reason instanceof Error ? reason.message : "Edited plan is invalid", 400, "invalid_edited_plan", currentRequestId) }
  const existing = await loaded.supabase.from("ti_study_plans").select("id,current_version").eq("workspace_id", workspaceId).maybeSingle()
  if (existing.error || !existing.data) return apiError("Study plan not found", 404, "study_plan_not_found", currentRequestId)
  const plan = body.plan as Record<string, unknown>
  const versionNumber = Number(existing.data.current_version || 0) + 1
  const version = await loaded.supabase.from("ti_study_plan_versions").insert({ study_plan_id: existing.data.id, user_id: loaded.user.id, version_number: versionNumber, plan, user_edits: body.user_edits || {}, recommendation_hash: hash(plan), user_edit_hash: hash(body.user_edits || {}), deterministic_validation: { status: "passed", checked_at: new Date().toISOString() }, provider_route: { source: "user_edit" } }).select("id,version_number,plan,user_edits,provider_route,input_dossier_hash,recommendation_hash,user_edit_hash,provider_model,deterministic_validation,created_at").single()
  if (version.error || !version.data) return apiError("Unable to save edited study plan", 500, "study_plan_version_persist_failed", currentRequestId)
  await loaded.supabase.from("ti_study_plans").update({ current_version: versionNumber, status: "edited", confirmed_version_id: null, confirmed_at: null, confirmed_by: null, execution_snapshot: {} }).eq("id", existing.data.id)
  return apiOk({ version: version.data, requires_user_confirmation: true }, 200, currentRequestId)
}
