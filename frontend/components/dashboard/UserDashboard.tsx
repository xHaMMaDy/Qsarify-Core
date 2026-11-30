"use client"

import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { 
  Activity, 
  Database, 
  User, 
  BarChart3, 
  Settings, 
  Shield,
  AlertCircle,
  RefreshCw,
  TrendingUp,
  Zap,
  Target
} from "lucide-react"
import DashboardSidebar from "./DashboardSidebar"
import PredictionHistory from "./PredictionHistory"
import SavedModels from "./SavedModels"
import UsageStatistics from "./UsageStatistics"
import ProfileManagement from "./ProfileManagement"
import AdminDashboardView from "./AdminDashboardView"
import { useAdmin } from "../../lib/hooks/use-admin"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

type DashboardView = "overview" | "predictions" | "models" | "statistics" | "profile" | "admin"

export default function UserDashboard() {
  const { isAdmin, loading: adminLoading } = useAdmin()
  const [activeView, setActiveView] = useState<DashboardView>("overview")
  const [userStats, setUserStats] = useState({
    totalPredictions: 0,
    savedModels: 0,
    successRate: 0,
    lastActivity: null as string | null,
  })

  useEffect(() => {
    fetchUserStats()
  }, [])

  const fetchUserStats = async () => {
    try {
      const response = await fetch("/api/dashboard/stats")
      if (response.ok) {
        const data = await response.json()
        setUserStats(data)
      }
    } catch (error) {
      console.error("Error fetching user stats:", error)
    }
  }

  const allSidebarItems = [
    { id: "admin", label: "Admin Dashboard", subtext: "System management", icon: Settings },
    { id: "overview", label: "Overview", subtext: "Metrics & activity", icon: BarChart3 },
    { id: "predictions", label: "Predictions", subtext: "History & analysis", icon: Activity },
    { id: "models", label: "Models", subtext: "Saved ML models", icon: Database },
    { id: "statistics", label: "Statistics", subtext: "Usage trends", icon: BarChart3 },
    { id: "profile", label: "Profile", subtext: "Account settings", icon: User },
  ]

  const sidebarItems = allSidebarItems.filter(item => {
    if (item.id === "admin") {
      return isAdmin && !adminLoading
    }
    return true
  })

  const renderContent = () => {
    switch (activeView) {
      case "overview":
        return <DashboardOverview stats={userStats} />
      case "predictions":
        return <PredictionHistory />
      case "models":
        return <SavedModels />
      case "statistics":
        return <UsageStatistics />
      case "profile":
        return <ProfileManagement />
      case "admin":
        return <AdminDashboardView />
      default:
        return <DashboardOverview stats={userStats} />
    }
  }

  return (
    <div className="min-h-screen flex bg-stone-950">
      <DashboardSidebar
        items={sidebarItems}
        activeView={activeView}
        onViewChange={(view) => setActiveView(view as DashboardView)}
      />

      <main className="flex-1 overflow-auto">
        <div className="p-6 lg:p-8 max-w-[1400px]">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeView}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.25, ease: EASE_OUT_QUART }}
            >
              {renderContent()}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  )
}

// MetricCard component
function MetricCard({
  title,
  value,
  icon: Icon,
  trend,
  detail,
}: {
  title: string
  value: number
  icon: React.ComponentType<any>
  trend: "up" | "down" | "stable"
  detail: string
}) {
  const getTrendIcon = () => {
    switch (trend) {
      case "up":
        return <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
      case "down":
        return <TrendingUp className="h-3.5 w-3.5 rotate-180 text-rose-400" />
      case "stable":
        return <Activity className="h-3.5 w-3.5 text-stone-400" />
      default:
        return null
    }
  }

  return (
    <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5 hover:border-stone-700/60 transition-colors">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-medium text-stone-400 uppercase tracking-wider">{title}</span>
        <div className="p-2 rounded-xl bg-rose-500/10">
          <Icon className="h-4 w-4 text-rose-400" />
        </div>
      </div>
      <div className="text-3xl font-bold text-stone-100 mb-1 tabular-nums">
        {typeof value === 'number' && title === 'Success Rate' ? `${value}%` : value}
      </div>
      <div className="flex items-center gap-1.5 mt-2">
        {getTrendIcon()}
        <span className="text-xs text-stone-500">{detail}</span>
      </div>
    </div>
  )
}

// ActionButton component
function ActionButton({ icon: Icon, label }: { icon: React.ComponentType<any>; label: string }) {
  return (
    <button className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl bg-stone-900/40 border border-stone-800/40 hover:border-rose-500/30 hover:bg-stone-900/60 transition-all group">
      <div className="p-2 rounded-lg bg-rose-500/10 group-hover:bg-rose-500/20 transition-colors">
        <Icon className="h-4 w-4 text-rose-400" />
      </div>
      <span className="text-xs font-medium text-stone-400 group-hover:text-stone-200 transition-colors">{label}</span>
    </button>
  )
}

interface DashboardOverviewProps {
  stats: {
    totalPredictions: number
    savedModels: number
    successRate: number
    lastActivity: string | null
  }
}

function DashboardOverview({ stats }: DashboardOverviewProps) {
  const metrics: Array<{
    title: string
    value: number
    icon: React.ComponentType<any>
    trend: "up" | "down" | "stable"
    detail: string
  }> = [
    {
      title: "Total Predictions",
      value: stats.totalPredictions,
      icon: Target,
      trend: "up",
      detail: "Molecular predictions",
    },
    {
      title: "Saved Models",
      value: stats.savedModels,
      icon: Database,
      trend: "stable",
      detail: "ML models stored",
    },
    {
      title: "Success Rate",
      value: stats.successRate,
      icon: TrendingUp,
      trend: "up",
      detail: "Recorded completion rate",
    },
  ]

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Dashboard</h1>
        <p className="text-sm text-stone-500 mt-1">Overview of your research activity</p>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {metrics.map((metric, index) => (
          <MetricCard key={index} {...metric} />
        ))}
      </div>

      {/* Activity + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center gap-2 mb-4">
            <Activity className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-stone-200">Recent Activity</h2>
          </div>
          <div className="space-y-2">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-stone-900/40 border border-stone-800/40">
              <AlertCircle className="h-4 w-4 mt-0.5 text-stone-500 shrink-0" />
              <div>
                <p className="text-sm font-medium text-stone-300">No recent activity recorded</p>
                <p className="text-xs text-stone-500 mt-1">
                  Completed predictions and saved models will appear here when they are recorded for this account.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center gap-2 mb-4">
            <Zap className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-stone-200">Quick Actions</h2>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <ActionButton icon={Target} label="New Prediction" />
            <ActionButton icon={Database} label="Upload Model" />
            <ActionButton icon={BarChart3} label="Analytics" />
            <ActionButton icon={User} label="Profile" />
          </div>
        </div>
      </div>
    </div>
  )
}
