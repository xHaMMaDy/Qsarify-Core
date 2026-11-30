import { apiError, apiOk, requestId } from "@/lib/target-intelligence/api-response"
import { getWorkspaceAccess, isWorkspaceV2Enabled, UUID_PATTERN } from "@/lib/target-intelligence/workspace-server"

export const dynamic = "force-dynamic"

function validate(plan: Record<string, unknown>, targetCount: number) {
  if (!["separate_models", "pooled_multitarget", "both", "user_choice_required"].includes(String(plan.architecture))) throw new Error("Choose a supported modeling architecture")
  const tasks = plan.task_types
  if (!Array.isArray(tasks) || !tasks.length || tasks.some((task) => task !== "regression" && task !== "classification")) throw new Error("Choose regression and/or classification")
  if (plan.split_strategy !== "scaffold_disjoint") throw new Error("Scaffold-disjoint splitting is required")
  if ((plan.architecture === "pooled_multitarget" || plan.architecture === "both") && (targetCount < 2 || plan.target_encoding !== "one_hot_target_identity")) throw new Error("Pooled multi-target modeling requires at least two targets and one-hot target identity")
  if (plan.architecture === "separate_models" && plan.target_encoding !== "none") throw new Error("Separate models cannot use target identity encoding")
  if (!Array.isArray(plan.candidate_models) || !plan.candidate_models.length) throw new Error("Select at least one candidate model")
}

export async function POST(request: Request, context: { params: Promise<{ workspaceId: string }> }) {
  const currentRequestId = requestId()
  const { workspaceId } = await context.params
  if (!UUID_PATTERN.test(workspaceId)) return apiError("Invalid Study ID", 400, "invalid_workspace_id", currentRequestId)
  const access = await getWorkspaceAccess(workspaceId, ["owner", "admin", "editor"])
  if (!access.access) return apiError(access.error || "Unable to access Study", access.status || 500, access.code || "workspace_access_failed", currentRequestId)
  if (!await isWorkspaceV2Enabled(access.access.supabase)) return apiError("Study Workspace V2 is not enabled", 409, "workspace_v2_disabled", currentRequestId)
  const body = await request.json().catch(() => null) as { plan?: unknown } | null
  if (!body?.plan || typeof body.plan !== "object" || Array.isArray(body.plan)) return apiError("Plan is required", 400, "plan_required", currentRequestId)
  const targets = await access.access.supabase.from("ti_workspace_targets").select("id").eq("workspace_id", workspaceId)
  if (targets.error) return apiError("Unable to load Study targets", 500, "target_list_failed", currentRequestId)
  try { validate(body.plan as Record<string, unknown>, targets.data?.length || 0) } catch (reason) { return apiError(reason instanceof Error ? reason.message : "Plan is invalid", 400, "invalid_study_plan", currentRequestId) }
  return apiOk({ valid: true, validation: { status: "passed", checked_at: new Date().toISOString() } }, 200, currentRequestId)
}
