"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { Loader2, CheckCircle2 } from "lucide-react"

const CHANNEL_NAME = "qsarify-oauth"
const STORAGE_KEY = "oauth_result"

function PopupCloseInner() {
  const searchParams = useSearchParams()
  const [status, setStatus] = useState<"signaling" | "done">("signaling")

  useEffect(() => {
    const success = searchParams.get("success") === "true"
    const rawRedirect = searchParams.get("redirectTo") || "/onboarding"
    // Validate redirect: must start with /, not //, no protocol, no backslash (browser normalizes \ to /)
    const redirectTo = (rawRedirect.startsWith('/') && !rawRedirect.startsWith('//') && !rawRedirect.includes('://') && !rawRedirect.includes('\\'))
      ? rawRedirect
      : '/onboarding'
    const error = searchParams.get("error") || ""
    const message = { type: "oauth_callback", success, redirectTo, error }

    // ── Channel 1: localStorage (most reliable cross-window) ──
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(message))
    } catch {}

    // ── Channel 2: BroadcastChannel ──
    try {
      const bc = new BroadcastChannel(CHANNEL_NAME)
      bc.postMessage(message)
      setTimeout(() => bc.close(), 1000)
    } catch {}

    // ── Channel 3: postMessage to opener (may be null due to COOP) ──
    try {
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(message, window.location.origin)
      }
    } catch {}

    setStatus("done")

    // Close popup after a short delay to allow signals to propagate
    const closeTimer = setTimeout(() => {
      try { window.close() } catch {}
      // If window.close() didn't work, navigate as a last resort
      setTimeout(() => {
        if (!document.hidden) {
          window.location.href = success ? redirectTo : `/login?error=${error || "oauth_error"}`
        }
      }, 2000)
    }, 800)

    return () => clearTimeout(closeTimer)
  }, [searchParams])

  return (
    <div className="flex items-center justify-center min-h-screen bg-stone-950">
      <div className="flex flex-col items-center gap-3 text-stone-400">
        {status === "done" ? (
          <CheckCircle2 className="w-6 h-6 text-emerald-400" />
        ) : (
          <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
        )}
        <p className="text-sm">
          {status === "done" ? "Sign in complete — closing…" : "Completing sign in…"}
        </p>
      </div>
    </div>
  )
}

export default function PopupClosePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-screen bg-stone-950">
          <div className="flex flex-col items-center gap-3 text-stone-400">
            <Loader2 className="w-6 h-6 animate-spin text-rose-400" />
            <p className="text-sm">Completing sign in…</p>
          </div>
        </div>
      }
    >
      <PopupCloseInner />
    </Suspense>
  )
}

