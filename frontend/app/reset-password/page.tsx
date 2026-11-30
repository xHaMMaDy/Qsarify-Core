import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import ResetPasswordForm from "@/components/auth/reset-password-form"

export default async function ResetPasswordPage() {
  if (!isSupabaseConfigured) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="auth-glass-card p-8 max-w-md w-full mx-4">
          <h1 className="text-2xl font-bold mb-4 text-center text-foreground font-heading">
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

  // If user is already logged in, redirect to home
  if (user) {
    redirect("/")
  }

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
        <ResetPasswordForm />
      </div>
    </div>
  )
}
