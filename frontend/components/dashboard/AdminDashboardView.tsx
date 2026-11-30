"use client"

import { useState, useEffect } from "react"
import { Users, Activity, Database, Settings, Shield, AlertCircle, TrendingUp } from "lucide-react"
import { useAdmin } from "../../lib/hooks/use-admin"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog"
import UserManagement from "@/components/admin/UserManagement"
import PlatformSettings from "@/components/admin/PlatformSettings"
import SystemStats from "@/components/admin/SystemStats"

export default function AdminDashboardView() {
  const { isAdmin } = useAdmin()
  const [stats, setStats] = useState({ totalUsers: 0, totalPredictions: 0, totalModels: 0, activeUsers: 0 })
  const [promoteEmail, setPromoteEmail] = useState("")
  const [promoteLoading, setPromoteLoading] = useState(false)
  const [promoteMsg, setPromoteMsg] = useState("")

  useEffect(() => {
    fetchAdminStats()
  }, [])

  const fetchAdminStats = async () => {
    try {
      const response = await fetch("/api/admin/stats")
      if (response.ok) {
        const data = await response.json()
        setStats((prev) => ({ ...prev, ...data }))
      }
    } catch (error) {
      console.error("Error fetching admin stats:", error)
    }
  }

  const handlePromote = async () => {
    try {
      setPromoteLoading(true)
      setPromoteMsg("")
      const res = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: promoteEmail.trim() }),
      })
      if (res.ok) {
        setPromoteMsg(`User ${promoteEmail.trim()} promoted to admin successfully`)
        setPromoteEmail("")
      } else {
        const err = await res.json().catch(() => ({ error: "Unknown error" }))
        setPromoteMsg(`Error: ${err.error || "Failed to promote"}`)
      }
    } catch (e) {
      console.error(e)
      setPromoteMsg("Error promoting user")
    } finally {
      setPromoteLoading(false)
    }
  }

  const metrics = [
    { title: "Total Users", value: stats.totalUsers, color: "primary", detail: "+3.2% from last week" },
    { title: "Predictions", value: stats.totalPredictions, color: "primary", detail: "+1.1% from last week" },
    { title: "Models", value: stats.totalModels, color: "primary", detail: "+0.5% from last week" },
    { title: "Active Users", value: stats.activeUsers, color: "emerald", detail: "+2.0% from last week" },
  ]

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-bold text-stone-100">Admin Dashboard</h1>
        <p className="text-stone-500 text-sm mt-1">System management and platform analytics</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {metrics.map((metric) => {
          const Icon = metric.title === "Total Users" ? Users : metric.title === "Predictions" ? Activity : metric.title === "Models" ? Database : TrendingUp
          const iconColor = metric.color === "emerald" ? "text-emerald-400" : "text-rose-400"
          const iconBg = metric.color === "emerald" ? "bg-emerald-500/10" : "bg-rose-500/10"
          return (
            <div key={metric.title} className="rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5">
              <div className="mb-3 p-2.5 rounded-xl w-fit" style={{}}>
                <div className={`p-2 ${iconBg} rounded-xl w-fit`}>
                  <Icon className={`h-5 w-5 ${iconColor}`} />
                </div>
              </div>
              <div className="text-3xl font-bold text-stone-100 tabular-nums mb-1">
                {metric.value}
              </div>
              <div className="text-xs text-stone-500">{metric.title}</div>
              <div className="flex items-center gap-1 mt-2">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                <span className="text-xs text-emerald-400">{metric.detail}</span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className={`rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5 ${!isAdmin ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-2 mb-4">
            <Users className="h-5 w-5 text-rose-400" />
            <h3 className="text-base font-semibold text-stone-200">User Management</h3>
          </div>
          <div className="space-y-2">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  disabled={!isAdmin}
                  className={`w-full text-left py-3 px-4 rounded-xl border border-stone-800/50 transition-colors text-sm ${
                    isAdmin ? "bg-stone-800/40 hover:bg-stone-800/60 text-stone-300" : "bg-stone-800/20 text-stone-600 cursor-not-allowed"
                  }`}
                >
                  View All Users
                </button>
              </DialogTrigger>
              <DialogContent className="bg-stone-900 border-stone-800/60 text-stone-100 max-w-5xl">
                <DialogHeader>
                  <DialogTitle className="text-stone-100">All Users</DialogTitle>
                  <DialogDescription className="text-stone-400">Browse, search, and manage users.</DialogDescription>
                </DialogHeader>
                <div className="mt-2">
                  <UserManagement />
                </div>
              </DialogContent>
            </Dialog>

            <Dialog>
              <DialogTrigger asChild>
                <button
                  disabled={!isAdmin}
                  className={`w-full text-left py-3 px-4 rounded-xl border border-stone-800/50 transition-colors text-sm ${
                    isAdmin ? "bg-stone-800/40 hover:bg-stone-800/60 text-stone-300" : "bg-stone-800/20 text-stone-600 cursor-not-allowed"
                  }`}
                >
                  Promote User to Admin
                </button>
              </DialogTrigger>
              <DialogContent className="bg-stone-900 border-stone-800/60 text-stone-100 max-w-lg">
                <DialogHeader>
                  <DialogTitle className="text-stone-100">Promote User</DialogTitle>
                  <DialogDescription className="text-stone-400">Enter the email of the user to promote to admin.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                  <input
                    type="email"
                    placeholder="user@example.com"
                    value={promoteEmail}
                    onChange={(e) => setPromoteEmail(e.target.value)}
                    className="w-full px-3 py-2.5 bg-stone-900/60 border border-stone-800/60 rounded-xl text-stone-200 placeholder-stone-600 focus:outline-none focus:ring-2 focus:ring-rose-500/40"
                  />
                  <div className="flex justify-end gap-2">
                    <button onClick={handlePromote} disabled={promoteLoading || !promoteEmail.trim()} className="px-4 py-2 bg-rose-500 hover:bg-rose-600 disabled:opacity-50 text-white rounded-xl transition-colors text-sm">
                      {promoteLoading ? "Promoting..." : "Promote"}
                    </button>
                  </div>
                  {promoteMsg && (
                    <div className="text-sm text-stone-400">{promoteMsg}</div>
                  )}
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className={`rounded-2xl bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 p-5 ${!isAdmin ? "opacity-50" : ""}`}>
          <div className="flex items-center gap-2 mb-4">
            <Settings className="h-5 w-5 text-amber-400" />
            <h3 className="text-base font-semibold text-stone-200">System Settings</h3>
          </div>
          <div className="space-y-2">
            <Dialog>
              <DialogTrigger asChild>
                <button
                  disabled={!isAdmin}
                  className={`w-full text-left py-3 px-4 rounded-xl border border-stone-800/50 transition-colors text-sm ${
                    isAdmin ? "bg-stone-800/40 hover:bg-stone-800/60 text-stone-300" : "bg-stone-800/20 text-stone-600 cursor-not-allowed"
                  }`}
                >
                  Platform Configuration
                </button>
              </DialogTrigger>
              <DialogContent className="bg-stone-900 border-stone-800/60 text-stone-100 max-w-5xl">
                <DialogHeader>
                  <DialogTitle className="text-stone-100">Platform Configuration</DialogTitle>
                  <DialogDescription className="text-stone-400">Security, notifications, and system limits.</DialogDescription>
                </DialogHeader>
                <div className="mt-2">
                  <PlatformSettings />
                </div>
              </DialogContent>
            </Dialog>

            <Dialog>
              <DialogTrigger asChild>
                <button
                  disabled={!isAdmin}
                  className={`w-full text-left py-3 px-4 rounded-xl border border-stone-800/50 transition-colors text-sm ${
                    isAdmin ? "bg-stone-800/40 hover:bg-stone-800/60 text-stone-300" : "bg-stone-800/20 text-stone-600 cursor-not-allowed"
                  }`}
                >
                  System Monitoring
                </button>
              </DialogTrigger>
              <DialogContent className="bg-stone-900 border-stone-800/60 text-stone-100 max-w-5xl">
                <DialogHeader>
                  <DialogTitle className="text-stone-100">System Monitoring</DialogTitle>
                  <DialogDescription className="text-stone-400">Key system metrics and health overview.</DialogDescription>
                </DialogHeader>
                <div className="mt-2">
                  <SystemStats stats={{ totalUsers: stats.totalUsers, totalPredictions: stats.totalPredictions, totalModels: stats.totalModels, activeUsers: stats.activeUsers }} />
                </div>
              </DialogContent>
            </Dialog>

            <Dialog>
              <DialogTrigger asChild>
                <button
                  disabled={!isAdmin}
                  className={`w-full text-left py-3 px-4 rounded-xl border border-stone-800/50 transition-colors text-sm flex items-center gap-2 ${
                    isAdmin ? "bg-stone-800/40 hover:bg-stone-800/60 text-stone-300" : "bg-stone-800/20 text-stone-600 cursor-not-allowed"
                  }`}
                >
                  <Database className="w-4 h-4" />
                  Database Management
                </button>
              </DialogTrigger>
              <DialogContent className="bg-stone-900 border-stone-800/60 text-stone-100 max-w-xl">
                <DialogHeader>
                  <DialogTitle className="text-stone-100">Database Management</DialogTitle>
                  <DialogDescription className="text-stone-400">Maintenance utilities and data operations.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-stone-400">
                  <p>Features like backups, restores, and data migrations will appear here.</p>
                  <div className="rounded-xl border border-stone-800/50 bg-stone-800/40 p-3">
                    <p className="text-sm text-stone-500">Coming soon.</p>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </div>
        </div>
      </div>
    </div>
  )
}
