"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"

/**
 * OAuth popup starter — runs INSIDE the popup window.
 *
 * The main window opens this page in a popup with ?provider=google|github.
 * This page creates a Supabase browser client and calls signInWithOAuth
 * WITHOUT skipBrowserRedirect, so the PKCE code verifier is stored in
 * THIS window's cookie context. When Supabase redirects back to our
 * /auth/callback, the code verifier cookie is present on the request.
 */
function PopupStartInner() {
  const searchParams = useSearchParams()
  const provider = searchParams.get("provider") as "google" | "github" | null
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!provider || !["google", "github"].includes(provider)) {
      setError("Invalid provider")
      return
    }

    let mounted = true

    async function startOAuth() {
      try {
        const { getSupabase } = await import("@/lib/supabase/client")
        const supabase = await getSupabase()
        if (!supabase) {
          if (mounted) setError("Auth service unavailable")
          return
        }

        // Set popup cookie so the callback knows to redirect to popup-close
        document.cookie = "oauth_popup=true; path=/; max-age=300; SameSite=Lax"

        const currentOrigin = window.location.origin
        const siteUrl = currentOrigin === "https://qsarify.com"
          ? currentOrigin
          : process.env.NEXT_PUBLIC_SITE_URL || currentOrigin

        const { error: oauthError } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: `${siteUrl}/auth/callback`,
            // Do NOT use skipBrowserRedirect — let the popup navigate
          },
        })

        if (oauthError && mounted) {
          setError(oauthError.message)
        }
      } catch (err: any) {
        if (mounted) setError(err.message || "Failed to start authentication")
      }
    }

    startOAuth()
    return () => { mounted = false }
  }, [provider])

  if (error) {
    return (
      <div className="min-h-screen bg-stone-950 flex items-center justify-center p-4">
        <div className="text-center">
          <p className="text-red-400 text-sm mb-4">{error}</p>
          <button
            onClick={() => window.close()}
            className="text-stone-400 text-sm hover:text-white"
          >
            Close window
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-stone-950 flex items-center justify-center p-4">
      <div className="text-center space-y-3">
        <div className="w-8 h-8 border-2 border-rose-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-stone-300 text-sm">
          Redirecting to {provider === "google" ? "Google" : "GitHub"}…
        </p>
      </div>
    </div>
  )
}

export default function PopupStartPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-stone-950 flex items-center justify-center">
          <div className="w-8 h-8 border-2 border-rose-500 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PopupStartInner />
    </Suspense>
  )
}
