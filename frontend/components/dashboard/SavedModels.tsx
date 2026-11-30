"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Search, Filter, Upload, Share, Download, Trash2, Eye, Lock, Unlock, Users, Database, Activity } from "lucide-react"
import { toast } from "sonner"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import ModelUploadModal from "./ModelUploadModal"
import ModelShareModal from "./ModelShareModal"

interface SavedModel {
  id: string
  name: string
  description?: string
  model_type: string
  performance_metrics?: any
  is_public: boolean
  is_shared: boolean
  shared_with?: string[]
  file_url?: string
  created_at: string
  updated_at: string
}

export default function SavedModels() {
  const [models, setModels] = useState<SavedModel[]>([])
  const [loading, setLoading] = useState(true)
  const [deleteTarget, setDeleteTarget] = useState<SavedModel | null>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [showUploadModal, setShowUploadModal] = useState(false)
  const [showShareModal, setShowShareModal] = useState(false)
  const [selectedModel, setSelectedModel] = useState<SavedModel | null>(null)
  const [filterType, setFilterType] = useState("all")
  const pendingDeletesRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  // Cleanup pending deletion timeouts on unmount
  useEffect(() => {
    const pending = pendingDeletesRef.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  const fetchModels = useCallback(async () => {
    try {
      const response = await fetch("/api/dashboard/models")
      if (response.ok) {
        const data = await response.json()
        setModels(data.models)
      }
    } catch (error) {
      console.error("Error fetching models:", error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchModels()
  }, [fetchModels])

  const toggleModelVisibility = async (modelId: string, isPublic: boolean) => {
    try {
      const response = await fetch(`/api/dashboard/models/${modelId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_public: !isPublic }),
      })

      if (response.ok) {
        fetchModels() // Refresh the list
      }
    } catch (error) {
      console.error("Error updating model visibility:", error)
    }
  }

  const deleteModel = useCallback(async (modelId: string) => {
    try {
      const response = await fetch(`/api/dashboard/models/${modelId}`, {
        method: "DELETE",
      })

      if (response.ok) {
        fetchModels()
      }
    } catch (error) {
      console.error("Error deleting model:", error)
    } finally {
      setDeleteTarget(null)
    }
  }, [fetchModels])

  const downloadModel = async (model: SavedModel) => {
    if (!model.file_url) {
      toast.error("No file available for download")
      return
    }

    try {
      const response = await fetch(`/api/dashboard/models/${model.id}/download`)
      if (response.ok) {
        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `${model.name}.pkl`
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
      }
    } catch (error) {
      console.error("Error downloading model:", error)
      toast.error("Error downloading model")
    }
  }

  const handleExport = async (format: "csv" | "json") => {
    try {
      const response = await fetch(`/api/dashboard/export/models?format=${format}`)
      if (response.ok) {
        const blob = await response.blob()
        const url = window.URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `models_${new Date().toISOString().split("T")[0]}.${format}`
        document.body.appendChild(a)
        a.click()
        window.URL.revokeObjectURL(url)
        document.body.removeChild(a)
      }
    } catch (error) {
      console.error("Error exporting models:", error)
    }
  }

  const handleConfirmDelete = useCallback(() => {
    if (!deleteTarget) return
    const deletedModel = deleteTarget

    // Optimistically remove from UI
    setModels((prev) => prev.filter((m) => m.id !== deletedModel.id))
    setDeleteTarget(null)

    // Schedule actual deletion after 5 seconds
    const timeoutId = setTimeout(() => {
      pendingDeletesRef.current.delete(timeoutId)
      deleteModel(deletedModel.id)
    }, 5000)
    pendingDeletesRef.current.add(timeoutId)

    toast("Model deleted", {
      description: `"${deletedModel.name}" will be permanently deleted`,
      action: {
        label: "Undo",
        onClick: () => {
          clearTimeout(timeoutId)
          pendingDeletesRef.current.delete(timeoutId)
          setModels((prev) => [...prev, deletedModel])
          toast.success("Restored", { description: `"${deletedModel.name}" has been restored` })
        },
      },
      duration: 5000,
    })
  }, [deleteTarget, deleteModel])

  const filteredModels = models.filter((model) => {
    const matchesSearch =
      model.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      model.model_type.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (model.description && model.description.toLowerCase().includes(searchTerm.toLowerCase()))

    const matchesFilter =
      filterType === "all" ||
      (filterType === "public" && model.is_public) ||
      (filterType === "private" && !model.is_public) ||
      (filterType === "shared" && model.is_shared)

    return matchesSearch && matchesFilter
  })

  const handleShareModel = (model: SavedModel) => {
    setSelectedModel(model)
    setShowShareModal(true)
  }

  const handleUploadSuccess = () => {
    setShowUploadModal(false)
    fetchModels()
  }

  const handleShareSuccess = () => {
    setShowShareModal(false)
    setSelectedModel(null)
    fetchModels()
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-stone-400" aria-live="polite">Loading models...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Saved Models</h1>
        <p className="text-stone-500 text-sm mt-1">Manage, share, and download your trained models</p>
      </div>

      {/* Filters & actions */}
      <div className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
          <div className="flex gap-3 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-stone-500 w-4 h-4" />
              <input
                type="text"
                placeholder="Search models..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500/40 transition-colors"
              />
            </div>

            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 focus:outline-none focus:ring-2 focus:ring-rose-500/40 transition-colors"
            >
              <option value="all">All Models</option>
              <option value="public">Public</option>
              <option value="private">Private</option>
              <option value="shared">Shared</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative group">
              <button className="flex items-center gap-2 px-4 py-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-colors font-medium text-sm">
                <Download className="w-4 h-4" />
                Export
              </button>
              <div className="absolute right-0 top-full mt-1 bg-stone-900 border border-stone-800/60 rounded-xl shadow-xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-10 min-w-[160px]">
                <button
                  onClick={() => handleExport("csv")}
                  className="block w-full text-left px-4 py-2.5 text-stone-300 hover:bg-stone-800/60 rounded-t-xl text-sm"
                >
                  Export as CSV
                </button>
                <button
                  onClick={() => handleExport("json")}
                  className="block w-full text-left px-4 py-2.5 text-stone-300 hover:bg-stone-800/60 rounded-b-xl text-sm"
                >
                  Export as JSON
                </button>
              </div>
            </div>

            <button
              onClick={() => setShowUploadModal(true)}
              className="px-4 py-2.5 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-200 rounded-xl flex items-center gap-2 transition-colors font-medium text-sm"
            >
              <Upload className="w-4 h-4" />
              Upload Model
            </button>
          </div>
        </div>
      </div>

      {/* Model cards grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-5">
        {filteredModels.map((model) => (
          <div key={model.id} className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5 hover:border-stone-700/60 transition-colors group">
            <div className="flex items-start justify-between mb-4">
              <div className="flex-1 min-w-0">
                <h3 className="text-stone-100 font-semibold mb-1 truncate">{model.name}</h3>
                <p className="text-stone-500 text-sm">{model.model_type}</p>
                {model.description && <p className="text-stone-400 text-sm mt-2 line-clamp-2">{model.description}</p>}
              </div>
              <div className="flex items-center gap-1.5 ml-3">
                {model.is_public ? (
                  <Unlock className="w-4 h-4 text-emerald-400" />
                ) : model.is_shared ? (
                  <Users className="w-4 h-4 text-rose-400" />
                ) : (
                  <Lock className="w-4 h-4 text-stone-500" />
                )}
                <span className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                  model.is_public
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                    : model.is_shared
                    ? "bg-rose-500/10 text-rose-400 border-rose-500/20"
                    : "bg-stone-800/50 text-stone-500 border-stone-700/50"
                }`}>
                  {model.is_public ? "public" : model.is_shared ? "shared" : "private"}
                </span>
              </div>
            </div>

            {model.performance_metrics && (
              <div className="bg-stone-950/50 rounded-xl p-3 mb-4">
                <p className="text-stone-500 text-xs mb-1.5 font-medium">Performance</p>
                <div className="text-stone-300 text-sm font-mono">
                  {typeof model.performance_metrics === "object"
                    ? Object.entries(model.performance_metrics).map(([key, value]) => (
                        <div key={key} className="flex justify-between">
                          <span className="capitalize text-stone-500">{key}:</span>
                          <span>{typeof value === "number" ? value.toFixed(3) : String(value)}</span>
                        </div>
                      ))
                    : model.performance_metrics}
                </div>
              </div>
            )}

            {model.shared_with && model.shared_with.length > 0 && (
              <div className="bg-rose-500/5 border border-rose-500/10 rounded-xl p-3 mb-4">
                <div className="flex items-center gap-2 mb-1.5">
                  <Users className="w-3.5 h-3.5 text-rose-400" />
                  <p className="text-rose-400 text-xs font-medium">Shared with {model.shared_with.length} users</p>
                </div>
                <div className="text-stone-400 text-xs">
                  {model.shared_with.slice(0, 2).join(", ")}
                  {model.shared_with.length > 2 && ` +${model.shared_with.length - 2} more`}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-stone-600 mb-4">
              <span>Created: {new Date(model.created_at).toLocaleDateString()}</span>
              <span>Updated: {new Date(model.updated_at).toLocaleDateString()}</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleModelVisibility(model.id, model.is_public)}
                className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-xl transition-colors bg-stone-800/60 hover:bg-stone-700/60 text-stone-300 text-sm"
                title={model.is_public ? "Make Private" : "Make Public"}
              >
                <Eye className="w-4 h-4" />
                View
              </button>
              <button
                onClick={() => handleShareModel(model)}
                className="flex items-center justify-center gap-2 px-3 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl transition-colors"
                title="Share Model"
                aria-label={`Share ${model.name}`}
              >
                <Share className="w-4 h-4" />
              </button>
              <button
                onClick={() => downloadModel(model)}
                className="flex items-center justify-center gap-2 px-3 py-2 bg-stone-800/60 hover:bg-stone-700/60 text-stone-300 rounded-xl transition-colors"
                title="Download Model"
                aria-label={`Download ${model.name}`}
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                onClick={() => setDeleteTarget(model)}
                className="flex items-center justify-center gap-2 px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 rounded-xl transition-colors"
                title="Delete Model"
                aria-label={`Delete ${model.name}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {filteredModels.length === 0 && (
        <div className="text-center py-16">
          <Database className="w-10 h-10 text-stone-700 mx-auto mb-3" />
          <p className="text-stone-500">{searchTerm || filterType !== "all" ? "No models found matching your filters." : "No saved models yet."}</p>
        </div>
      )}

      {showUploadModal && (
        <ModelUploadModal onClose={() => setShowUploadModal(false)} onSuccess={handleUploadSuccess} />
      )}

      {showShareModal && selectedModel && (
        <ModelShareModal
          model={selectedModel}
          onClose={() => setShowShareModal(false)}
          onSuccess={handleShareSuccess}
        />
      )}

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="bg-stone-900 border border-stone-800/60">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-stone-100">Delete model</AlertDialogTitle>
            <AlertDialogDescription className="text-stone-400">
              This will permanently delete &ldquo;{deleteTarget?.name}&rdquo;. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="bg-stone-800/60 border-stone-700/50 text-stone-300 hover:bg-stone-700/60">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-500 text-white hover:bg-red-600"
              onClick={handleConfirmDelete}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
