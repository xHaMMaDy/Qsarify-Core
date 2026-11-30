"use client"

import type React from "react"
import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Loader2, Check, Mail, RefreshCw } from "lucide-react"
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client"
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "@/components/ui/input-otp"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { resendConfirmationEmail } from "@/lib/actions"

export default function VerifyEmailCodePage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [code, setCode] = useState("")
  const [isSending, setIsSending] = useState(false)
  const [isVerifying, setIsVerifying] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [cooldown, setCooldown] = useState(0)

  const canSubmit = useMemo(() => email.length > 3 && code.length >= 6, [email, code])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const emailFromQuery = params.get("email") || ""
    if (emailFromQuery) {
      setEmail(emailFromQuery)
    }
  }, [])

  useEffect(() => {
    let timer: any
    if (cooldown > 0) {
      timer = setTimeout(() => setCooldown((c) => c - 1), 1000)
    }
    return () => timer && clearTimeout(timer)
  }, [cooldown])

  useEffect(() => {
    // If already authenticated and verified, redirect to home
    const checkUser = async () => {
      if (!isSupabaseConfigured) return
      const supabase = await createClient()
      const { data } = await supabase.auth.getUser()
      const user = data.user
      if (user && (user.email_confirmed_at || (user.user_metadata as any)?.email_verified)) {
        router.replace("/")
      }
    }
    checkUser()
  }, [router])

  if (!isSupabaseConfigured) {
    return (
      <div className="flex-1 flex items-center justify-center px-4">
        <div className="auth-glass-card p-8 max-w-md w-full">
          <h1 className="text-2xl font-bold mb-2 text-center text-foreground">Connect Supabase to get started</h1>
          <p className="text-center text-foreground/60">This page requires Supabase configuration.</p>
        </div>
      </div>
    )
  }

  const sendCode = async () => {
    setError(null)
    setMessage(null)
    if (!email) {
      setError("Please enter your email first.")
      return
    }
    setIsSending(true)
    try {
      const supabase = await createClient()
      // Trigger a one-time code to the user's email for passwordless verification
      const { error: sendError } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: typeof window !== "undefined" ? `${window.location.origin}` : undefined,
        },
      })
      if (sendError) {
        setError(sendError.message)
      } else {
        setMessage("We sent a 6-digit code to your email.")
        setCooldown(60)
      }
    } catch (e: any) {
      setError(e?.message || "Failed to send code")
    } finally {
      setIsSending(false)
    }
  }

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setMessage(null)
    setIsVerifying(true)
    try {
      const supabase = await createClient()
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email,
        token: code,
        type: "email",
      })
      if (verifyError) {
        setError(verifyError.message)
      } else if (data?.user) {
        setMessage("Email verified! Redirecting…")
        setTimeout(() => router.replace("/"), 1200)
      } else if (data?.session) {
        // Some SDKs return session when verification succeeds
        setMessage("Verified! Redirecting…")
        setTimeout(() => router.replace("/"), 1200)
      } else {
        setMessage("Verification successful. Redirecting…")
        setTimeout(() => router.replace("/"), 1200)
      }
    } catch (e: any) {
      setError(e?.message || "Failed to verify code")
    } finally {
      setIsVerifying(false)
    }
  }

  const resendLink = async () => {
    setError(null)
    setMessage(null)
    setIsSending(true)
    try {
      const formData = new FormData()
      formData.set("email", email)
      const res = await resendConfirmationEmail(null as any, formData)
      if ((res as any)?.error) {
        setError((res as any).error)
      } else {
        setMessage((res as any)?.success || "Confirmation email sent.")
        setCooldown(60)
      }
    } catch (e: any) {
      setError(e?.message || "Failed to resend email")
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="flex-1 flex items-center justify-center px-4 py-12">
      <div className="relative z-10 w-full max-w-md">
        <div className="bg-card border border-border rounded-[32px] p-8 shadow-lg min-h-[520px] flex flex-col">
          <div className="text-center space-y-2 mb-6">
            <h1 className="text-2xl font-normal text-foreground">Verify your email</h1>
            <p className="text-muted-foreground text-sm">Enter the 6-digit code we sent to your email to continue.</p>
          </div>

          <form onSubmit={verifyCode} className="space-y-6">
            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="pl-10 bg-card border border-border rounded-2xl h-12 text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-0"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm text-muted-foreground">6‑digit code</label>
              <InputOTP maxLength={6} value={code} onChange={setCode}>
                <InputOTPGroup>
                  <InputOTPSlot index={0} />
                  <InputOTPSlot index={1} />
                  <InputOTPSlot index={2} />
                </InputOTPGroup>
                <InputOTPSeparator />
                <InputOTPGroup>
                  <InputOTPSlot index={3} />
                  <InputOTPSlot index={4} />
                  <InputOTPSlot index={5} />
                </InputOTPGroup>
              </InputOTP>
            </div>

            {message && (
              <div className="bg-primary/10 border border-primary/30 text-primary px-4 py-3 rounded-2xl">
                <div className="flex items-center space-x-2">
                  <Check className="w-4 h-4" />
                  <span className="text-sm">{message}</span>
                </div>
              </div>
            )}
            {error && (
              <div className="bg-destructive/10 border border-destructive/50 text-destructive px-4 py-3 rounded-2xl">
                <div className="flex items-center space-x-2">
                  <span className="text-destructive">⚠️</span>
                  <span className="text-sm">{error}</span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Button type="button" onClick={sendCode} disabled={isSending || cooldown > 0} className="h-12 rounded-2xl bg-primary/20 border border-border text-foreground hover:bg-primary/30">
                {isSending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Sending…
                  </>
                ) : (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4" />
                    {cooldown > 0 ? `Send code (${cooldown}s)` : "Send code"}
                  </>
                )}
              </Button>
              <Button type="submit" disabled={!canSubmit || isVerifying} className="h-12 rounded-2xl bg-primary/20 border border-border text-foreground hover:bg-primary/30">
                {isVerifying ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Verifying…
                  </>
                ) : (
                  "Verify code"
                )}
              </Button>
            </div>

            <div className="text-center text-muted-foreground text-sm mt-2">
              Prefer a link instead? <button type="button" onClick={resendLink} className="underline hover:text-foreground">Resend confirmation email</button>
            </div>

            <div className="text-center text-muted-foreground text-xs mt-4">
              Trouble verifying? You can also use the link on the <Link href="/confirm-email" className="underline">confirm email</Link> page.
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
