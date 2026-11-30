import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import EmailConfirmationForm from "@/components/auth/email-confirmation-form"

export default async function ConfirmEmailPage() {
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

  // If user is already logged in and verified, redirect to home
  if (user && (user.email_confirmed_at || (user.user_metadata && user.user_metadata.email_verified))) {
    redirect("/")
  }

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
        <EmailConfirmationForm />
      </div>
    </div>
  )
}
