import { createClient, isSupabaseConfigured } from "@/lib/supabase/server"
import { redirect } from "next/navigation"
import LoginForm from "@/components/auth/login-form"

function safeNext(value?: string) {
  return value && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") ? value : "/dashboard"
}

export default async function LoginPage({ searchParams }: { searchParams?: Promise<{ next?: string }> }) {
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

  if (user) {
    redirect("/dashboard")
  }

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
          <LoginForm nextPath={safeNext((await searchParams)?.next)} />
      </div>
    </div>
  )
}
