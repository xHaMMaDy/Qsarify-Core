"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { X, Upload, FileText } from "lucide-react"
import { toast } from "sonner"
import { LoadingSpinner } from "@/components/ui/loading-spinner"

interface ModelUploadModalProps {
  onClose: () => void
  onSuccess: () => void
}

export default function ModelUploadModal({ onClose, onSuccess }: ModelUploadModalProps) {
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    model_type: "",
    is_public: false,
  })
  const [file, setFile] = useState<File | null>(null)
  const [performanceMetrics, setPerformanceMetrics] = useState("")
  const [uploading, setUploading] = useState(false)
  const firstInputRef = useRef<HTMLInputElement>(null)

  // Focus first input on mount & ESC to close
  useEffect(() => {
    firstInputRef.current?.focus()
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    document.addEventListener("keydown", handleKeyDown)
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [onClose])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file) {
      toast.error("Please select a model file")
      return
    }

    setUploading(true)
    try {
      const uploadFormData = new FormData()
      uploadFormData.append("file", file)
      uploadFormData.append("name", formData.name)
      uploadFormData.append("description", formData.description)
      uploadFormData.append("model_type", formData.model_type)
      uploadFormData.append("is_public", formData.is_public.toString())

      if (performanceMetrics.trim()) {
        try {
          const metrics = JSON.parse(performanceMetrics)
          uploadFormData.append("performance_metrics", JSON.stringify(metrics))
        } catch {
          toast.error("Invalid JSON format for performance metrics")
          setUploading(false)
          return
        }
      }

      const response = await fetch("/api/dashboard/models/upload", {
        method: "POST",
        body: uploadFormData,
      })

      if (response.ok) {
        onSuccess()
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
      }
    } catch (error) {
      console.error("Error uploading model:", error)
      toast.error("Error uploading model")
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="upload-modal-title">
      <div className="rounded-2xl bg-stone-900 border border-stone-800/60 p-6 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 id="upload-modal-title" className="text-xl font-semibold text-stone-100">Upload Model</h2>
          <button onClick={onClose} className="p-2 hover:bg-stone-800/60 rounded-xl transition-colors" aria-label="Close dialog">
            <X className="w-5 h-5 text-stone-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Model Name *</label>
            <input
              ref={firstInputRef}
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              placeholder="Enter model name"
            />
          </div>

          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Model Type *</label>
            <select
              required
              value={formData.model_type}
              onChange={(e) => setFormData({ ...formData, model_type: e.target.value })}
              className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
            >
              <option value="">Select model type</option>
              <option value="RandomForest">Random Forest</option>
              <option value="SVM">Support Vector Machine</option>
              <option value="XGBoost">XGBoost</option>
              <option value="LightGBM">LightGBM</option>
              <option value="NeuralNetwork">Neural Network</option>
              <option value="Other">Other</option>
            </select>
          </div>

          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 h-24 resize-none"
              placeholder="Describe your model..."
            />
          </div>

          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Model File (.pkl) *</label>
            <div className="relative">
              <input
                type="file"
                accept=".pkl,.pickle"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 file:mr-4 file:py-1 file:px-3 file:rounded-full file:border-0 file:text-sm file:bg-rose-500 file:text-white hover:file:bg-rose-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
              />
              <FileText className="absolute right-3 top-1/2 transform -translate-y-1/2 text-stone-500 w-4 h-4" />
            </div>
            {file && (
              <p className="text-stone-500 text-sm mt-1">
                Selected: {file.name} ({(file.size / 1024 / 1024).toFixed(2)} MB)
              </p>
            )}
          </div>

          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Performance Metrics (JSON)</label>
            <textarea
              value={performanceMetrics}
              onChange={(e) => setPerformanceMetrics(e.target.value)}
              className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40 h-24 resize-none font-mono text-sm"
              placeholder='{"accuracy": 0.95, "precision": 0.92, "recall": 0.89}'
            />
            <p className="text-stone-600 text-xs mt-1">
              Optional: Enter performance metrics as JSON (e.g., accuracy, precision, recall)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="is_public"
              checked={formData.is_public}
              onChange={(e) => setFormData({ ...formData, is_public: e.target.checked })}
              className="w-4 h-4 text-rose-500 bg-stone-900/60 border-stone-800/60 rounded focus:ring-rose-500/40"
            />
            <label htmlFor="is_public" className="text-stone-300 text-sm">
              Make this model public (visible to all users)
            </label>
          </div>

          <div className="flex gap-3 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2.5 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="flex-1 px-4 py-2.5 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white rounded-xl flex items-center justify-center gap-2 transition-colors"
            >
              {uploading ? (
                <>
                  <LoadingSpinner size="sm" />
                  Uploading...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  Upload Model
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
