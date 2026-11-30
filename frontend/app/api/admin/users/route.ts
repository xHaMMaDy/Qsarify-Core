import { NextResponse, type NextRequest } from "next/server"
import { createClient } from "@/lib/supabase/server"
import { isAdmin, getAllUsers } from "@/lib/admin/admin-utils"

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const adminCheck = await isAdmin(user.id)
    if (!adminCheck) {
      return NextResponse.json({ error: "Admin access required" }, { status: 403 })
    }

    const users = await getAllUsers()

    const { searchParams } = new URL(request.url)
    const format = searchParams.get("format") || "json"

    if (format === "csv") {
      const content = generateUsersCSV(users)
      const filename = `users_${new Date().toISOString().split("T")[0]}.csv`
      return new NextResponse(content, {
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": `attachment; filename="${filename}"`,
        },
      })
    }

    const serviceRoleAvailable = !!process.env.SUPABASE_SERVICE_ROLE_KEY
    return NextResponse.json({ users, serviceRoleAvailable })
  } catch (error) {
    console.error("Error fetching users:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}

function generateUsersCSV(users: any[]): string {
  if (!users || users.length === 0) return "No data available"

  const headers = [
    "ID",
    "Email",
    "Title",
    "First Name",
    "Last Name",
    "Role",
    "Active",
    "Created At",
  ]

  const rows = users.map((u: any) => [
    u.id,
    u.email,
    u.title || "",
    u.first_name || "",
    u.last_name || "",
    u.role || "",
    u.is_active ? "true" : "false",
    u.created_at,
  ])

  return [headers, ...rows]
    .map((row) => row.map((field) => `"${String(field).replace(/"/g, '""')}"`).join(","))
    .join("\n")
}
