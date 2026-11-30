"use client"

import { useState, useEffect } from "react"
import { Users, BarChart3, Settings, Activity } from "lucide-react"
import AdminSidebar from "./AdminSidebar"
import UserManagement from "./UserManagement"
import SystemStats from "./SystemStats"
import PlatformSettings from "./PlatformSettings"

type AdminView = "overview" | "users" | "analytics" | "settings"

export default function AdminDashboard() {
  const [activeView, setActiveView] = useState<AdminView>("overview")
  const [stats, setStats] = useState({
    totalUsers: 0,
    totalPredictions: 0,
    totalModels: 0,
    activeUsers: 0,
  })

  useEffect(() => {
    // Fetch dashboard stats
    fetchDashboardStats()
  }, [])

  const fetchDashboardStats = async () => {
    try {
      const response = await fetch("/api/admin/stats")
      if (response.ok) {
        const data = await response.json()
        setStats(data)
      }
    } catch (error) {
      console.error("Error fetching dashboard stats:", error)
    }
  }

  const sidebarItems = [
    { id: "overview", label: "Overview", icon: BarChart3 },
    { id: "users", label: "User Management", icon: Users },
    { id: "analytics", label: "Analytics", icon: Activity },
    { id: "settings", label: "Settings", icon: Settings },
  ]

  const renderContent = () => {
    switch (activeView) {
      case "overview":
        return <SystemStats stats={stats} />
      case "users":
        return <UserManagement />
      case "analytics":
        return <div className="p-6">Analytics Dashboard (Coming Soon)</div>
      case "settings":
        return <PlatformSettings />
      default:
        return <SystemStats stats={stats} />
    }
  }

  return (
    <div
      className="min-h-screen flex"
      style={{
        fontFamily: "var(--font-space-grotesk)",
        paddingTop: "var(--header-h)",
      }}
    >
      <AdminSidebar
        items={sidebarItems}
        activeView={activeView}
        onViewChange={(view) => setActiveView(view as AdminView)}
      />

      <main className="flex-1 overflow-auto">
        <div className="p-6">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-foreground mb-2">Admin Dashboard</h1>
            <p className="text-muted-foreground">Manage your QSARify platform</p>
          </div>

          {renderContent()}
        </div>
      </main>
    </div>
  )
}
