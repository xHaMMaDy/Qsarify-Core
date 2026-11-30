"use client"

import { useEffect, useRef } from "react"
import { AlertTriangle, X } from "lucide-react"

type InAppConfirmDialogProps = {
  open: boolean
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  destructive?: boolean
  busy?: boolean
  onConfirm: () => void
  onCancel: () => void
  children?: React.ReactNode
}

export default function InAppConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
  children,
}: InAppConfirmDialogProps) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    cancelRef.current?.focus()
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel()
    }
    document.addEventListener("keydown", onKeyDown)
    return () => document.removeEventListener("keydown", onKeyDown)
  }, [busy, onCancel, open])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onCancel() }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="in-app-confirm-title" aria-describedby="in-app-confirm-description" className="w-full max-w-md rounded-2xl border border-stone-700 bg-stone-950 p-6 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${destructive ? "border-rose-400/30 bg-rose-500/10 text-rose-300" : "border-violet-400/30 bg-violet-500/10 text-violet-300"}`}><AlertTriangle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <h2 id="in-app-confirm-title" className="text-lg font-semibold text-white">{title}</h2>
            <p id="in-app-confirm-description" className="mt-2 text-sm leading-6 text-stone-300">{description}</p>
          </div>
          <button type="button" onClick={onCancel} disabled={busy} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-stone-700 text-stone-400 transition hover:border-stone-500 hover:text-white disabled:opacity-50" aria-label="Close confirmation dialog"><X className="h-4 w-4" /></button>
        </div>
        {children && <div className="mt-4">{children}</div>}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button ref={cancelRef} type="button" onClick={onCancel} disabled={busy} className="min-h-11 rounded-xl border border-stone-700 px-4 py-2 text-sm font-semibold text-stone-300 transition hover:border-stone-500 hover:text-white disabled:opacity-50">{cancelLabel}</button>
          <button type="button" onClick={onConfirm} disabled={busy} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold text-white transition disabled:cursor-wait disabled:opacity-60 ${destructive ? "bg-rose-600 hover:bg-rose-500" : "bg-violet-600 hover:bg-violet-500"}`}>{busy ? "Working…" : confirmLabel}</button>
        </div>
      </div>
    </div>
  )
}

