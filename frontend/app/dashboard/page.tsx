import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import UserDashboard from "@/components/dashboard/UserDashboard"

export default async function DashboardPage() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()

  if (error) {
    console.error("[Dashboard] getUser error:", error.message)
  }

  if (!user) {
    redirect("/login")
  }



  return <UserDashboard />
}
