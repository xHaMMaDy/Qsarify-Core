"use client"

import { useEffect, useState } from "react"
import { AlertTriangle, ArrowRight, FolderPlus, Loader2, Sparkles, X } from "lucide-react"
import { ApiRequestError, fetchJson } from "@/lib/target-intelligence/client-api"

export type StudyChoice = {
  id: string
  name: string
  status: string
  target_count?: number
  original_question?: string | null
}

type TargetStudyDialogProps = {
  open: boolean
  targetName: string
  studies: StudyChoice[]
  defaultStudyId: string | null
  busy: boolean
  error: string | null
  crossRun: boolean
  onClose: () => void
  onAdd: (studyId: string, decision?: "add_to_current") => void
  onCreate: (name: string) => void
}

function errorText(reason: unknown) {
  if (reason instanceof ApiRequestError) return reason.message + (reason.requestId ? ` (Request ${reason.requestId})` : "")
  return reason instanceof Error ? reason.message : "Unable to generate a Study name"
}

export default function TargetStudyDialog({ open, targetName, studies, defaultStudyId, busy, error, crossRun, onClose, onAdd, onCreate }: TargetStudyDialogProps) {
  const [selectedStudyId, setSelectedStudyId] = useState(defaultStudyId || "")
  const [createMode, setCreateMode] = useState(false)
  const [newName, setNewName] = useState("")
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const [suggestionRationale, setSuggestionRationale] = useState("")
  const [suggestionBusy, setSuggestionBusy] = useState(false)
  const [suggestionError, setSuggestionError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setSelectedStudyId(defaultStudyId || studies.find((study) => study.status !== "archived")?.id || "")
    setCreateMode(false)
    setNewName("")
    setSuggestion(null)
    setSuggestionRationale("")
    setSuggestionError(null)
  }, [defaultStudyId, open, studies])

  async function suggestName() {
    setSuggestionBusy(true)
    setSuggestionError(null)
    try {
      const result = await fetchJson<{ suggested_name: string; rationale?: string }>("/api/target-intelligence/study-name", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target_name: targetName }),
      })
      setSuggestion(result.suggested_name)
      setSuggestionRationale(result.rationale || "")
      setNewName(result.suggested_name)
    } catch (reason) {
      setSuggestionError(errorText(reason))
    } finally {
      setSuggestionBusy(false)
    }
  }

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy && !suggestionBusy) onClose() }}>
      <div className="w-full max-w-xl rounded-3xl border border-stone-700 bg-stone-950 p-6 shadow-2xl sm:p-8" role="dialog" aria-modal="true" aria-labelledby="target-study-dialog-title" aria-describedby="target-study-dialog-description">
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">Preserve target provenance</p><h2 id="target-study-dialog-title" className="mt-2 text-2xl font-semibold text-white">Add target to a Study</h2><p id="target-study-dialog-description" className="mt-2 text-sm text-stone-400">{targetName}</p></div><button type="button" onClick={onClose} disabled={busy || suggestionBusy} className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-stone-700 text-stone-400 hover:text-white disabled:opacity-50" aria-label="Close add target dialog"><X className="h-4 w-4" /></button></div>
        {crossRun && <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100" role="alert"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" /><div><p className="font-semibold">This target is from another research run</p><p className="mt-1 leading-5 text-amber-200/80">Choose explicitly whether to add it to the selected Study. The original report and source provenance remain attached.</p></div></div>}
        {!createMode ? <><div className="mt-6 space-y-2" role="radiogroup" aria-label="Choose a Study">{studies.length === 0 && <p className="rounded-xl border border-dashed border-stone-700 p-4 text-sm text-stone-400">No active Study exists yet. Create one below.</p>}{studies.filter((study) => study.status !== "archived").map((study) => <label key={study.id} className={`flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition ${selectedStudyId === study.id ? "border-violet-400/50 bg-violet-500/10" : "border-stone-800 bg-stone-900/40 hover:border-stone-600"}`}><input type="radio" name="target-study" value={study.id} checked={selectedStudyId === study.id} onChange={() => setSelectedStudyId(study.id)} className="h-4 w-4 border-stone-600 bg-stone-900 text-violet-500 focus:ring-violet-400" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-stone-100">{study.name}</span><span className="mt-1 block text-xs text-stone-500">{study.target_count || 0} targets · <span className="capitalize">{study.status.replaceAll("_", " ")}</span></span></span>{selectedStudyId === study.id && <ArrowRight className="h-4 w-4 text-violet-300" />}</label>)}</div><button type="button" onClick={() => setCreateMode(true)} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-xl border border-stone-700 px-3 py-2 text-sm font-semibold text-stone-300 hover:border-rose-400/40 hover:text-white"><FolderPlus className="h-4 w-4" />Create a new Study</button><div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={onClose} disabled={busy} className="min-h-11 rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 hover:text-white">Cancel</button><button type="button" onClick={() => onAdd(selectedStudyId, crossRun ? "add_to_current" : undefined)} disabled={busy || !selectedStudyId} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Add to selected Study</button></div></> : <form onSubmit={(event) => { event.preventDefault(); if (newName.trim()) onCreate(newName.trim()) }}><label className="mt-6 block text-sm font-semibold text-stone-200">Study name<input value={newName} onChange={(event) => setNewName(event.target.value)} required maxLength={200} autoFocus className="mt-2 min-h-11 w-full rounded-xl border border-stone-700 bg-stone-900 px-3 text-sm text-white outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-500/20" placeholder="e.g. Breast cancer target study" /></label><div className="mt-3 rounded-2xl border border-violet-400/20 bg-violet-500/5 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-violet-200"><Sparkles className="h-4 w-4" />AI-assisted suggestion</div><button type="button" onClick={() => void suggestName()} disabled={suggestionBusy || busy} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-violet-400/30 px-3 py-1.5 text-xs font-semibold text-violet-200 hover:bg-violet-500/10 disabled:opacity-50">{suggestionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Suggest a name</button></div>{suggestion && <p className="mt-2 text-xs leading-5 text-stone-400">Suggested: <span className="font-semibold text-stone-200">{suggestion}</span>{suggestionRationale ? ` · ${suggestionRationale}` : ""}</p>}{suggestionError && <p className="mt-2 text-xs text-rose-200" role="alert">{suggestionError}</p>}<p className="mt-2 text-xs leading-5 text-stone-500">Review and edit the suggestion before creating the Study. Your confirmation is required.</p></div><p className="mt-3 text-xs leading-5 text-stone-500">The selected target and its original report context will be added after the Study is created.</p><div className="mt-7 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button type="button" onClick={() => setCreateMode(false)} disabled={busy || suggestionBusy} className="min-h-11 rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 hover:text-white">Back</button><button type="submit" disabled={busy || suggestionBusy || !newName.trim()} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-500 disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Create and add target</button></div></form>}
        {error && <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-500/10 p-3 text-sm text-rose-100" role="alert">{error}</p>}
      </div>
    </div>
  )
}
