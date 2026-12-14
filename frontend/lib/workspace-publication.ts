import type { SupabaseClient } from "@supabase/supabase-js"

export const RUN_SELECT = "id,workspace_id,user_id,parent_run_id,execution_scope,dataset_ids,task_type,architecture,model_names,status,progress_stage,progress_percent,attempt_count,max_attempts,cancel_requested,result_summary,artifact_ids,warnings,expected_cost,expected_runtime_seconds,last_error,queued_at,started_at,completed_at,expires_at,created_at,updated_at"
export const ARTIFACT_SELECT = "id,workspace_id,user_id,dataset_id,training_dataset_ids,workspace_target_id,training_run_id,task_type,architecture,model_family,status,metrics,applicability_domain,model_card,target_vocabulary,approved_at,approved_by,disabled_at,created_at,updated_at"
const PROVENANCE = "id,workspace_id,user_id,workspace_target_id,training_run_id,task_type,architecture,model_family,status,model_card"
const RUN_PROVENANCE = "id,workspace_id,user_id,execution_scope,parent_run_id,architecture,task_type,model_names,dataset_ids,status,cancel_requested,attempt_count,artifact_ids,result_summary"

type Scope = { id: string; workspace_id: string; user_id: string; task_type: string; architecture: string; status: string }
type Provenance = Scope & {
  parent_run_id: string | null; execution_scope: string; cancel_requested: boolean
  attempt_count: number; artifact_ids: unknown; model_names?: string[]; dataset_ids?: string[]
  result_summary?: { groups?: unknown; architecture?: string; task_type?: string; attempt_count?: number }
}
type Run = Provenance & {
  max_attempts: number
  expires_at: string; started_at: string | null; completed_at: string | null; last_error: string | null
  warnings: unknown[]; progress_percent: number; progress_stage: string
}
type Artifact = Scope & {
  training_run_id: string; workspace_target_id: string | null; model_family: string
  model_card?: { attempt_count?: number; training_run_id?: string; architecture?: string; task_type?: string }
}

export function isRoot(run: Provenance) {
  return run.parent_run_id === null && (run.architecture === "both" ? run.execution_scope === "parent"
    : run.execution_scope === "single" && ["separate_models", "pooled_multitarget"].includes(run.architecture))
}

function sameInputs(root: Provenance, child: Provenance) {
  return root.task_type === child.task_type && (["dataset_ids", "model_names"] as const).every(key => {
    const left = root[key], right = child[key]
    return left === undefined && right === undefined || Array.isArray(left) && Array.isArray(right)
      && left.length === right.length && left.every((value, i) => value === right[i])
  })
}

export function validChildren(root: Run, children: Run[], retry = false) {
  return children.length === 2 && children[0].id !== children[1].id && ["separate_child", "pooled_child"].every(scope => children.some(child =>
    child.id && child.id !== root.id &&
    child.execution_scope === scope && child.architecture === (scope === "separate_child" ? "separate_models" : "pooled_multitarget")
    && child.parent_run_id === root.id && child.workspace_id === root.workspace_id && child.user_id === root.user_id
    && sameInputs(root, child) && (child.attempt_count === root.attempt_count
      // Only a terminal root's retry may reset lagging legacy children.
      // Dispatch and publication still require an exact attempt match.
      || (retry && Number.isInteger(child.attempt_count) && child.attempt_count >= 0 && child.attempt_count < root.attempt_count)
      || (retry && resetComplete(child, root.attempt_count + 1)))))
}

function publishedIds(run: Provenance) {
  const ids = run.artifact_ids
  return isRoot(run) && ["ready_for_review", "completed"].includes(run.status) && run.cancel_requested === false
    && Number.isInteger(run.attempt_count) && run.attempt_count >= 0
    && Array.isArray(ids) && ids.every(id => typeof id === "string" && id.trim()) && new Set(ids).size === ids.length
    ? ids : []
}

export function visibleRun<T extends Run>(row: T, actor: string) {
  const { user_id: _owner, ...run } = row
  const artifact_ids = publishedIds(row)
  return { ...run, own_run: row.user_id === actor, artifact_ids, result_summary: artifact_ids.length ? row.result_summary : {} }
}

// Keep this in sync with published_artifact_root in workspace_training_jobs.py.
// Historical cards predate attempt_count. A card can contradict a join but never prove it.
export function publication(workspaceId: string, artifact: Artifact, runs: Map<string, Provenance>) {
  const source = runs.get(artifact.training_run_id)
  if (!source || !artifact.training_run_id || source.id !== artifact.training_run_id || !artifact.user_id || !artifact.model_family
    || !["trained", "ready_for_review", "approved", "rejected", "deployed"].includes(artifact.status)
    || artifact.workspace_id !== workspaceId || source.workspace_id !== workspaceId || source.user_id !== artifact.user_id
    || source.task_type !== artifact.task_type || !["classification", "regression"].includes(source.task_type)
    || source.architecture !== artifact.architecture || source.cancel_requested !== false
    || (source.model_names !== undefined && (!Array.isArray(source.model_names) || !source.model_names.includes(artifact.model_family)))) return null
  const separate = source.architecture === "separate_models"
  if (separate ? !artifact.workspace_target_id : source.architecture !== "pooled_multitarget" || artifact.workspace_target_id !== null) return null
  const root = source.parent_run_id ? runs.get(source.parent_run_id) : source
  if (!root || !publishedIds(root).includes(artifact.id)) return null
  if (source.parent_run_id && (source.status !== "completed" || source.execution_scope !== (separate ? "separate_child" : "pooled_child")
    || root.id !== source.parent_run_id || root.execution_scope !== "parent" || root.workspace_id !== workspaceId
    || root.user_id !== source.user_id || !sameInputs(root, source) || root.attempt_count !== source.attempt_count)) return null
  const card = artifact.model_card
  if (card !== undefined && (!card || typeof card !== "object" || Array.isArray(card)
    || ("architecture" in card && card.architecture !== source.architecture)
    || ("task_type" in card && card.task_type !== source.task_type)
    || ("training_run_id" in card && card.training_run_id !== root.id)
    || ("attempt_count" in card && card.attempt_count !== root.attempt_count))) return null
  const summary = root.result_summary
  if (summary !== undefined && (!summary || typeof summary !== "object" || Array.isArray(summary)
    || ("architecture" in summary && summary.architecture !== root.architecture)
    || ("task_type" in summary && summary.task_type !== root.task_type)
    || ("attempt_count" in summary && summary.attempt_count !== root.attempt_count))) return null
  const groups = summary?.groups
  if (groups !== undefined && (!Array.isArray(groups) || !groups.some(group =>
    group?.workspace_target_id === artifact.workspace_target_id && group.architecture === artifact.architecture
    && group.task_type === artifact.task_type && group.candidates && Object.hasOwn(group.candidates, artifact.model_family)
    && group.candidates[artifact.model_family] && typeof group.candidates[artifact.model_family] === "object"
    && !Array.isArray(group.candidates[artifact.model_family])
    && (!("artifact_id" in group.candidates[artifact.model_family]) || group.candidates[artifact.model_family].artifact_id === artifact.id)))) return null
  return { root_run_id: root.id, attempt_count: root.attempt_count }
}

async function runIndex(db: SupabaseClient, workspace: string, artifacts: Artifact[], runs = new Map<string, Provenance>()) {
  async function lookup(ids: string[]) {
    const missing = [...new Set(ids.filter(id => id && !runs.has(id)))]
    if (!missing.length) return
    const result = await db.from("ti_training_runs").select(RUN_PROVENANCE).eq("workspace_id", workspace).in("id", missing)
    if (result.error) throw new Error("Unable to verify training runs")
    for (const row of result.data || []) runs.set(row.id, row)
  }
  await lookup(artifacts.map(row => row.training_run_id))
  await lookup(artifacts.flatMap(artifact => {
    const parent = runs.get(artifact.training_run_id)?.parent_run_id
    return parent ? [parent] : []
  }))
  return runs
}

// Check the IDs recorded by this page, including children outside its 50 rows.
// The historical candidate list has its own limit and may omit older runs.
export async function verifiedTrainingRuns(db: SupabaseClient, workspace: string, actor: string, rows: Run[]) {
  const runs = new Map<string, Provenance>(rows.map(row => [row.id, row]))
  const visible = rows.map(row => visibleRun(row, actor))
  const ids = [...new Set(visible.flatMap(row => row.artifact_ids))]
  const verified = new Map<string, string>()
  for (let start = 0; start < ids.length; start += 100) {
    const { data, error } = await db.from("ti_model_artifacts").select(PROVENANCE)
      .eq("workspace_id", workspace).in("id", ids.slice(start, start + 100))
    if (error || !data) continue
    if (!await runIndex(db, workspace, data, runs).catch(() => null)) continue
    for (const artifact of data) {
      const proof = publication(workspace, artifact, runs)
      if (proof) verified.set(artifact.id, proof.root_run_id)
    }
  }
  return visible.map(row => {
    const artifact_ids = row.artifact_ids.filter(id => verified.get(id) === row.id)
    // Keep lifecycle controls available even when provenance reads fail.
    if (artifact_ids.length === row.artifact_ids.length) return row
    return { ...row, artifact_ids, result_summary: {}, publication_unverified: true }
  })
}

export async function publishedArtifact(db: SupabaseClient, workspace: string, id: string) {
  const { data, error } = await db.from("ti_model_artifacts").select(PROVENANCE).eq("workspace_id", workspace).eq("id", id).maybeSingle()
  if (error || !data || data.id !== id) return null
  const runs = await runIndex(db, workspace, [data]).catch(() => null)
  if (!runs) return null
  const proof = publication(workspace, data, runs)
  return proof && { ...data, ...proof }
}

// Page before filtering so failed attempts cannot crowd earlier successes out of history.
export async function publishedHistory(db: SupabaseClient, workspace: string, actor: string, countOnly = false) {
  const published = []
  for (let start = 0; ; start += 100) {
    const table = db.from("ti_model_artifacts")
    const { data, error } = await (countOnly ? table.select(PROVENANCE) : table.select(ARTIFACT_SELECT))
      .eq("workspace_id", workspace).order("created_at", { ascending: false }).order("id").range(start, start + 99)
    if (error || !data) throw new Error("Unable to load model candidates")
    const runs = await runIndex(db, workspace, data)
    for (const artifact of data) {
      const proof = publication(workspace, artifact, runs)
      if (!proof) continue
      const { user_id: _owner, ...safe } = artifact
      published.push({ ...safe, ...proof, own_artifact: artifact.user_id === actor })
      if (!countOnly && published.length === 100) return published
    }
    if (data.length < 100) return published
  }
}

function resetComplete(row: Run, attempt: number) {
  return row.status === "queued" && row.progress_stage === "queued" && row.progress_percent === 0
    && row.attempt_count === attempt && row.cancel_requested === false && row.started_at === null
    && row.completed_at === null && row.last_error === null && Array.isArray(row.warnings) && !row.warnings.length
    && Array.isArray(row.artifact_ids) && !row.artifact_ids.length
    && row.result_summary && typeof row.result_summary === "object" && !Array.isArray(row.result_summary)
    && !Object.keys(row.result_summary).length
}

// Retry is recoverable without a schema change. Prepare children while the root is
// terminal, then expose the queued root last. Only that root can be claimed.
// Cancellation closes the root first, blocking publication before child cleanup.
async function transition(db: SupabaseClient, row: Run, patch: Record<string, unknown>, retry: boolean) {
  let query = db.from("ti_training_runs").update(patch)
    .eq("id", row.id).eq("workspace_id", row.workspace_id).eq("user_id", row.user_id)
    .eq("attempt_count", row.attempt_count).eq("status", row.status).eq("cancel_requested", row.cancel_requested)
    .eq("execution_scope", row.execution_scope).eq("architecture", row.architecture).eq("task_type", row.task_type)
  query = row.parent_run_id ? query.eq("parent_run_id", row.parent_run_id) : query.is("parent_run_id", null)
  const result = await query.select(RUN_SELECT).maybeSingle().then(
    response => response.error ? null : response.data, () => null,
  )
  // Only reconcile ambiguous responses with the exact intended transition.
  let live = result
  if (!live) {
    const reread = await db.from("ti_training_runs").select(RUN_SELECT)
      .eq("workspace_id", row.workspace_id).eq("id", row.id).maybeSingle()
    if (reread.error) return null
    live = reread.data
  }
  if (!live || live.id !== row.id || live.workspace_id !== row.workspace_id || live.user_id !== row.user_id
      || live.parent_run_id !== row.parent_run_id || live.execution_scope !== row.execution_scope
      || live.architecture !== row.architecture || !sameInputs(live, row)) return null
  const applied = retry ? resetComplete(live, Number(patch.attempt_count)) && Date.parse(live.queued_at) === Date.parse(String(patch.queued_at))
    : live.attempt_count === row.attempt_count && live.cancel_requested === true && live.status === "cancelled"
  return applied ? live : null
}

export async function changeAttempt(db: SupabaseClient, root: Run, retry: boolean) {
  const now = new Date().toISOString()
  const common = { progress_percent: 0, artifact_ids: [], result_summary: {}, warnings: [], last_error: null }
  const patch = retry ? {
    ...common, status: "queued", progress_stage: "queued", cancel_requested: false,
    attempt_count: root.attempt_count + 1, started_at: null, completed_at: null, queued_at: now,
    expires_at: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
  } : {
    ...common, status: "cancelled", progress_stage: "cancelled", cancel_requested: true, completed_at: now,
  }
  let children: Run[] = []
  if (root.execution_scope === "parent") {
    const result = await db.from("ti_training_runs").select(RUN_SELECT).eq("parent_run_id", root.id).eq("workspace_id", root.workspace_id)
    if (!result.error && result.data && validChildren(root, result.data, retry)) {
      children = result.data
    } else if (retry) {
      return null
    }
    // The owner can always close the exact active root. If its children
    // cannot be verified, leave them untouched and prevent dispatch.
  }
  const cancelled = !retry && await transition(db, root, patch, false)
  if (!retry && !cancelled) return null
  for (const child of children) {
    if (retry && resetComplete(child, root.attempt_count + 1)) continue
    if (!await transition(db, child, patch, retry)) {
      // A child can advance while cancellation wins the root comparison.
      const current = await db.from("ti_training_runs").select(RUN_SELECT).eq("id", child.id)
        .eq("parent_run_id", root.id).eq("workspace_id", root.workspace_id).maybeSingle()
      const live = current.data
      if (current.error || !live || !validChildren(root, children.map(c => c.id === child.id ? live : c), retry)
          || live.attempt_count !== child.attempt_count || !await transition(db, live, patch, retry)) return null
    }
  }
  return cancelled || await transition(db, root, patch, true)
}
