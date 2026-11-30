import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { isAdmin } from "@/lib/admin/admin-utils"
import AdminDashboard from "@/components/admin/AdminDashboard"

export default async function AdminPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  const adminCheck = await isAdmin(user.id)
  if (!adminCheck) {
    redirect("/")
  }

  return <AdminDashboard />
}
