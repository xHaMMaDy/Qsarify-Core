import { createClient as createServerAnonClient } from "@/lib/supabase/server"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"

// Helper: service role client for privileged admin operations (bypass RLS)
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || ""

function getAdminSupabase() {
  if (SUPABASE_URL && SERVICE_ROLE_KEY) {
    return createSupabaseClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  }
  return null
}

export async function getCurrentUserProfile() {
  const supabase = await createServerAnonClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) return null

  const { data: profile } = await supabase.from("profiles").select("*").eq("user_id", user.id).single()

  return profile
}

export async function isAdmin(userId?: string) {
  const supabase = await createServerAnonClient()

  if (!userId) {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) return false
    userId = user.id
  }

  const { data: profile } = await supabase.from("profiles").select("role").eq("user_id", userId).single()

  return profile?.role === "admin" || profile?.role === "super_admin"
}

export async function getAllUsers() {
  // Prefer service role client to bypass RLS for admin-only listing
  const adminClient = getAdminSupabase()
  if (adminClient) {
    const { data: profiles, error } = await adminClient
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: false })

    if (error) {
      console.error("[admin-utils] getAllUsers (service role) error:", error)
      return []
    }

    return profiles || []
  }

  // Fallback to anon client (subject to RLS; may return only current user)
  const supabase = await createServerAnonClient()
  const { data: profiles, error } = await supabase.from("profiles").select("*").order("created_at", { ascending: false })

  if (error) {
    console.error("[admin-utils] getAllUsers (anon) error:", error)
    return []
  }

  return profiles || []
}

export async function promoteUserToAdmin(email: string) {
  // Use service role for privileged role updates
  const adminClient = getAdminSupabase()
  if (adminClient) {
    const { data, error } = await adminClient
      .from("profiles")
      .update({ role: "admin" })
      .eq("email", email)
      .select()

    return { data, error }
  }

  // Fallback (may fail due to RLS if service role not configured)
  const supabase = await createServerAnonClient()
  const { data, error } = await supabase.from("profiles").update({ role: "admin" }).eq("email", email).select()

  return { data, error }
}

async function countSuperAdmins(client: NonNullable<ReturnType<typeof getAdminSupabase>>) {
  const { count, error } = await client.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'super_admin')
  if (error) {
    console.error('[admin-utils] countSuperAdmins error:', error)
  }
  return count || 0
}

export async function demoteUser(email: string) {
  // Use service role for privileged role updates
  const adminClient = getAdminSupabase()
  if (adminClient) {
    // Prevent demoting the last super_admin
    const { data: target, error: fetchErr } = await adminClient.from('profiles').select('id, user_id, email, role').eq('email', email).single()
    if (fetchErr) {
      return { data: null, error: fetchErr }
    }
    if (target?.role === 'super_admin') {
      const superAdminCount = await countSuperAdmins(adminClient)
      if (superAdminCount <= 1) {
        return { data: null, error: { message: 'Cannot demote the last super_admin' } as any }
      }
    }

    const { data, error } = await adminClient
      .from("profiles")
      .update({ role: "user" })
      .eq("email", email)
      .select()

    return { data, error }
  }

  // Fallback (may fail due to RLS if service role not configured)
  const supabase = await createServerAnonClient()
  // Prevent demoting the last super_admin in fallback as well
  const { data: target, error: fetchErr } = await supabase.from('profiles').select('id, user_id, email, role').eq('email', email).single()
  if (fetchErr) {
    return { data: null, error: fetchErr }
  }
  if (target?.role === 'super_admin') {
    const { count } = await supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'super_admin')
    if ((count || 0) <= 1) {
      return { data: null, error: { message: 'Cannot demote the last super_admin' } as any }
    }
  }
  const { data, error } = await supabase.from("profiles").update({ role: "user" }).eq("email", email).select()

  return { data, error }
}
