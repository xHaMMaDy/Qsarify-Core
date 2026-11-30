import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import OnboardingWizard from "@/components/auth/onboarding-wizard"

function needsOnboarding(user: any): boolean {
  const meta = user.user_metadata || {}
  if (meta.onboarding_completed) return false
  if (meta.title && meta.first_name && meta.last_name) return false
  return true
}

export default async function OnboardingPage() {
  if (!isSupabaseConfigured) {
    redirect("/auth")
  }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    redirect("/auth")
  }

  // Already onboarded — go to dashboard
  if (!needsOnboarding(user)) {
    redirect("/dashboard")
  }

  const meta = user.user_metadata || {}

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-lg">
        <OnboardingWizard
          userName={meta.full_name || meta.name || meta.user_name || null}
          userEmail={user.email || null}
          userAvatar={meta.avatar_url || meta.picture || null}
        />
      </div>
    </div>
  )
}
