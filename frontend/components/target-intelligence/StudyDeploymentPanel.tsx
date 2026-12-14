"use client"

import { useCallback, useEffect, useState } from "react"
import { ExternalLink, Globe2, Loader2, LockKeyhole, Pencil, Rocket, Sparkles, Trash2, X } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"

type Artifact = { id: string; own_artifact: boolean; workspace_id: string; root_run_id: string; attempt_count: number; workspace_target_id: string | null; model_family: string; task_type: string; architecture: string; status: string }
type Deployment = { id: string; name: string; display_name?: string | null; description?: string | null; status: string; public_slug?: string | null; visibility?: string; allow_public_predictions?: boolean; allow_public_download?: boolean; task_type: string; model_family: string; created_at: string }
type PendingAction = { type: "disable" | "delete" | "rollback"; deployment: Deployment; targetId?: string }

function sourceLabel(item: Artifact) {
  const scope = item.workspace_target_id ? "Target " + item.workspace_target_id : "Pooled targets"
  return item.root_run_id ? `Run ${item.root_run_id} · Attempt ${item.attempt_count} · ${scope}` : "Run details unavailable"
}

function errorText(reason: unknown) { return reason instanceof ApiRequestError ? reason.message + (reason.requestId ? " (Request " + reason.requestId + ")" : "") : reason instanceof Error ? reason.message : "The deployment action could not be completed" }

export default function StudyDeploymentPanel(props: { workspaceId: string }) {
  return <Panel key={props.workspaceId} {...props} />
}

function Panel({ workspaceId }: { workspaceId: string }) {
  const [artifacts, setArtifacts] = useState<Artifact[]>([])
  const [deployments, setDeployments] = useState<Deployment[]>([])
  const [artifactId, setArtifactId] = useState("")
  const [name, setName] = useState("")
  const [slug, setSlug] = useState("")
  const [visibility, setVisibility] = useState("unlisted")
  const [description, setDescription] = useState("")
  const [allowPublic, setAllowPublic] = useState(true)
  const [allowPublicDownload, setAllowPublicDownload] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editDescription, setEditDescription] = useState("")
  const [editSlug, setEditSlug] = useState("")

  const [canDeploy, setCanDeploy] = useState(false)
  const load = useCallback(async () => {
    setArtifactId("")
    setConfirmOpen(false)
    setArtifacts([])
    try {
      const [a, d] = await Promise.all([
        fetchJson<{ artifacts: Artifact[]; can_deploy: boolean }>(`/api/target-intelligence/workspaces/${workspaceId}/artifacts`, { cache: "no-store" }),
        fetchJson<{ deployments: Deployment[] }>(`/api/target-intelligence/deployments?workspace_id=${workspaceId}`, { cache: "no-store" }),
      ])
      setCanDeploy(a.can_deploy === true)
      setArtifacts(a.artifacts || [])
      setDeployments(d.deployments || [])
    } catch (reason) { setError(errorText(reason)) } finally { setLoading(false) }
  }, [workspaceId])
  useEffect(() => { void load() }, [load])

  const approved = artifacts.filter((item) => item.own_artifact && item.status === "approved" && item.workspace_id === workspaceId && item.root_run_id && Number.isInteger(item.attempt_count))
  const selected = approved.find(item => item.id === artifactId)
  const disabled = deployments.filter((item) => item.status === "deactivated")

  async function deploy() { if (!canDeploy || !selected) return; setBusy(true); setError(null); try { await fetchJson(`/api/target-intelligence/workspaces/${workspaceId}/deployments`, { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": "deployment-" + crypto.randomUUID() }, body: JSON.stringify({ artifact_id: artifactId, confirm_deployment: true, name, display_name: name, public_slug: slug, visibility, description, allow_public_predictions: allowPublic, allow_public_download: allowPublicDownload }) }); setConfirmOpen(false); await load() } catch (reason) { setError(errorText(reason)); await load() } finally { setBusy(false) } }
  async function manageDeployment() { if (!pendingAction) return; setBusy(true); setError(null); try { const url = `/api/target-intelligence/deployments/${pendingAction.deployment.id}`; if (pendingAction.type === "delete") await fetchJson(url, { method: "DELETE" }); else await fetchJson(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pendingAction.type === "rollback" ? { action: "rollback", target_deployment_id: pendingAction.targetId } : { action: "deactivate" }) }); setPendingAction(null); await load() } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) } }
  async function saveMetadata(deployment: Deployment) { setBusy(true); setError(null); try { await fetchJson(`/api/target-intelligence/deployments/${deployment.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "update", display_name: editName, description: editDescription, public_slug: editSlug, visibility: deployment.visibility, allow_public_predictions: deployment.allow_public_predictions, allow_public_download: deployment.allow_public_download }) }); setEditingId(null); await load() } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) } }
  function beginEdit(deployment: Deployment) { setEditingId(deployment.id); setEditName(deployment.display_name || deployment.name); setEditDescription(deployment.description || ""); setEditSlug(deployment.public_slug || "") }

  if (loading) return <div className="flex items-center justify-center rounded-2xl border border-stone-800 bg-stone-900/50 p-9 text-sm text-stone-400"><Loader2 className="mr-2 h-4 w-4 motion-safe:animate-spin" />Loading approved artifacts…</div>
  return <>
    <div className="space-y-5">
      <div className="rounded-2xl border border-emerald-400/20 bg-emerald-500/5 p-4"><div className="flex items-start gap-3"><Rocket className="mt-0.5 h-5 w-5 text-emerald-300" /><div><p className="font-semibold text-emerald-100">Owner-controlled deployment</p><p className="mt-1 text-xs leading-5 text-stone-400">Only approved candidates can be published. Public access is unlisted by default and artifact download stays off until you enable it.</p></div></div></div>
      {error && <p className="rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      {!canDeploy ? <p>Only owners and administrators can deploy models.</p> : !approved.length ? <div className="rounded-2xl border border-dashed border-stone-700 p-8 text-center"><LockKeyhole className="mx-auto h-6 w-6 text-amber-300" /><p className="mt-3 font-semibold text-stone-200">Approve a candidate first</p><p className="mt-2 text-sm text-stone-500">Return to Candidate review and approve one immutable artifact before deployment.</p></div> : <>
        <label className="block text-sm font-semibold text-stone-200">Approved candidate from Study history<select value={artifactId} onChange={(event) => setArtifactId(event.target.value)} className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-emerald-400"><option value="">Choose a candidate</option>{approved.map((item) => <option key={item.id} value={item.id}>{item.model_family.replaceAll("_", " ")} · {item.task_type} · {item.architecture.replaceAll("_", " ")} · {sourceLabel(item)}</option>)}</select></label>
        {selected && <p className="break-all text-xs text-stone-300">{sourceLabel(selected)}</p>}
        <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm font-semibold text-stone-200">Deployment name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Breast cancer QSAR v1" className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-emerald-400" /></label><label className="block text-sm font-semibold text-stone-200">Share slug <span className="font-normal text-stone-500">(optional)</span><input value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="breast-cancer-qsar" className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-emerald-400" /></label></div>
        <label className="block text-sm font-semibold text-stone-200">Description<textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="mt-2 w-full rounded-xl border border-stone-700 bg-stone-900 p-3 text-sm text-white outline-none focus:border-emerald-400" /></label>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-950/60 p-4"><div className="flex flex-wrap gap-4"><label className="inline-flex items-center gap-3 text-sm text-stone-200"><input type="checkbox" checked={allowPublic} onChange={(event) => setAllowPublic(event.target.checked)} className="h-4 w-4 rounded border-stone-600 bg-stone-900 text-emerald-500 focus:ring-emerald-400" />Allow public prediction</label><label className="inline-flex items-center gap-3 text-sm text-stone-200"><input type="checkbox" checked={allowPublicDownload} onChange={(event) => setAllowPublicDownload(event.target.checked)} className="h-4 w-4 rounded border-stone-600 bg-stone-900 text-emerald-500 focus:ring-emerald-400" />Allow public download</label></div><label className="text-sm font-semibold text-stone-200">Visibility<select value={visibility} onChange={(event) => setVisibility(event.target.value)} className="ml-2 min-h-10 rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white"><option value="unlisted">Unlisted link</option><option value="public">Public</option></select></label><button type="button" onClick={() => setConfirmOpen(true)} disabled={busy || !selected} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"><Globe2 className="h-4 w-4" />Create deployment</button></div>
      </>}
      {deployments.length > 0 && <div className="space-y-3"><p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Existing deployments</p>{deployments.map((deployment) => <article key={deployment.id} className="rounded-2xl border border-stone-800 bg-stone-900/45 p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="font-semibold text-stone-100">{deployment.display_name || deployment.name}</p><p className="mt-1 text-xs capitalize text-stone-500">{deployment.status} · {deployment.visibility || "unlisted"} · {deployment.task_type} · {deployment.model_family.replaceAll("_", " ")}</p></div><span className={`rounded-lg border px-2 py-1 text-[11px] font-semibold ${deployment.status === "ready" ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200" : "border-stone-700 text-stone-400"}`}>{deployment.status === "ready" ? "Active" : "Disabled"}</span></div>{editingId === deployment.id ? <div className="mt-4 space-y-3 rounded-xl border border-violet-400/20 bg-violet-500/5 p-3"><label className="block text-xs font-semibold text-stone-300">Display name<input value={editName} onChange={(event) => setEditName(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-white" /></label><label className="block text-xs font-semibold text-stone-300">Description<textarea value={editDescription} onChange={(event) => setEditDescription(event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-stone-700 bg-stone-950 p-3 text-sm text-white" /></label><label className="block text-xs font-semibold text-stone-300">Share slug<input value={editSlug} onChange={(event) => setEditSlug(event.target.value)} className="mt-1 min-h-10 w-full rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-white" /></label><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void saveMetadata(deployment)} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Save metadata</button><button type="button" onClick={() => setEditingId(null)} disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300"><X className="h-3.5 w-3.5" />Cancel</button></div></div> : <><p className="mt-3 text-xs leading-5 text-stone-500">{deployment.description || "No public description"}{deployment.allow_public_download ? " · Public download enabled" : " · Public download disabled"}</p><div className="mt-4 flex flex-wrap gap-2"><a href={`/p/${deployment.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-emerald-300 hover:text-emerald-200">Open public page <ExternalLink className="h-3.5 w-3.5" /></a>{canDeploy && <><button type="button" onClick={() => beginEdit(deployment)} disabled={busy} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-stone-700 px-3 py-2 text-xs font-semibold text-stone-300 hover:text-white"><Pencil className="h-3.5 w-3.5" />Edit metadata</button>{deployment.status === "ready" ? <button type="button" onClick={() => setPendingAction({ type: "disable", deployment })} disabled={busy} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-amber-400/30 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/10">Disable</button> : <button type="button" onClick={() => setPendingAction({ type: "delete", deployment })} disabled={busy} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-rose-400/30 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" />Delete</button>}{deployment.status === "ready" && disabled.length > 0 && <button type="button" onClick={() => setPendingAction({ type: "rollback", deployment, targetId: disabled[0].id })} disabled={busy} className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-violet-400/30 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/10">Rollback previous</button>}</>}</div></>}</article>)}</div>}
      <p className="flex items-center gap-2 text-xs text-stone-500"><Sparkles className="h-3.5 w-3.5 text-violet-300" />Public links are unlisted by default; UUID ownership and database policy enforce access.</p>
    </div>
    <InAppConfirmDialog open={canDeploy && Boolean(selected) && confirmOpen} title="Create this deployment?" description="The approved artifact will be registered as an immutable deployment version. Public access follows your visibility and prediction choices; public downloads remain disabled unless explicitly enabled." confirmLabel="Create deployment" busy={busy} onCancel={() => { if (!busy) setConfirmOpen(false) }} onConfirm={() => void deploy()}>{selected && <p className="break-all text-sm">{selected.model_family} · {sourceLabel(selected)}</p>}</InAppConfirmDialog>
    <InAppConfirmDialog open={Boolean(pendingAction)} title={pendingAction?.type === "disable" ? "Disable this deployment?" : pendingAction?.type === "rollback" ? "Rollback this deployment?" : "Delete this deployment?"} description={pendingAction?.type === "disable" ? "Prediction access will stop immediately. The deployment record remains in history and can be deleted later." : pendingAction?.type === "rollback" ? "The selected disabled deployment will become the active version and this deployment will be disabled." : "This permanently removes the disabled deployment registration. Its source Study artifact and audit history remain preserved."} confirmLabel={pendingAction?.type === "disable" ? "Disable deployment" : pendingAction?.type === "rollback" ? "Rollback deployment" : "Delete deployment"} destructive={pendingAction?.type === "delete"} busy={busy} onCancel={() => { if (!busy) setPendingAction(null) }} onConfirm={() => void manageDeployment()} />
  </>
}
