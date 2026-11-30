"use client"

import { FormEvent, useState } from "react"
import { Loader2, UserPlus, Users, X } from "lucide-react"
import InAppConfirmDialog from "@/components/target-intelligence/InAppConfirmDialog"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"
import { WORKSPACE_ROLES, type WorkspaceRole } from "@/lib/target-intelligence/workspace-contracts"
import type { StudyMember } from "@/lib/target-intelligence/workspace-types"

type StudyMembersPanelProps = { workspaceId: string; role: WorkspaceRole; initialMembers: StudyMember[] }

const assignableRoles = WORKSPACE_ROLES.filter((role) => role !== "owner")

function errorText(reason: unknown) {
  if (reason instanceof ApiRequestError) return `${reason.message}${reason.requestId ? ` (Request ${reason.requestId})` : ""}`
  return reason instanceof Error ? reason.message : "The member action could not be completed"
}

export default function StudyMembersPanel({ workspaceId, role, initialMembers }: StudyMembersPanelProps) {
  const [members, setMembers] = useState(initialMembers)
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState("")
  const [newRole, setNewRole] = useState<WorkspaceRole>("viewer")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removeTarget, setRemoveTarget] = useState<StudyMember | null>(null)
  const canManage = role === "owner" || role === "admin"

  async function addMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || busy) return
    setBusy(true); setError(null)
    try {
      const result = await fetchJson<{ member: StudyMember }>(`/api/target-intelligence/workspaces/${workspaceId}/members`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: email.trim(), role: newRole }) })
      setMembers((current) => [...current.filter((member) => member.user_id !== result.member.user_id), result.member])
      setEmail("")
      setOpen(false)
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  async function changeRole(member: StudyMember, nextRole: WorkspaceRole) {
    setBusy(true); setError(null)
    try {
      const result = await fetchJson<{ member: StudyMember }>(`/api/target-intelligence/workspaces/${workspaceId}/members`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ member_id: member.id, role: nextRole }) })
      setMembers((current) => current.map((item) => item.id === member.id ? { ...item, ...result.member } : item))
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  async function removeMember() {
    if (!removeTarget || busy) return
    setBusy(true); setError(null)
    try {
      await fetchJson(`/api/target-intelligence/workspaces/${workspaceId}/members`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ member_id: removeTarget.id }) })
      setMembers((current) => current.filter((member) => member.id !== removeTarget.id))
      setRemoveTarget(null)
    } catch (reason) { setError(errorText(reason)) } finally { setBusy(false) }
  }

  return <section className="rounded-2xl border border-stone-800 bg-stone-900/35 p-5" aria-labelledby="study-members-title"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><Users className="h-4 w-4 text-violet-300" /><div><h3 id="study-members-title" className="text-sm font-semibold text-white">Study access</h3><p className="mt-1 text-xs text-stone-500">{members.length} active member{members.length === 1 ? "" : "s"} · your role: {role}</p></div></div>{canManage && <button type="button" onClick={() => { setError(null); setOpen((value) => !value) }} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-violet-400/30 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/10"><UserPlus className="h-3.5 w-3.5" />Add member</button>}</div>{error && <p className="mt-3 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-xs text-rose-100" role="alert">{error}</p>}{open && canManage && <form onSubmit={addMember} className="mt-4 grid gap-2 rounded-xl border border-violet-400/20 bg-violet-500/5 p-3 sm:grid-cols-[minmax(0,1fr)_150px_auto]"><label className="sr-only" htmlFor="study-member-email">Member email</label><input id="study-member-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required placeholder="researcher@example.com" className="min-h-10 rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm text-white outline-none focus:border-violet-400" /><label className="sr-only" htmlFor="study-member-role">Member role</label><select id="study-member-role" value={newRole} onChange={(event) => setNewRole(event.target.value as WorkspaceRole)} className="min-h-10 rounded-lg border border-stone-700 bg-stone-950 px-3 text-sm capitalize text-white outline-none focus:border-violet-400">{assignableRoles.map((item) => <option key={item} value={item}>{item}</option>)}</select><button type="submit" disabled={busy || !email.trim()} className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50">{busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Add</button></form>}{members.length > 0 && <div className="mt-4 space-y-2">{members.map((member) => <div key={member.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-800 px-3 py-3"><div className="min-w-0"><p className="truncate text-xs font-semibold text-stone-200">{member.profile?.full_name || member.profile?.email || member.user_id}</p><p className="mt-1 text-[10px] text-stone-500">{member.accepted_at ? "Accepted" : "Pending"} · <span className="font-mono" dir="ltr">{member.user_id.slice(0, 8)}…</span></p></div>{member.role === "owner" ? <span className="rounded-full border border-rose-400/25 bg-rose-500/10 px-2 py-1 text-[10px] font-semibold text-rose-200">Owner</span> : canManage ? <div className="flex items-center gap-2"><label className="sr-only" htmlFor={`member-role-${member.id}`}>Role for {member.profile?.email || member.user_id}</label><select id={`member-role-${member.id}`} value={member.role} disabled={busy} onChange={(event) => void changeRole(member, event.target.value as WorkspaceRole)} className="rounded-lg border border-stone-700 bg-stone-950 px-2 py-1.5 text-xs capitalize text-stone-200"><option value="editor">editor</option><option value="reviewer">reviewer</option><option value="viewer">viewer</option><option value="admin">admin</option></select><button type="button" onClick={() => setRemoveTarget(member)} disabled={busy} className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-stone-700 text-stone-500 hover:border-rose-400/40 hover:text-rose-200" aria-label={`Remove ${member.profile?.email || member.user_id} from Study`}><X className="h-3.5 w-3.5" /></button></div> : <span className="text-xs capitalize text-stone-400">{member.role}</span>}</div>)}</div>}
    <InAppConfirmDialog open={Boolean(removeTarget)} title="Remove this Study member?" description={`They will lose access to ${removeTarget?.profile?.email || "this Study"}. Existing Study data is not deleted.`} confirmLabel="Remove member" destructive busy={busy} onCancel={() => { if (!busy) setRemoveTarget(null) }} onConfirm={() => void removeMember()} />
  </section>
}

