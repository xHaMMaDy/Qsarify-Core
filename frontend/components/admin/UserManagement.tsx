"use client"

import { useState, useEffect, useRef, useCallback } from "react"
import { Search, UserPlus, Shield, ShieldOff, Mail, Download, AlertCircle, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react"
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

interface User {
  id: number
  email: string
  title?: string
  first_name?: string
  last_name?: string
  role: string
  is_active: boolean
  created_at: string
}

type RoleFilter = "all" | "admins" | "users"
type SortKey = "name" | "email" | "role" | "joined"

export default function UserManagement() {
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [searchTerm, setSearchTerm] = useState("")
  const [newAdminEmail, setNewAdminEmail] = useState("")
  const [serviceRoleAvailable, setServiceRoleAvailable] = useState<boolean>(true)

  const [adminAction, setAdminAction] = useState<{type: 'promote' | 'demote', email: string} | null>(null)
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sortKey, setSortKey] = useState<SortKey>("joined")
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc")
  const pendingActionsRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set())

  // Cleanup pending action timeouts on unmount
  useEffect(() => {
    const pending = pendingActionsRef.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  useEffect(() => {
    // Reset to first page whenever search or role filter changes
    setPage(1)
  }, [searchTerm, roleFilter])

  const getName = (u: User) => `${u.first_name || ""} ${u.last_name || ""}`.trim() || u.email

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    } else {
      setSortKey(key)
      // Default direction: name/email/role asc, joined desc
      setSortDir(key === "joined" ? "desc" : "asc")
    }
    // Reset to first page on sort change
    setPage(1)
  }

  const fetchUsers = useCallback(async () => {
    try {
      const response = await fetch("/api/admin/users")
      if (response.ok) {
        const data = await response.json()
        setUsers(data.users || [])
        if (typeof data.serviceRoleAvailable === "boolean") {
          setServiceRoleAvailable(data.serviceRoleAvailable)
        }
      }
    } catch (error) {
      console.error("Error fetching users:", error)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void fetchUsers()
  }, [fetchUsers])

  const handleExportCSV = () => {
    try {
      const url = "/api/admin/users?format=csv"
      window.open(url, "_blank")
    } catch (e) {
      console.error("Failed to export CSV", e)
    }
  }

  const promoteUser = useCallback(async (email: string) => {
    try {
      const response = await fetch("/api/admin/promote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })

      if (response.ok) {
        fetchUsers()
        toast.success(`User ${email} promoted to admin successfully`)
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
      }
    } catch (error) {
      console.error("Error promoting user:", error)
      toast.error("Error promoting user")
    }
  }, [fetchUsers])

  const demoteUser = useCallback(async (email: string) => {
    try {
      const response = await fetch("/api/admin/demote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      })

      if (response.ok) {
        fetchUsers()
        toast.success(`User ${email} demoted successfully`)
      } else {
        const error = await response.json()
        toast.error(`Error: ${error.error}`)
      }
    } catch (error) {
      console.error("Error demoting user:", error)
      toast.error("Error demoting user")
    }
  }, [fetchUsers])

  const handleConfirmAdminAction = useCallback(() => {
    if (!adminAction) return
    const action = adminAction
    const previousUsers = [...users]

    // Optimistically update the user's role in the UI
    setUsers((prev) =>
      prev.map((u) =>
        u.email === action.email
          ? { ...u, role: action.type === "promote" ? "admin" : "user" }
          : u,
      ),
    )
    setAdminAction(null)
    if (action.type === "promote" && action.email === newAdminEmail.trim()) {
      setNewAdminEmail("")
    }

    const actionLabel = action.type === "promote" ? "promoted to admin" : "demoted to user"

    // Schedule actual API call after 5 seconds
    const timeoutId = setTimeout(() => {
      pendingActionsRef.current.delete(timeoutId)
      if (action.type === "promote") {
        promoteUser(action.email)
      } else {
        demoteUser(action.email)
      }
    }, 5000)
    pendingActionsRef.current.add(timeoutId)

    toast(`User ${actionLabel}`, {
      description: `${action.email} will be ${actionLabel}`,
      action: {
        label: "Undo",
        onClick: () => {
          clearTimeout(timeoutId)
          pendingActionsRef.current.delete(timeoutId)
          setUsers(previousUsers)
          toast.success("Restored", { description: `Action on ${action.email} has been undone` })
        },
      },
      duration: 5000,
    })
  }, [adminAction, users, newAdminEmail, promoteUser, demoteUser])

  const handlePromoteByEmail = async () => {
    if (!newAdminEmail.trim()) return

    const email = newAdminEmail.trim()
    setAdminAction({ type: 'promote', email })
  }

  // Filtering
  const filteredBySearch = users.filter(
    (user) =>
      user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      `${user.first_name} ${user.last_name}`.toLowerCase().includes(searchTerm.toLowerCase()),
  )

  const filteredUsers = filteredBySearch.filter((u) => {
    if (roleFilter === "admins") return u.role === "admin" || u.role === "super_admin"
    if (roleFilter === "users") return u.role !== "admin" && u.role !== "super_admin"
    return true
  })

  // Sorting
  const roleRank: Record<string, number> = { super_admin: 2, admin: 1, user: 0 }
  const sortedUsers = [...filteredUsers].sort((a, b) => {
    let cmp = 0
    if (sortKey === "name") {
      cmp = getName(a).toLowerCase().localeCompare(getName(b).toLowerCase())
    } else if (sortKey === "email") {
      cmp = a.email.toLowerCase().localeCompare(b.email.toLowerCase())
    } else if (sortKey === "role") {
      const ar = roleRank[a.role] ?? -1
      const br = roleRank[b.role] ?? -1
      cmp = ar - br
    } else if (sortKey === "joined") {
      const at = new Date(a.created_at).getTime()
      const bt = new Date(b.created_at).getTime()
      cmp = at - bt
    }
    return sortDir === "asc" ? cmp : -cmp
  })

  // Pagination
  const total = sortedUsers.length
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const currentPage = Math.min(page, totalPages)
  const startIndex = (currentPage - 1) * pageSize
  const endIndex = Math.min(startIndex + pageSize, total)
  const paginatedUsers = sortedUsers.slice(startIndex, endIndex)

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-foreground" aria-live="polite">Loading users...</div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Service Role warning banner */}
      {!serviceRoleAvailable && (
        <div className="flex items-start gap-2 p-3 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-200 text-sm">
          <AlertCircle className="w-4 h-4 mt-0.5" />
          <div>
            <div className="font-medium">Limited data due to missing Service Role</div>
            <div className="opacity-90">
              Some users may be hidden by Row Level Security. Please set SUPABASE_SERVICE_ROLE_KEY in your .env.local to enable full admin access.
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
          <input
            type="text"
            placeholder="Search users..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="flex gap-2 flex-wrap items-center">
          {/* Role filters */}
          <div className="flex items-center gap-1 bg-foreground/5 border border-foreground/10 rounded-lg p-1">
            <button
              onClick={() => setRoleFilter("all")}
              className={`px-3 py-1 rounded-md text-sm ${roleFilter === "all" ? "bg-primary text-white" : "text-foreground/80 hover:bg-foreground/10"}`}
              title="Show all users"
            >
              All
            </button>
            <button
              onClick={() => setRoleFilter("admins")}
              className={`px-3 py-1 rounded-md text-sm ${roleFilter === "admins" ? "bg-primary text-white" : "text-foreground/80 hover:bg-foreground/10"}`}
              title="Admins only"
            >
              Admins
            </button>
            <button
              onClick={() => setRoleFilter("users")}
              className={`px-3 py-1 rounded-md text-sm ${roleFilter === "users" ? "bg-primary text-white" : "text-foreground/80 hover:bg-foreground/10"}`}
              title="Non-admin users"
            >
              Users
            </button>
          </div>

          {/* Export */}
          <button
            onClick={handleExportCSV}
            className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg flex items-center gap-2 transition-colors"
            title="Export users as CSV"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>

          {/* Promote by email */}
          <input
            type="email"
            placeholder="Email to promote"
            value={newAdminEmail}
            onChange={(e) => setNewAdminEmail(e.target.value)}
            className="px-3 py-2 bg-foreground/10 border border-foreground/20 rounded-lg text-foreground placeholder-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            onClick={handlePromoteByEmail}
            className="px-4 py-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg flex items-center gap-2 transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            Promote
          </button>
        </div>
      </div>

      <div className="admin-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-foreground/10">
                <th className="text-left p-4 text-foreground/80 font-medium">
                  <button onClick={() => handleSort("name")} className="flex items-center gap-1 hover:underline">
                    User
                    {sortKey === "name" ? (
                      sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="text-left p-4 text-foreground/80 font-medium">
                  <button onClick={() => handleSort("email")} className="flex items-center gap-1 hover:underline">
                    Email
                    {sortKey === "email" ? (
                      sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="text-left p-4 text-foreground/80 font-medium">
                  <button onClick={() => handleSort("role")} className="flex items-center gap-1 hover:underline">
                    Role
                    {sortKey === "role" ? (
                      sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="text-left p-4 text-foreground/80 font-medium">Status</th>
                <th className="text-left p-4 text-foreground/80 font-medium">
                  <button onClick={() => handleSort("joined")} className="flex items-center gap-1 hover:underline">
                    Joined
                    {sortKey === "joined" ? (
                      sortDir === "asc" ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />
                    ) : (
                      <ArrowUpDown className="w-3 h-3 opacity-60" />
                    )}
                  </button>
                </th>
                <th className="text-left p-4 text-foreground/80 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedUsers.map((user) => (
                <tr key={user.id} className="border-b border-foreground/5 hover:bg-foreground/5">
                  <td className="p-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                        <span className="text-white text-sm font-medium">
                          {user.first_name?.[0] || user.email[0].toUpperCase()}
                        </span>
                      </div>
                      <div>
                        <div className="text-foreground font-medium">
                          {user.title && `${user.title} `}
                          {user.first_name} {user.last_name}
                        </div>
                        <div className="text-muted-foreground text-sm">ID: {user.id}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-muted-foreground" />
                      <span className="text-foreground/80">{user.email}</span>
                    </div>
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        user.role === "super_admin"
                          ? "bg-destructive/20 text-destructive"
                          : user.role === "admin"
                          ? "bg-primary/20 text-primary"
                          : "bg-muted-foreground/20 text-foreground/80"
                      }`}
                      title={user.role === "super_admin" ? "Super Admin" : user.role === "admin" ? "Admin" : "User"}
                    >
                      {user.role === "super_admin" ? "Super Admin" : user.role === "admin" ? "Admin" : "User"}
                    </span>
                  </td>
                  <td className="p-4">
                    <span
                      className={`px-2 py-1 rounded-full text-xs font-medium ${
                        user.is_active ? "bg-emerald-500/20 text-emerald-500" : "bg-destructive/20 text-destructive"
                      }`}
                    >
                      {user.is_active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td className="p-4 text-foreground/80">{new Date(user.created_at).toLocaleDateString()}</td>
                  <td className="p-4">
                    <div className="flex gap-2">
                      {user.role === "user" ? (
                        <button
                          onClick={() => setAdminAction({ type: 'promote', email: user.email })}
                          className="p-2 bg-primary hover:bg-primary/90 text-primary-foreground rounded-lg transition-colors"
                          title="Promote to Admin"
                          aria-label={`Promote ${user.email} to Admin`}
                        >
                          <Shield className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          onClick={() => setAdminAction({ type: 'demote', email: user.email })}
                          className="p-2 bg-destructive hover:bg-destructive/90 text-destructive-foreground rounded-lg transition-colors"
                          title="Demote to User"
                          aria-label={`Demote ${user.email} to User`}
                        >
                          <ShieldOff className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Pagination controls */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="text-sm text-muted-foreground">
          Showing <span className="text-foreground/80">{total === 0 ? 0 : startIndex + 1}-{endIndex}</span> of {total}
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Rows per page</span>
            <select
              value={pageSize}
              onChange={(e) => {
                const v = Number(e.target.value) || 10
                setPageSize(v)
                setPage(1)
              }}
              className="bg-foreground/10 border border-foreground/20 rounded-md px-2 py-1 text-sm text-foreground"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className={`px-3 py-1 rounded-md text-sm ${currentPage <= 1 ? "opacity-50 cursor-not-allowed bg-foreground/5" : "bg-foreground/10 hover:bg-foreground/20"} text-foreground`}
            >
              Prev
            </button>
            <span className="text-sm text-foreground/80">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className={`px-3 py-1 rounded-md text-sm ${currentPage >= totalPages ? "opacity-50 cursor-not-allowed bg-foreground/5" : "bg-foreground/10 hover:bg-foreground/20"} text-foreground`}
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {filteredUsers.length === 0 && (
        <div className="text-center py-8 text-muted-foreground">
          {searchTerm ? "No users found matching your search." : "No users found."}
        </div>
      )}
      <AlertDialog open={!!adminAction} onOpenChange={(open) => !open && setAdminAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{adminAction?.type === 'promote' ? 'Promote to Admin' : 'Demote to User'}</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to {adminAction?.type} {adminAction?.email}? This will {adminAction?.type === 'promote' ? 'grant admin privileges' : 'remove admin privileges'}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmAdminAction}>
              {adminAction?.type === 'promote' ? 'Promote' : 'Demote'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
