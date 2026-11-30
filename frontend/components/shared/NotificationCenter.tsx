"use client"

import React, { useState, useEffect, useRef, useCallback } from "react"
import { Bell, X, Check, AlertCircle, CheckCircle, Info, AlertTriangle } from "lucide-react"

export interface Notification {
  id: string
  title: string
  message: string
  type: "info" | "success" | "warning" | "error"
  is_read: boolean
  related_id?: string
  related_type?: string
  created_at: string
}

interface NotificationCenterProps {
  iconOnly?: boolean
  notifications?: Notification[]
  onRefresh?: () => void
  setNotifications?: React.Dispatch<React.SetStateAction<Notification[]>>
}

export default function NotificationCenter({
  iconOnly = false,
  notifications: externalNotifications,
  onRefresh,
  setNotifications: externalSetNotifications,
}: NotificationCenterProps) {
  const isControlled = externalNotifications !== undefined

  const [internalNotifications, setInternalNotifications] = useState<Notification[]>([])
  const [isOpen, setIsOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const notifications = isControlled ? externalNotifications : internalNotifications
  const updateNotifications = isControlled && externalSetNotifications ? externalSetNotifications : setInternalNotifications

  const internalFetch = useCallback(async () => {
    try {
      const response = await fetch("/api/notifications")
      if (response.ok) {
        const data = await response.json()
        setInternalNotifications(data.notifications)
      }
    } catch (error) {
      console.error("Error fetching notifications:", error)
    }
  }, [])

  const fetchNotifications = useCallback(async () => {
    if (isControlled) {
      onRefresh?.()
      return
    }
    await internalFetch()
  }, [isControlled, onRefresh, internalFetch])

  // Fetch once on mount (only when uncontrolled)
  useEffect(() => {
    if (isControlled) return
    internalFetch()
  }, [internalFetch, isControlled])

  useEffect(() => {
    if (isOpen) {
      fetchNotifications()
    }
  }, [isOpen, fetchNotifications])

  // Polling interval only when uncontrolled (parent handles polling when controlled)
  useEffect(() => {
    if (isControlled) return
    const interval = setInterval(() => {
      if (!isOpen) {
        internalFetch()
      }
    }, 30000)

    return () => clearInterval(interval)
  }, [isOpen, internalFetch, isControlled])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }

    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false)
    }
    if (isOpen) document.addEventListener("keydown", handleEsc)
    return () => document.removeEventListener("keydown", handleEsc)
  }, [isOpen])

  const markAsRead = async (notificationId: string) => {
    try {
      const response = await fetch(`/api/notifications/${notificationId}/read`, {
        method: "PATCH",
      })

      if (response.ok) {
        updateNotifications((prev) =>
          prev.map((notif) => (notif.id === notificationId ? { ...notif, is_read: true } : notif)),
        )
      }
    } catch (error) {
      console.error("Error marking notification as read:", error)
    }
  }

  const markAllAsRead = async () => {
    setLoading(true)
    try {
      const response = await fetch("/api/notifications/mark-all-read", {
        method: "PATCH",
      })

      if (response.ok) {
        updateNotifications((prev) => prev.map((notif) => ({ ...notif, is_read: true })))
      }
    } catch (error) {
      console.error("Error marking all notifications as read:", error)
    } finally {
      setLoading(false)
    }
  }

  const deleteNotification = async (notificationId: string) => {
    try {
      const response = await fetch(`/api/notifications/${notificationId}`, {
        method: "DELETE",
      })

      if (response.ok) {
        updateNotifications((prev) => prev.filter((notif) => notif.id !== notificationId))
      }
    } catch (error) {
      console.error("Error deleting notification:", error)
    }
  }

  const getNotificationIcon = (type: string) => {
    switch (type) {
      case "success":
        return <CheckCircle className="w-4 h-4 text-emerald-500" />
      case "warning":
        return <AlertTriangle className="w-4 h-4 text-amber-500" />
      case "error":
        return <AlertCircle className="w-4 h-4 text-destructive" />
      default:
        return <Info className="w-4 h-4 text-primary" />
    }
  }

  const getNotificationColor = (type: string) => {
    switch (type) {
      case "success":
        return "border-l-emerald-500"
      case "warning":
        return "border-l-amber-500"
      case "error":
        return "border-l-destructive"
      default:
        return "border-l-primary"
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="p-2 text-muted-foreground hover:text-foreground transition-colors relative"
        title="Notifications"
        aria-haspopup="true"
        aria-expanded={isOpen}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 bg-primary text-primary-foreground text-xs rounded-full w-5 h-5 flex items-center justify-center">
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
        {!iconOnly && <span className="hidden sm:inline">Notifications</span>}
      </button>

      {isOpen && (
        <div
          className="absolute right-0 top-full mt-2 w-80 glassmorphic-card border border-foreground/20 shadow-xl z-50"
          role="region"
          aria-label="Notifications"
        >
          <div className="p-4 border-b border-foreground/10">
            <div className="flex items-center justify-between">
              <h3 className="text-foreground font-semibold">Notifications</h3>
              <div className="flex items-center gap-2">
                {unreadCount > 0 && (
                  <button
                    onClick={markAllAsRead}
                    disabled={loading}
                    className="text-xs text-primary hover:text-primary/80 transition-colors"
                  >
                    Mark all read
                  </button>
                )}
                <button onClick={() => setIsOpen(false)} className="p-1 hover:bg-foreground/10 rounded transition-colors">
                  <X className="w-4 h-4 text-muted-foreground" />
                </button>
              </div>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground">
                <Bell className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No notifications yet</p>
              </div>
            ) : (
              <div className="divide-y divide-foreground/10">
                {notifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={`p-4 hover:bg-foreground/5 transition-colors border-l-2 ${getNotificationColor(
                      notification.type,
                    )} ${!notification.is_read ? "bg-foreground/5" : ""}`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-shrink-0 mt-0.5">{getNotificationIcon(notification.type)}</div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between">
                          <div className="flex-1">
                            <h4
                              className={`text-sm font-medium ${!notification.is_read ? "text-foreground" : "text-foreground/80"}`}
                            >
                              {notification.title}
                            </h4>
                            <p className="text-xs text-muted-foreground mt-1">{notification.message}</p>
                            <p className="text-xs text-muted-foreground mt-2">
                              {new Date(notification.created_at).toLocaleString()}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 ml-2">
                            {!notification.is_read && (
                              <button
                                onClick={() => markAsRead(notification.id)}
                                className="p-1 hover:bg-foreground/10 rounded transition-colors"
                                title="Mark as read"
                              >
                                <Check className="w-3 h-3 text-emerald-500" />
                              </button>
                            )}
                            <button
                              onClick={() => deleteNotification(notification.id)}
                              className="p-1 hover:bg-foreground/10 rounded transition-colors"
                              title="Delete"
                            >
                              <X className="w-3 h-3 text-destructive" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {notifications.length > 0 && (
            <div className="p-3 border-t border-foreground/10">
              <a
                href="/dashboard?tab=notifications"
                className="text-xs text-primary hover:text-primary/80 transition-colors"
                onClick={() => setIsOpen(false)}
              >
                View all notifications
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
