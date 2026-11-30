"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"

export default function AdminDebug() {
  const [debugInfo, setDebugInfo] = useState<any>({})
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function debugAdminStatus() {
      try {
        const supabase = await createClient()
        // Get current user
        const { data: { user }, error: userError } = await supabase.auth.getUser()
        
        if (!user) {
          setDebugInfo({ error: 'No user found', user: null })
          setLoading(false)
          return
        }

        // Get profile
        const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('role')
          .eq('user_id', user.id)
          .single()
        
        const isAdminCheck = profile?.role === 'admin' || profile?.role === 'super_admin'
        
        setDebugInfo({
          user: {
            id: user.id,
          },
          profile: profile ? { role: profile.role } : null,
          profileError,
          isAdmin: isAdminCheck,
          timestamp: new Date().toISOString()
        })
      } catch (error) {
        console.error('Admin debug failed')
        setDebugInfo({ error: error.message })
      } finally {
        setLoading(false)
      }
    }

    debugAdminStatus()
  }, [])

  if (loading) {
    return (
      <div className="admin-card p-4 mb-4">
        <h3 className="text-foreground font-bold mb-2">🔍 Admin Debug (Loading...)</h3>
      </div>
    )
  }

  return (
    <div className="admin-card p-4 mb-4">
      <h3 className="text-foreground font-bold mb-2">🔍 Admin Debug Info</h3>
      <pre className="text-xs text-muted-foreground bg-foreground/5 p-2 rounded overflow-auto max-h-64">
        {JSON.stringify(debugInfo, null, 2)}
      </pre>
    </div>
  )
}
