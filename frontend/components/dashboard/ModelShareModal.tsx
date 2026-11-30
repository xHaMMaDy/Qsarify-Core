"use client"

import type React from "react"

import { useState, useEffect, useRef } from "react"
import { X, Share2, Mail, Plus, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { LoadingSpinner } from "@/components/ui/loading-spinner"

interface SavedModel {
  id: string
  name: string
  description?: string
  model_type: string
  shared_with?: string[]
}

interface ModelShareModalProps {
  model: SavedModel
  onClose: () => void
  onSuccess: () => void
}

export default function ModelShareModal({ model, onClose, onSuccess }: ModelShareModalProps) {
  const [sharedEmails, setSharedEmails] = useState<string[]>(model.shared_with || [])
  const [newEmail, setNewEmail] = useState("")
  const [saving, setSaving] = useState(false)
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

  const addEmail = () => {
    if (!newEmail.trim()) return

    const email = newEmail.trim().toLowerCase()
    if (!email.includes("@")) {
      toast.error("Please enter a valid email address")
      return
    }

    if (sharedEmails.includes(email)) {
      toast.info("This email is already in the list")
      return
    }

    setSharedEmails([...sharedEmails, email])
    setNewEmail("")
  }

  const removeEmail = (emailToRemove: string) => {
    setSharedEmails(sharedEmails.filter((email) => email !== emailToRemove))
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const response = await fetch(`/api/dashboard/models/${model.id}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shared_with: sharedEmails }),
      })

      if (response.ok) {
        onSuccess()
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
      }
    } catch (error) {
      console.error("Error sharing model:", error)
      toast.error("Error sharing model")
    } finally {
      setSaving(false)
    }
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault()
      addEmail()
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4" role="dialog" aria-modal="true" aria-labelledby="share-modal-title">
      <div className="rounded-2xl bg-stone-900 border border-stone-800/60 p-6 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <Share2 className="w-5 h-5 text-rose-400" />
            <h2 id="share-modal-title" className="text-xl font-semibold text-stone-100">Share Model</h2>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-stone-800/60 rounded-xl transition-colors" aria-label="Close dialog">
            <X className="w-5 h-5 text-stone-500" />
          </button>
        </div>

        <div className="mb-4">
          <h3 className="text-stone-200 font-medium mb-1">{model.name}</h3>
          <p className="text-stone-500 text-sm">{model.model_type}</p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-stone-300 font-medium mb-2 text-sm">Add User Email</label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-stone-500 w-4 h-4" />
                <input
                  ref={firstInputRef}
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyPress={handleKeyPress}
                  className="w-full pl-10 pr-4 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  placeholder="user@example.com"
                />
              </div>
              <button
                onClick={addEmail}
                className="px-3 py-2.5 bg-rose-500 hover:bg-rose-600 text-white rounded-xl transition-colors"
                aria-label="Add email"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {sharedEmails.length > 0 && (
            <div>
              <label className="block text-stone-300 font-medium mb-2 text-sm">Shared with ({sharedEmails.length} users)</label>
              <div className="space-y-2 max-h-40 overflow-y-auto">
                {sharedEmails.map((email, index) => (
                  <div key={index} className="flex items-center justify-between p-2.5 bg-stone-800/40 rounded-xl">
                    <span className="text-stone-300 text-sm">{email}</span>
                    <button
                      onClick={() => removeEmail(email)}
                      className="p-1 hover:bg-red-500/20 rounded-lg transition-colors"
                      aria-label={`Remove ${email}`}
                    >
                      <Trash2 className="w-3 h-3 text-red-400" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-rose-500/5 border border-rose-500/10 rounded-xl p-3">
            <p className="text-rose-400 text-sm">
              <strong>Note:</strong> Shared users will be able to view and download this model, but cannot edit or
              delete it.
            </p>
          </div>
        </div>

        <div className="flex gap-3 pt-6">
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 bg-stone-800/60 hover:bg-stone-700/60 border border-stone-700/50 text-stone-300 rounded-xl transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex-1 px-4 py-2.5 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            {saving ? (
              <>
                <LoadingSpinner size="sm" />
                Saving...
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                Save Changes
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
