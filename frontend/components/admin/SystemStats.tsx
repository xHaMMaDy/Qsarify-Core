"use client"

import { Users, Database, Activity, Shield, RefreshCw, Download } from "lucide-react"
import { useEffect, useState } from "react"

interface SystemStatsProps {
  stats: {
    totalUsers: number
    totalPredictions: number
    totalModels: number
    activeUsers: number
  }
}

export default function SystemStats({ stats }: SystemStatsProps) {
  const metrics = [
    {
      title: "Total Users",
      value: stats.totalUsers,
      icon: Users,
      color: "text-primary",
      bgColor: "bg-primary/20",
    },
    {
      title: "Active Users",
      value: stats.activeUsers,
      icon: Activity,
      color: "text-emerald-500",
      bgColor: "bg-emerald-500/20",
    },
    {
      title: "Total Predictions",
      value: stats.totalPredictions,
      icon: Database,
      color: "text-chart-4",
      bgColor: "bg-chart-4/20",
    },
    {
      title: "Saved Models",
      value: stats.totalModels,
      icon: Shield,
      color: "text-amber-500",
      bgColor: "bg-amber-500/20",
    },
  ]

  // Activity feed state and logic
  const [activity, setActivity] = useState<Array<{ timestamp: string; level: string; category: string; message: string }>>([])
  const [activityLoading, setActivityLoading] = useState(false)
  const [activityError, setActivityError] = useState<string | null>(null)
  const [category, setCategory] = useState<string>("frontend")
  const [level, setLevel] = useState<string>("info")
  const [date, setDate] = useState<string>(() => new Date().toISOString().split("T")[0])

  function parseLogContent(content: string) {
    const chunks = content
      .split(/\n=+\n\n/)
      .map((c) => c.trim())
      .filter(Boolean)
    const parsed: Array<{ timestamp: string; level: string; category: string; message: string }> = []
    for (const chunk of chunks) {
      const firstLine = chunk.split("\n")[0] || ""
      const match = firstLine.match(/^\[(.*?)\]\s+\[(.*?)\]\s+\[(.*?)\]\s+(.*)$/)
      if (match) {
        const [, timestamp, level, category, message] = match
        parsed.push({ timestamp, level: (level || "").toLowerCase(), category, message })
      }
    }
    return parsed
  }

  function levelColor(level: string) {
    switch (level) {
      case "error":
        return "bg-destructive"
      case "warn":
        return "bg-amber-400"
      case "info":
        return "bg-primary"
      case "debug":
        return "bg-chart-4"
      default:
        return "bg-muted-foreground"
    }
  }

  function timeAgo(iso: string) {
    const d = new Date(iso)
    const diff = Math.floor((Date.now() - d.getTime()) / 1000)
    if (!isFinite(diff) || diff < 0) return ""
    if (diff < 60) return `${diff}s ago`
    const m = Math.floor(diff / 60)
    if (m < 60) return `${m}m ago`
    const h = Math.floor(m / 60)
    if (h < 24) return `${h}h ago`
    const days = Math.floor(h / 24)
    return `${days}d ago`
  }

  const fetchActivity = async () => {
    try {
      setActivityLoading(true)
      setActivityError(null)
      const params = new URLSearchParams({ category, level, date })
      const res = await fetch(`/api/logs/client?${params.toString()}`)
      if (!res.ok) {
        setActivity([])
        return
      }
      const data = await res.json()
      const content: string = data?.content || ""
      const entries = parseLogContent(content)
      // keep last 8 entries, most recent last in file, so slice from end
      const last = entries.slice(-8)
      setActivity(last)
    } catch (e) {
      console.error("Failed to load activity:", e)
      setActivityError("Failed to load activity")
    } finally {
      setActivityLoading(false)
    }
  }

  const downloadActivity = async () => {
    try {
      const params = new URLSearchParams({ category, level, date })
      const res = await fetch(`/api/logs/client?${params.toString()}`)
      if (!res.ok) return
      const data = await res.json()
      const content: string = data?.content || ""
      const blob = new Blob([content], { type: "text/plain;charset=utf-8" })
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${category}-${level}-${date}.log`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (e) {
      console.error("Failed to download activity:", e)
    }
  }

  useEffect(() => {
    fetchActivity()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {metrics.map((metric, index) => {
          const Icon = metric.icon
          return (
            <div key={index} className="admin-metric-card">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-muted-foreground text-sm font-medium">{metric.title}</p>
                  <p className="text-2xl font-bold text-foreground mt-1">{metric.value.toLocaleString()}</p>
                </div>
                <div className={`p-3 rounded-lg ${metric.bgColor}`}>
                  <Icon className={`w-6 h-6 ${metric.color}`} />
                </div>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="admin-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-foreground">Recent Activity</h3>
            <div className="flex items-center gap-2">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="bg-white/5 border border-white/10 text-foreground text-xs rounded-md px-2 py-1"
                aria-label="Category"
              >
                <option value="frontend">frontend</option>
                <option value="api">api</option>
                <option value="tuning">tuning</option>
                <option value="training">training</option>
                <option value="ui">ui</option>
              </select>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="bg-white/5 border border-white/10 text-foreground text-xs rounded-md px-2 py-1"
                aria-label="Level"
              >
                <option value="log">log</option>
                <option value="info">info</option>
                <option value="warn">warn</option>
                <option value="error">error</option>
                <option value="debug">debug</option>
              </select>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-white/5 border border-white/10 text-foreground text-xs rounded-md px-2 py-1"
                aria-label="Date"
                max={new Date().toISOString().split("T")[0]}
              />
              <button
                onClick={fetchActivity}
                disabled={activityLoading}
                className="inline-flex items-center gap-2 px-2 py-1 text-xs rounded-md border border-white/10 hover:bg-white/5 text-muted-foreground disabled:opacity-60"
                aria-label="Refresh activity"
              >
                <RefreshCw className={`w-4 h-4 ${activityLoading ? "animate-spin" : ""}`} />
                Refresh
              </button>
              <button
                onClick={downloadActivity}
                className="inline-flex items-center gap-2 px-2 py-1 text-xs rounded-md border border-white/10 hover:bg-white/5 text-muted-foreground"
                aria-label="Download activity log"
              >
                <Download className="w-4 h-4" />
                Download
              </button>
            </div>
          </div>
          {activityError && <div className="text-sm text-destructive mb-2">{activityError}</div>}
          <div className="space-y-3">
            {activityLoading && <div className="text-sm text-muted-foreground">Loading...</div>}
            {!activityLoading && activity.length === 0 && (
              <div className="text-sm text-muted-foreground">No activity yet.</div>
            )}
            {activity
              .slice()
              .reverse()
              .map((item, idx) => (
                <div key={idx} className="flex items-center gap-3 p-3 bg-white/5 rounded-lg">
                  <div className={`w-2 h-2 rounded-full ${levelColor(item.level)}`}></div>
                  <span className="text-muted-foreground text-sm truncate">{item.message}</span>
                  <span className="text-muted-foreground/70 text-xs ml-auto">{timeAgo(item.timestamp)}</span>
                </div>
              ))}
          </div>
        </div>

        <div className="admin-card p-6">
          <h3 className="text-lg font-semibold text-foreground mb-4">System Health</h3>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Database</span>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                <span className="text-emerald-500 text-sm">Healthy</span>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">API Services</span>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-emerald-500 rounded-full"></div>
                <span className="text-emerald-500 text-sm">Operational</span>
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Background Jobs</span>
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 bg-amber-500 rounded-full"></div>
                <span className="text-amber-500 text-sm">Processing</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
