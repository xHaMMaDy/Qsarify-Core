"use client"

import * as React from 'react'
import { createContext, useContext, useEffect, useState } from 'react'
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client'

interface AuthContextType {
  user: User | null
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signOut: async () => {}
})

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false

    const fetchServerSessionFallback = async () => {
      try {
        const res = await fetch('/api/auth/session', { credentials: 'include', cache: 'no-store' })
        if (!res.ok) return null
        const json = await res.json()
        return json.user as User | null
      } catch (e) {
        return null
      }
    }

    const initAuth = async () => {
      const supabase = await getSupabase()
      
      try {
        if (!isSupabaseConfigured || !supabase) {
          setUser(null)
          setLoading(false)
          return
        }
        const { data: { user }, error } = await supabase.auth.getUser()
        
        if (error) {
          console.log('[AuthContext] getUser error:', error.message)
          setUser(null)
        } else if (!user) {
          console.log('[AuthContext] No user found; trying server fallback')
          const serverUser = await fetchServerSessionFallback()
          if (!cancelled) setUser(serverUser)
        } else {
          console.log('[AuthContext] User found')
          setUser(user)
        }
      } catch (error) {
        console.error('[AuthContext] Error getting initial user:', error)
        setUser(null)
      } finally {
        if (!cancelled) setLoading(false)
      }

      if (supabase) {
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
          async (event: AuthChangeEvent, session: Session | null) => {
            console.log('[AuthContext] Auth state change:', event)
            
            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
              try {
                const currentSupabase = await getSupabase()
                if (currentSupabase) {
                  const { data: { user }, error } = await currentSupabase.auth.getUser()
                  if (error) {
                    console.error('[AuthContext] Error refreshing user:', error)
                    setUser(null)
                  } else {
                    setUser(user)
                  }
                }
              } catch (error) {
                console.error('[AuthContext] Exception refreshing user:', error)
                setUser(null)
              }
            } else if (event === 'SIGNED_OUT') {
              setUser(null)
            } else {
              setUser(session?.user ?? null)
            }
            
            setLoading(false)
          }
        )

        return () => {
          subscription.unsubscribe()
          cancelled = true
        }
      }
    }

    initAuth()

    return () => { cancelled = true }
  }, [])

  const signOut = async () => {
    try {
      const supabase = await getSupabase()
      if (supabase) {
        const { error } = await supabase.auth.signOut()
        if (error) {
          console.error('[AuthContext] Sign out error:', error)
        }
      }
    } catch (error) {
      console.error('[AuthContext] Sign out exception:', error)
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}
