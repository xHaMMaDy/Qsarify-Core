"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"

export default function SessionDebug() {
  const [sessionInfo, setSessionInfo] = useState<any>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function checkSession() {
      try {
        const supabase = await createClient()
        const { data: { user }, error: userError } = await supabase.auth.getUser()

        const localStorageKeys: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (key && key.includes('supabase')) {
            // Do not display or log Supabase storage values; they may contain
            // access/refresh tokens. The key name is sufficient for debugging.
            localStorageKeys.push(key)
          }
        }

        setSessionInfo({
          user: user ? {
            id: user.id,
          } : null,
          userError,
          localStorageKeys,
          timestamp: new Date().toISOString()
        })
      } catch (error: any) {
        console.error('Session debug failed')
        setSessionInfo({ error: error?.message || String(error) })
      } finally {
        setLoading(false)
      }
    }

    checkSession()
  }, [])

  if (loading) {
    return (
      <div className="admin-card p-4 mb-4">
        <h3 className="text-foreground font-bold mb-2">🔍 Session Debug (Loading...)</h3>
      </div>
    )
  }

  return (
    <div className="admin-card p-4 mb-4">
      <h3 className="text-foreground font-bold mb-2">🔍 Browser Session Debug</h3>
      <pre className="text-xs text-muted-foreground bg-foreground/5 p-2 rounded overflow-auto max-h-64">
        {JSON.stringify(sessionInfo, null, 2)}
      </pre>
    </div>
  )
}
