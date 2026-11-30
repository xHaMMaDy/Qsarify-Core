"use client"

import type { LucideIcon } from "lucide-react"

interface SidebarItem {
  id: string
  label: string
  icon: LucideIcon
}

interface AdminSidebarProps {
  items: SidebarItem[]
  activeView: string
  onViewChange: (view: string) => void
}

export default function AdminSidebar({ items, activeView, onViewChange }: AdminSidebarProps) {
  return (
    <aside className="w-64 admin-sidebar min-h-screen">
      <div className="p-6">
        <div className="flex items-center gap-3 mb-8">
          <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">A</span>
          </div>
          <span className="text-foreground font-bold text-lg">Admin Panel</span>
        </div>

        <nav className="space-y-2" role="navigation" aria-label="Admin navigation">
          {items.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                onClick={() => onViewChange(item.id)}
                className={`admin-sidebar-item w-full text-left ${activeView === item.id ? "active" : ""}`}
                aria-current={activeView === item.id ? "page" : undefined}
              >
                <Icon className="w-5 h-5" />
                <span className="font-medium">{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>
    </aside>
  )
}
