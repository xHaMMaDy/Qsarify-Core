"use client"

import { useState, useEffect, useCallback } from "react"
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts"
import { TrendingUp, Clock, Target, Zap, Activity, BarChart3 } from "lucide-react"

interface UsageStats {
  dailyPredictions: { date: string; count: number }[]
  modelUsage: { model: string; count: number }[]
  successRate: number
  totalTime: number
}

export default function UsageStatistics() {
  const [stats, setStats] = useState<UsageStats | null>(null)
  const [loading, setLoading] = useState(true)
  const [timeRange, setTimeRange] = useState("7d")

  const fetchStats = useCallback(async () => {
    try {
      const response = await fetch(`/api/dashboard/usage-stats?range=${timeRange}`)
      if (response.ok) {
        const data = await response.json()
        setStats(data)
      }
    } catch (error) {
      console.error("Error fetching usage stats:", error)
    } finally {
      setLoading(false)
    }
  }, [timeRange])

  useEffect(() => {
    void fetchStats()
  }, [fetchStats])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" aria-live="polite" aria-busy={true}>
        <div className="text-stone-400" role="status">Loading statistics...</div>
      </div>
    )
  }

  if (!stats) {
    return (
      <div className="text-center py-16">
        <BarChart3 className="w-10 h-10 text-stone-700 mx-auto mb-3" />
        <p className="text-stone-500">Start using QSARify to see your usage statistics here.</p>
      </div>
    )
  }

  const COLORS = ['#f43f5e', '#a855f7', '#f59e0b', '#ef4444', '#10b981']
  
  const dailyData = stats.dailyPredictions.map(day => ({
    date: new Date(day.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    predictions: day.count
  }))
  
  const modelUsageData = stats.modelUsage.map(model => ({
    name: model.model,
    value: model.count
  }))

  return (
    <div className="space-y-6" aria-live="polite" aria-busy={loading}>
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Usage Statistics</h1>
        <p className="text-stone-500 text-sm mt-1">Track your prediction activity and model performance</p>
      </div>

      {/* Time range filter */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-stone-200">Performance Overview</h3>
        <select
          value={timeRange}
          onChange={(e) => setTimeRange(e.target.value)}
          className="px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 focus:outline-none focus:ring-2 focus:ring-rose-500/40 transition-colors"
        >
          <option value="7d">Last 7 days</option>
          <option value="30d">Last 30 days</option>
          <option value="90d">Last 90 days</option>
          <option value="1y">Last year</option>
        </select>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2.5 bg-rose-500/10 rounded-xl">
              <Target className="w-5 h-5 text-rose-400" />
            </div>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-bold text-stone-100 tabular-nums">{stats.successRate}%</p>
          <p className="text-stone-500 text-sm mt-1">Success Rate</p>
        </div>

        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2.5 bg-rose-500/10 rounded-xl">
              <Zap className="w-5 h-5 text-rose-400" />
            </div>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-bold text-stone-100 tabular-nums">
            {stats.dailyPredictions.reduce((sum, day) => sum + day.count, 0)}
          </p>
          <p className="text-stone-500 text-sm mt-1">Total Predictions</p>
        </div>

        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2.5 bg-purple-500/10 rounded-xl">
              <TrendingUp className="w-5 h-5 text-purple-400" />
            </div>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-bold text-stone-100 tabular-nums">
            {Math.round(
              stats.dailyPredictions.reduce((sum, day) => sum + day.count, 0) / stats.dailyPredictions.length,
            )}
          </p>
          <p className="text-stone-500 text-sm mt-1">Avg Daily Predictions</p>
        </div>

        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="p-2.5 bg-amber-500/10 rounded-xl">
              <Clock className="w-5 h-5 text-amber-400" />
            </div>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-bold text-stone-100 tabular-nums">{Math.round(stats.totalTime / 60)}h</p>
          <p className="text-stone-500 text-sm mt-1">Total Processing Time</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <h3 className="text-lg font-semibold text-stone-200 mb-4">Daily Predictions</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#292524" />
                <XAxis dataKey="date" stroke="#78716c" fontSize={12} />
                <YAxis stroke="#78716c" fontSize={12} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1c1917",
                    border: "1px solid #44403c",
                    borderRadius: "12px",
                    color: "#e7e5e4"
                  }}
                />
                <Bar dataKey="predictions" fill="#f43f5e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
          <h3 className="text-lg font-semibold text-stone-200 mb-4">Model Usage Distribution</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={modelUsageData}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#f43f5e"
                  dataKey="value"
                >
                  {modelUsageData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1c1917",
                    border: "1px solid #44403c",
                    borderRadius: "12px",
                    color: "#e7e5e4"
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
