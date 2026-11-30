"use client"

import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { PanelLeftClose, PanelLeft } from "lucide-react"
import type { LucideIcon } from "lucide-react"

const EASE_OUT_QUART: [number, number, number, number] = [0.25, 1, 0.5, 1]

interface SidebarItem {
  id: string
  label: string
  subtext?: string
  icon: LucideIcon
}

interface DashboardSidebarProps {
  items: SidebarItem[]
  activeView: string
  onViewChange: (view: string) => void
}

export default function DashboardSidebar({ items, activeView, onViewChange }: DashboardSidebarProps) {
  const [collapsed, setCollapsed] = useState(false)

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 256 }}
      transition={{ duration: 0.3, ease: EASE_OUT_QUART }}
      className="min-h-screen flex flex-col border-r border-stone-800/60 bg-stone-950/80 backdrop-blur-xl relative shrink-0"
    >
      {/* Collapse toggle */}
      <div className={`flex items-center px-3 h-14 ${collapsed ? "justify-center" : "justify-end"}`}>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="p-2 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800/60 transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? <PanelLeft className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2 pb-4 space-y-1" role="navigation" aria-label="Dashboard navigation">
        {items.map((item) => {
          const Icon = item.icon
          const isActive = activeView === item.id
          return (
            <button
              key={item.id}
              onClick={() => onViewChange(item.id)}
              aria-current={isActive ? "page" : undefined}
              title={collapsed ? item.label : undefined}
              className={`
                relative w-full flex items-center gap-3 rounded-xl transition-all duration-200 group
                ${collapsed ? "justify-center p-3" : "p-3 pr-4"}
                ${isActive
                  ? "bg-rose-500/15 text-rose-400"
                  : "text-stone-400 hover:text-stone-200 hover:bg-stone-800/50"
                }
              `}
            >
              {/* Active indicator bar */}
              {isActive && (
                <motion.div
                  layoutId="sidebar-active"
                  className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-6 bg-rose-500 rounded-r-full"
                  transition={{ duration: 0.3, ease: EASE_OUT_QUART }}
                />
              )}

              <Icon className={`w-5 h-5 shrink-0 ${isActive ? "text-rose-400" : "group-hover:text-stone-200"}`} />

              <AnimatePresence mode="wait">
                {!collapsed && (
                  <motion.div
                    initial={{ opacity: 0, width: 0 }}
                    animate={{ opacity: 1, width: "auto" }}
                    exit={{ opacity: 0, width: 0 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_QUART }}
                    className="flex flex-col overflow-hidden whitespace-nowrap"
                  >
                    <span className={`text-sm font-medium leading-tight ${isActive ? "text-rose-400" : "group-hover:text-stone-200"}`}>
                      {item.label}
                    </span>
                    {item.subtext && (
                      <span className="text-[11px] leading-tight mt-0.5 text-stone-500 truncate max-w-[170px]">
                        {item.subtext}
                      </span>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </button>
          )
        })}
      </nav>

      {/* System status footer */}
      <div className="px-2 pb-4">
        <div className={`rounded-xl bg-stone-900/60 border border-stone-800/50 ${collapsed ? "p-2 flex justify-center" : "p-3"}`}>
          <div className="flex items-center gap-2">
            <div className="w-2 h-2 bg-emerald-500 rounded-full shrink-0 animate-pulse" />
            <AnimatePresence mode="wait">
              {!collapsed && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="text-[11px] text-stone-500 whitespace-nowrap"
                >
                  All systems operational
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </motion.aside>
  )
}
