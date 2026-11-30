"use client"

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from "react"

export interface SiteStatus {
  maintenance: {
    enabled: boolean
    message: string
  }
  modules: {
    data_collection: boolean
    model_bench: boolean
    model_playground: boolean
    ad_predict: boolean
  }
  announcements: {
    enabled: boolean
    message: string
    type: "info" | "warning" | "error"
    dismissible: boolean
  }
}

interface SiteStatusContextValue {
  status: SiteStatus
  loading: boolean
  refresh: () => Promise<void>
}

const DEFAULT_STATUS: SiteStatus = {
  maintenance: { enabled: false, message: "" },
  modules: { data_collection: true, model_bench: true, model_playground: true, ad_predict: true },
  announcements: { enabled: false, message: "", type: "info", dismissible: true },
}

const SiteStatusContext = createContext<SiteStatusContextValue>({
  status: DEFAULT_STATUS,
  loading: true,
  refresh: async () => {},
})

export function SiteStatusProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SiteStatus>(DEFAULT_STATUS)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/site-status", { cache: "no-store" })
      if (res.ok) {
        const data = await res.json()
        setStatus({
          maintenance: data.maintenance || DEFAULT_STATUS.maintenance,
          modules: data.modules || DEFAULT_STATUS.modules,
          announcements: data.announcements || DEFAULT_STATUS.announcements,
        })
      }
    } catch {
      // On error, keep defaults (site stays accessible)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    // Refresh every 60 seconds
    const interval = setInterval(refresh, 60_000)
    return () => clearInterval(interval)
  }, [refresh])

  return (
    <SiteStatusContext.Provider value={{ status, loading, refresh }}>
      {children}
    </SiteStatusContext.Provider>
  )
}

export function useSiteStatus() {
  return useContext(SiteStatusContext)
}
