"use client"

import { useState, useEffect } from "react"
import { createClient } from "@/lib/supabase/client"

export function useAdmin() {
  const [isAdmin, setIsAdmin] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    // As a final safety net, ensure we never stay in loading state forever
    const safetyTimeout = setTimeout(() => {
      if (!cancelled) setLoading(false)
    }, 5000)

    async function checkAdminStatus() {
      try {
        const supabase = await createClient()
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          if (!cancelled) {
            setIsAdmin(false)
            setLoading(false)
          }
          return
        }

        const { data: profile, error } = await supabase
          .from("profiles")
          .select("role")
          .eq("user_id", user.id)
          .single()

        if (error) {
          // If schema cache mismatch or column not found, treat as non-admin and continue
          console.error("[useAdmin] Error loading profile role:", error)
          if (!cancelled) setIsAdmin(false)
        } else {
          if (!cancelled) setIsAdmin(profile?.role === "admin" || profile?.role === "super_admin")
        }
      } catch (error) {
        console.error("Error checking admin status:", error)
        if (!cancelled) setIsAdmin(false)
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    checkAdminStatus()

    return () => {
      cancelled = true
      clearTimeout(safetyTimeout)
    }
  }, [])

  return { isAdmin, loading }
}
