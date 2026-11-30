"use client"

import { useState, useEffect } from "react"
import { Search, Calendar, TrendingUp, TrendingDown, Clock, Download, Activity, Target } from "lucide-react"

interface Prediction {
  id: string
  model_type: string
  input_data: any
  results: any
  status: string
  created_at: string
  completed_at?: string
}

export default function PredictionHistory() {
  const [predictions, setPredictions] = useState<Prediction[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [statusFilter, setStatusFilter] = useState("all")

  useEffect(() => {
    fetchPredictions()
  }, [])

  const fetchPredictions = async () => {
    try {
      const response = await fetch("/api/dashboard/predictions")
      if (response.ok) {
        const data = await response.json()
        setPredictions(data.predictions)
      }
    } catch (error) {
      console.error("Error fetching predictions:", error)
    } finally {
      setLoading(false)
    }
  }

  const filteredPredictions = predictions.filter((prediction) => {
    const matchesSearch = prediction.model_type.toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === "all" || prediction.status === statusFilter
    return matchesSearch && matchesStatus
  })

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <TrendingUp className="w-4 h-4 text-emerald-400" />
      case "failed":
        return <TrendingDown className="w-4 h-4 text-rose-400" />
      case "processing":
        return <Clock className="w-4 h-4 text-amber-400" />
      default:
        return <Clock className="w-4 h-4 text-stone-500" />
    }
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-emerald-500/15 text-emerald-400 border-emerald-500/20"
      case "failed":
        return "bg-rose-500/15 text-rose-400 border-rose-500/20"
      case "processing":
        return "bg-amber-500/15 text-amber-400 border-amber-500/20"
      default:
        return "bg-stone-500/15 text-stone-400 border-stone-500/20"
    }
  }

  const handleExport = async (format: "csv" | "json" | "pdf") => {
    try {
      const response = await fetch(`/api/dashboard/export/predictions?format=${format}`)
      if (response.ok) {
        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `predictions_${new Date().toISOString().split("T")[0]}.${format}`
        a.style.display = "none"
        document.body.appendChild(a)
        a.click()
        setTimeout(() => {
          window.URL.revokeObjectURL(url)
          document.body.removeChild(a)
        }, 1000)
      }
    } catch (error) {
      console.error("Error exporting predictions:", error)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64" aria-live="polite" aria-busy={true}>
        <div className="text-stone-400" role="status">Loading predictions...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6" aria-live="polite" aria-busy={loading}>
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Prediction History</h1>
        <p className="text-sm text-stone-500 mt-1">Past model predictions and analysis</p>
      </div>

      {/* Filters */}
      <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-stone-500 w-4 h-4" />
            <input
              type="text"
              placeholder="Search predictions..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-500 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-colors"
            />
          </div>

          <div className="flex items-center gap-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 focus:outline-none focus:ring-2 focus:ring-rose-500/40 transition-colors"
            >
              <option value="all">All Status</option>
              <option value="completed">Completed</option>
              <option value="processing">Processing</option>
              <option value="failed">Failed</option>
              <option value="pending">Pending</option>
            </select>

            <div className="relative group">
              <button className="flex items-center gap-2 px-4 py-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-colors text-sm font-medium">
                <Download className="w-4 h-4" />
                Export
              </button>
              <div className="absolute right-0 top-full mt-1 bg-stone-900 border border-stone-800 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10 overflow-hidden min-w-[140px]">
                <button onClick={() => handleExport("csv")} className="block w-full text-left px-4 py-2.5 text-stone-300 hover:bg-stone-800 text-sm">Export as CSV</button>
                <button onClick={() => handleExport("json")} className="block w-full text-left px-4 py-2.5 text-stone-300 hover:bg-stone-800 text-sm">Export as JSON</button>
                <button onClick={() => handleExport("pdf")} className="block w-full text-left px-4 py-2.5 text-stone-300 hover:bg-stone-800 text-sm">Export as PDF</button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Prediction cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
        {filteredPredictions.map((prediction) => (
          <div key={prediction.id} className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5 hover:border-stone-700/60 transition-colors">
            <div className="flex items-start justify-between mb-3">
              <div>
                <h3 className="text-stone-100 font-semibold">{prediction.model_type}</h3>
                <p className="text-stone-500 text-xs mt-0.5">ID: {prediction.id.slice(0, 8)}...</p>
              </div>
              <div className="flex items-center gap-2">
                {getStatusIcon(prediction.status)}
                <span className={`text-xs px-2.5 py-1 rounded-lg border ${getStatusColor(prediction.status)}`}>
                  {prediction.status}
                </span>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center gap-2 text-stone-400">
                <Calendar className="w-3.5 h-3.5" />
                <span className="text-xs">{new Date(prediction.created_at).toLocaleDateString()}</span>
              </div>
              {prediction.results && (
                <div className="mt-3 p-3 rounded-xl bg-stone-950/50 border border-stone-800/30">
                  <p className="text-xs text-stone-500 mb-1">Result</p>
                  <p className="text-xs text-stone-300 font-mono truncate">
                    {typeof prediction.results === "string" ? prediction.results : JSON.stringify(prediction.results).slice(0, 80)}...
                  </p>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Empty state */}
      {filteredPredictions.length === 0 && !loading && (
        <div className="text-center py-16">
          <div className="p-4 rounded-2xl bg-stone-900/30 inline-block mb-4">
            <Target className="w-8 h-8 text-stone-600" />
          </div>
          <h3 className="text-lg font-semibold text-stone-300 mb-2">No predictions yet</h3>
          <p className="text-sm text-stone-500 max-w-md mx-auto">
            Head to the <a href="/ModelPlayground" className="text-rose-400 hover:text-rose-300">Model Playground</a> or{" "}
            <a href="/ADPredictModel" className="text-rose-400 hover:text-rose-300">AD Predict Model</a> to make your first prediction.
          </p>
        </div>
      )}
    </div>
  )
}
