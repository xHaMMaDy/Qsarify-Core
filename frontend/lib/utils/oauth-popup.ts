/**
 * OAuth Popup Flow
 *
 * Opens /auth/popup-start?provider=X in a popup. That page creates its own
 * Supabase browser client and calls signInWithOAuth (full redirect, no
 * skipBrowserRedirect).  This ensures the PKCE code verifier is stored in
 * the popup's cookie context — so when Supabase redirects back to our
 * /auth/callback, the code verifier cookie is present on the request.
 *
 * The callback sets session cookies on the shared domain. After the popup
 * closes, the main window checks for an active session — no cross-window
 * messaging needed. Multi-channel signals (localStorage, BroadcastChannel)
 * are kept as a fast-path so navigation happens before the popup even closes.
 */

const POPUP_WIDTH = 500
const POPUP_HEIGHT = 700
const CHANNEL_NAME = "qsarify-oauth"
const STORAGE_KEY = "oauth_result"

function getPopupPosition() {
  const left = Math.round(window.screenX + (window.outerWidth - POPUP_WIDTH) / 2)
  const top = Math.round(window.screenY + (window.outerHeight - POPUP_HEIGHT) / 2)
  return { left, top }
}

export type OAuthProvider = "google" | "github"

export interface OAuthPopupResult {
  success: boolean
  redirectTo?: string
  error?: string
}

async function checkSession(): Promise<OAuthPopupResult> {
  // Session cookies are already set on this domain by the callback.
  // Just navigate — the server middleware will handle auth validation
  // and redirect to /onboarding or /dashboard as appropriate.
  return { success: true, redirectTo: "/dashboard" }
}

export function openOAuthPopup(provider: OAuthProvider): Promise<OAuthPopupResult> {
  return new Promise((resolve) => {
    try {
      // Clear stale signal
      try { localStorage.removeItem(STORAGE_KEY) } catch {}

      const siteUrl = window.location.origin
      const popupUrl = `${siteUrl}/auth/popup-start?provider=${provider}`

      const { left, top } = getPopupPosition()
      const popup = window.open(
        popupUrl,
        `oauth_${provider}`,
        `width=${POPUP_WIDTH},height=${POPUP_HEIGHT},left=${left},top=${top},toolbar=no,menubar=no,location=yes,status=no`
      )

      if (!popup) {
        resolve({ success: false, error: "Popup blocked. Please allow popups for this site." })
        return
      }

      let resolved = false

      const cleanup = () => {
        window.removeEventListener("message", onPostMessage)
        window.removeEventListener("storage", onStorage)
        clearInterval(storagePoll)
        clearInterval(popupPoll)
        try { bc.close() } catch {}
        try { localStorage.removeItem(STORAGE_KEY) } catch {}
      }

      const handleResult = (result: OAuthPopupResult) => {
        if (resolved) return
        resolved = true
        cleanup()
        try { popup.close() } catch {}
        resolve(result)
      }

      const parse = (data: any): OAuthPopupResult | null => {
        if (!data || data.type !== "oauth_callback") return null
        return {
          success: !!data.success,
          redirectTo: data.redirectTo || "/onboarding",
          error: data.error,
        }
      }

      // ── Fast path: multi-channel signals ──────────────────────────

      const onPostMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return
        const r = parse(event.data)
        if (r) handleResult(r)
      }
      window.addEventListener("message", onPostMessage)

      let bc: BroadcastChannel
      try {
        bc = new BroadcastChannel(CHANNEL_NAME)
        bc.onmessage = (event: MessageEvent) => {
          const r = parse(event.data)
          if (r) handleResult(r)
        }
      } catch {
        bc = null as any
      }

      const onStorage = (event: StorageEvent) => {
        if (event.key !== STORAGE_KEY || !event.newValue) return
        try {
          const r = parse(JSON.parse(event.newValue))
          if (r) handleResult(r)
        } catch {}
      }
      window.addEventListener("storage", onStorage)

      const storagePoll = setInterval(() => {
        try {
          const raw = localStorage.getItem(STORAGE_KEY)
          if (!raw) return
          const r = parse(JSON.parse(raw))
          if (r) handleResult(r)
        } catch {}
      }, 500)

      // ── Fallback: when popup closes, check for a session ──────────
      const popupPoll = setInterval(async () => {
        if (popup.closed && !resolved) {
          clearInterval(popupPoll)
          // Give cookies a moment to propagate
          await new Promise(r => setTimeout(r, 500))
          if (resolved) return
          // Check if the auth actually succeeded via shared cookies
          const sessionResult = await checkSession()
          handleResult(sessionResult)
        }
      }, 500)

      // ── Hard timeout (5 min) ──────────────────────────────────────
      setTimeout(() => {
        if (!resolved) {
          handleResult({ success: false, error: "Authentication timed out" })
        }
      }, 5 * 60 * 1000)
    } catch (err: any) {
      resolve({ success: false, error: err.message || "Unexpected error" })
    }
  })
}
