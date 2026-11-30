"use client"

import { useState, useEffect } from "react"
import { usePathname } from "next/navigation"
import { motion, AnimatePresence } from "framer-motion"
import { AlertTriangle, Info, AlertCircle, X, Shield } from "lucide-react"
import { useSiteStatus } from "@/lib/contexts/SiteStatusContext"
import { useAdmin } from "@/lib/hooks/use-admin"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

const ANNOUNCEMENT_STORAGE_KEY = "qsarify_dismissed_announcement"

export default function MaintenanceBanner() {
  const { status, loading } = useSiteStatus()
  const { isAdmin } = useAdmin()
  const [dismissed, setDismissed] = useState(false)
  const pathname = usePathname()
  const isDashboard = pathname === '/dashboard' || pathname?.startsWith('/dashboard/')

  useEffect(() => {
    const stored = localStorage.getItem(ANNOUNCEMENT_STORAGE_KEY)
    if (stored) {
      try {
        const { message, dismissedAt } = JSON.parse(stored)
        const stale = Date.now() - dismissedAt > 24 * 60 * 60 * 1000
        if (message !== status.announcements.message || stale) {
          localStorage.removeItem(ANNOUNCEMENT_STORAGE_KEY)
          setDismissed(false)
        } else {
          setDismissed(true)
        }
      } catch {
        localStorage.removeItem(ANNOUNCEMENT_STORAGE_KEY)
      }
    }
  }, [status.announcements.message])

  if (loading) return null

  const showMaintenance = status.maintenance.enabled
  const showAnnouncement = status.announcements.enabled && status.announcements.message && !dismissed

  if (!showMaintenance && !showAnnouncement) return null

  const handleDismiss = () => {
    if (status.announcements.dismissible) {
      setDismissed(true)
      localStorage.setItem(
        ANNOUNCEMENT_STORAGE_KEY,
        JSON.stringify({ message: status.announcements.message, dismissedAt: Date.now() })
      )
    }
  }

  // Type-specific accent colors
  const typeConfig = {
    info: {
      accent: "bg-blue-500",
      text: "text-blue-300",
      dimText: "text-blue-400/70",
      icon: Info,
      badgeBg: "bg-blue-500/15",
      badgeText: "text-blue-300",
      dismissHover: "hover:bg-blue-500/20",
      fullBg: "bg-gradient-to-r from-blue-600 via-blue-500 to-sky-500",
      fullText: "text-white",
      fullDimText: "text-blue-100",
      fullBadgeBg: "bg-white/20",
      fullDismissBg: "bg-white/15 hover:bg-white/25",
      glowShadows: [
        "0 4px 20px rgba(59,130,246,0.4), 0 8px 35px rgba(59,130,246,0.2)",
        "0 4px 30px rgba(59,130,246,0.65), 0 8px 50px rgba(59,130,246,0.35)",
        "0 4px 20px rgba(59,130,246,0.4), 0 8px 35px rgba(59,130,246,0.2)",
      ],
    },
    warning: {
      accent: "bg-amber-500",
      text: "text-amber-300",
      dimText: "text-amber-400/70",
      icon: AlertTriangle,
      badgeBg: "bg-amber-500/15",
      badgeText: "text-amber-300",
      dismissHover: "hover:bg-amber-500/20",
      fullBg: "bg-gradient-to-r from-amber-600 via-amber-500 to-orange-500",
      fullText: "text-white",
      fullDimText: "text-amber-100",
      fullBadgeBg: "bg-white/20",
      fullDismissBg: "bg-white/15 hover:bg-white/25",
      glowShadows: [
        "0 4px 20px rgba(245,158,11,0.4), 0 8px 35px rgba(245,158,11,0.2)",
        "0 4px 30px rgba(245,158,11,0.65), 0 8px 50px rgba(245,158,11,0.35)",
        "0 4px 20px rgba(245,158,11,0.4), 0 8px 35px rgba(245,158,11,0.2)",
      ],
    },
    error: {
      accent: "bg-rose-500",
      text: "text-rose-300",
      dimText: "text-rose-400/70",
      icon: AlertCircle,
      badgeBg: "bg-rose-500/15",
      badgeText: "text-rose-300",
      dismissHover: "hover:bg-rose-500/20",
      fullBg: "bg-gradient-to-r from-rose-600 via-red-500 to-rose-500",
      fullText: "text-white",
      fullDimText: "text-rose-100",
      fullBadgeBg: "bg-white/20",
      fullDismissBg: "bg-white/15 hover:bg-white/25",
      glowShadows: [
        "0 4px 20px rgba(244,63,94,0.4), 0 8px 35px rgba(244,63,94,0.2)",
        "0 4px 30px rgba(244,63,94,0.65), 0 8px 50px rgba(244,63,94,0.35)",
        "0 4px 20px rgba(244,63,94,0.4), 0 8px 35px rgba(244,63,94,0.2)",
      ],
    },
  }

  // Maintenance uses warning style
  const activeType = showMaintenance ? "warning" : (status.announcements.type || "info")
  const config = typeConfig[activeType as keyof typeof typeConfig] || typeConfig.info
  const Icon = config.icon
  const message = showMaintenance
    ? (status.maintenance.message || "QSARify is undergoing scheduled maintenance. We'll be back shortly.")
    : status.announcements.message

  // Dashboard: full-width bar stuck to the header
  // Other pages: compact pill attached below the floating header
  if (isDashboard) {
    return (
      <AnimatePresence>
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.25, ease: EASE_OUT_QUART }}
          className="fixed top-14 left-0 right-0 z-40"
        >
          {/* Thin accent line at top — colored to match type */}
          <div className={`h-[2px] ${config.accent} opacity-60`} />
          <div className="bg-stone-950/90 backdrop-blur-xl border-b border-stone-800/30 px-6 py-2">
            <div className="max-w-[1800px] mx-auto flex items-center justify-center gap-2.5">
              <Icon className={`h-3.5 w-3.5 ${config.text} shrink-0`} />
              <p className={`text-[13px] font-medium ${config.text}`}>
                {message}
              </p>
              {isAdmin && showMaintenance && (
                <span className={`inline-flex items-center gap-1 ml-2 px-1.5 py-0.5 rounded-full ${config.badgeBg} ${config.badgeText} text-[10px] font-semibold shrink-0`}>
                  <Shield className="h-2.5 w-2.5" />
                  Admin
                </span>
              )}
              {!showMaintenance && status.announcements.dismissible && (
                <button
                  onClick={handleDismiss}
                  className={`ml-1 p-0.5 rounded-full ${config.badgeBg} ${config.text} ${config.dismissHover} transition-all shrink-0`}
                  aria-label="Dismiss announcement"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
    )
  }

  // Non-dashboard: full-color banner attached below the floating header pill
  // Header: fixed top-4, h-14 (56px), rounded-full → bottom edge ≈ 72px
  // Use left:0 right:0 margin:auto for centering (NOT translateX — framer-motion overwrites transform)
  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: 0.4, ease: EASE_OUT_QUART }}
        className="fixed top-[72px] left-0 right-0 z-40 mx-auto"
        style={{ width: 'calc(100% - 5rem)', maxWidth: 1140 }}
      >
        <motion.div
          animate={{ boxShadow: config.glowShadows }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
          className={`w-full ${config.fullBg} rounded-b-2xl border border-t-0 border-stone-800/60 px-5 py-2 flex items-center justify-center gap-2.5`}
        >
          <Icon className={`h-3.5 w-3.5 ${config.fullDimText} shrink-0`} />
          <p className={`text-[13px] font-semibold ${config.fullText} tracking-wide`}>
            {message}
          </p>
          {isAdmin && showMaintenance && (
            <span className={`inline-flex items-center gap-1 ml-1 px-2 py-0.5 rounded-full ${config.fullBadgeBg} ${config.fullText} text-[10px] font-bold shrink-0`}>
              <Shield className="h-2.5 w-2.5" />
              Admin
            </span>
          )}
          {!showMaintenance && status.announcements.dismissible && (
            <button
              onClick={handleDismiss}
              className={`ml-1 p-1 rounded-full ${config.fullDismissBg} ${config.fullText} transition-all shrink-0`}
              aria-label="Dismiss announcement"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  )
}
