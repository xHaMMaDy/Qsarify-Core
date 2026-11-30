import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import UnifiedAuthForm from "@/components/auth/unified-auth-form"

export default async function AuthPage() {
  if (!isSupabaseConfigured) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="bg-stone-900/50 backdrop-blur-sm border border-stone-800/50 rounded-2xl p-8 max-w-md w-full mx-4">
          <h1 className="text-2xl font-bold mb-4 text-center text-white" style={{ fontFamily: "var(--font-heading)" }}>
            Connect Supabase to get started
          </h1>
        </div>
      </div>
    )
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (user) {
    const meta = user.user_metadata || {}
    const onboarded = meta.onboarding_completed ||
      (meta.title && meta.first_name && meta.last_name)
    redirect(onboarded ? "/dashboard" : "/onboarding")
  }

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <Suspense fallback={
        <div className="w-full max-w-md h-[500px] bg-stone-900/30 animate-pulse rounded-2xl" />
      }>
        <UnifiedAuthForm />
      </Suspense>
    </div>
  )
}
