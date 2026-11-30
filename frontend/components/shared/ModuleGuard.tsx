"use client"

import { motion } from "framer-motion"
import { ShieldAlert, ArrowLeft } from "lucide-react"
import Link from "next/link"
import { useSiteStatus } from "@/lib/contexts/SiteStatusContext"
import { useAdmin } from "@/lib/hooks/use-admin"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

interface ModuleGuardProps {
  moduleKey: "data_collection" | "model_bench" | "model_playground" | "ad_predict"
  moduleName: string
  children: React.ReactNode
}

export default function ModuleGuard({ moduleKey, moduleName, children }: ModuleGuardProps) {
  const { status, loading } = useSiteStatus()
  const { isAdmin } = useAdmin()

  if (loading) return <>{children}</>

  const isEnabled = status.modules[moduleKey]

  // Admins can always access
  if (isEnabled || isAdmin) return <>{children}</>

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: EASE_OUT_QUART }}
        className="max-w-md w-full text-center"
      >
        <div className="mx-auto w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center mb-6">
          <ShieldAlert className="h-8 w-8 text-rose-400" />
        </div>

        <h1 className="text-2xl font-bold text-stone-100 mb-2">Module Temporarily Unavailable</h1>
        <p className="text-stone-400 text-sm mb-6">
          <span className="text-stone-200 font-medium">{moduleName}</span> is currently disabled for maintenance.
          Please check back later.
        </p>

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-stone-800/60 border border-stone-700/60 text-stone-200 text-sm font-medium hover:bg-stone-800 transition-colors"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Dashboard
        </Link>
      </motion.div>
    </div>
  )
}
