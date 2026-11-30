"use client"



import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Mail, RefreshCw, Check, Clock, Dna } from "lucide-react"
import Link from "next/link"
import { useState, useEffect } from "react"
import { resendConfirmationEmail } from "@/lib/actions"
import { useRouter, useSearchParams } from "next/navigation"
import { createClient } from "@/lib/supabase/client"

function ResendButton({ isSubmitting }: { isSubmitting: boolean }) {
  return (
    <Button
      type="submit"
      disabled={isSubmitting}
      className="w-full bg-primary/20 border border-border hover:bg-primary/30 text-foreground font-medium rounded-2xl h-14 text-base transition-all duration-300 transform hover:scale-[1.02] hover:shadow-lg active:scale-[0.98]"
    >
      {isSubmitting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Sending...
        </>
      ) : (
        <>
          <RefreshCw className="mr-2 h-4 w-4" />
          Resend Confirmation Email
        </>
      )}
    </Button>
  )
}

export default function EmailConfirmationForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [state, setState] = useState<{ success?: string; error?: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [email, setEmail] = useState("")
  const [isVerifying, setIsVerifying] = useState(false)
  const [verificationStatus, setVerificationStatus] = useState<'pending' | 'success' | 'error'>('pending')
  const [countdown, setCountdown] = useState(0)

  // Handle email confirmation from URL parameters
  useEffect(() => {
    const handleEmailConfirmation = async () => {
      const accessToken = searchParams.get('access_token')
      const refreshToken = searchParams.get('refresh_token')
      const type = searchParams.get('type')
      
      if (accessToken && refreshToken && type === 'signup') {
        setIsVerifying(true)
        
        try {
          const supabase = await createClient()
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          })
          
          if (error) {
            console.error('Email confirmation error:', error)
            setVerificationStatus('error')
          } else if (data.user) {
            setVerificationStatus('success')
            // Redirect to home after successful verification
            setTimeout(() => {
              router.push('/')
            }, 2000)
          }
        } catch (error) {
          console.error('Unexpected error during email confirmation:', error)
          setVerificationStatus('error')
        } finally {
          setIsVerifying(false)
        }
      }
    }

    handleEmailConfirmation()
  }, [searchParams, router])

  // Countdown timer for resend button
  useEffect(() => {
    if (state?.success) {
      setCountdown((previous) => (previous === 0 ? 60 : previous)) // 60 second cooldown
    }
  }, [state?.success])

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000)
      return () => clearTimeout(timer)
    }
  }, [countdown])

  // Show verification in progress
  if (isVerifying) {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-border rounded-[32px] p-8 shadow-lg transform transition-all duration-300 min-h-[400px] flex flex-col items-center justify-center">
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center border border-border mx-auto">
              <Loader2 className="w-8 h-8 text-primary animate-spin" />
            </div>
            <h1 className="text-2xl font-normal text-foreground">
              Verifying Email
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Please wait while we verify your email address...
            </p>
          </div>
        </div>
      </div>
    )
  }

  // Show success message
  if (verificationStatus === 'success') {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-border rounded-[32px] p-8 shadow-lg transform transition-all duration-300 min-h-[400px] flex flex-col items-center justify-center">
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center border border-primary/30 mx-auto">
              <Check className="w-8 h-8 text-primary" />
            </div>
            <h1 className="text-2xl font-normal text-foreground">
              Email Verified!
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              Your email has been successfully verified. You will be redirected to the dashboard shortly.
            </p>
            <Link
              href="/"
              className="inline-block bg-primary/20 border border-border hover:bg-primary/30 text-foreground font-medium rounded-2xl px-6 py-3 text-sm transition-all duration-300 transform hover:scale-[1.02] hover:shadow-lg active:scale-[0.98]"
            >
              Go to Dashboard
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Show error message
  if (verificationStatus === 'error') {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="bg-card border border-border rounded-[32px] p-8 shadow-lg transform transition-all duration-300 min-h-[400px] flex flex-col items-center justify-center">
          <div className="text-center space-y-4">
            <div className="w-16 h-16 bg-destructive/10 rounded-full flex items-center justify-center border border-destructive/50 mx-auto">
              <Mail className="w-8 h-8 text-destructive" />
            </div>
            <h1 className="text-2xl font-normal text-foreground">
              Verification Failed
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              We couldn't verify your email address. The link may be expired or invalid.
            </p>
            <div className="space-y-3 w-full">
              <Link
                href="/signup"
                className="block w-full bg-primary/20 border border-border hover:bg-primary/30 text-foreground font-medium rounded-2xl h-12 text-sm transition-all duration-300 transform hover:scale-[1.02] hover:shadow-lg active:scale-[0.98] flex items-center justify-center"
              >
                Try Signing Up Again
              </Link>
              <Link
                href="/login"
                className="block w-full text-muted-foreground hover:text-foreground text-sm transition-colors duration-200 text-center"
              >
                Back to Sign In
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // Default confirmation page
  return (
    <div className="w-full max-w-md mx-auto">
      <div className="bg-card border border-border rounded-[32px] p-8 shadow-lg transform transition-all duration-300 min-h-[600px] flex flex-col">
        <div className="text-center mb-6">
          <h2 className="text-2xl font-bold text-foreground tracking-wide flex items-center justify-center gap-2"><Dna className="h-6 w-6 text-primary" /> QSARify <Dna className="h-6 w-6 text-primary" /></h2>
        </div>

        <div className="flex items-center justify-center mb-8">
          <div className="flex items-center space-x-2 text-muted-foreground">
            <Clock className="w-4 h-4" />
            <span className="text-sm">Email Verification Required</span>
          </div>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6">
          <div className="w-16 h-16 bg-primary/20 rounded-full flex items-center justify-center border border-border">
            <Mail className="w-8 h-8 text-primary" />
          </div>
          
          <div className="space-y-3">
            <h1 className="text-2xl font-normal text-foreground">
              Check your email
            </h1>
            <p className="text-muted-foreground text-sm leading-relaxed">
              We've sent a verification link to your email address. Please check your inbox and click the link to verify your account.
            </p>
          </div>

          {state?.success && (
            <div aria-live="polite" className="bg-primary/10 border border-primary/30 text-primary px-4 py-3 rounded-2xl w-full">
              <div className="flex items-center space-x-2">
                <Check className="w-4 h-4 text-primary" />
                <span className="text-sm">{state.success}</span>
              </div>
            </div>
          )}

          {state?.error && (
            <div aria-live="polite" className="bg-destructive/10 border border-destructive/50 text-destructive px-4 py-3 rounded-2xl w-full">
              <div className="flex items-center space-x-2">
                <span className="text-destructive">⚠️</span>
                <span className="text-sm">{state.error}</span>
              </div>
            </div>
          )}

          <div className="space-y-4 w-full">
            <form onSubmit={async (e) => {
              e.preventDefault()
              setIsSubmitting(true)
              try {
                const formData = new FormData(e.currentTarget)
                const result = await resendConfirmationEmail(null, formData)
                setState(result)
              } catch (error) {
                setState({ error: "An unexpected error occurred" })
              } finally {
                setIsSubmitting(false)
              }
            }} className="w-full">
              <div className="space-y-4">
                <div className="relative">
                  <Mail className="absolute left-4 top-1/2 transform -translate-y-1/2 w-5 h-5 text-muted-foreground transition-colors duration-200" />
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    placeholder="Enter your email to resend"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="bg-card border border-border rounded-2xl h-14 text-foreground placeholder:text-muted-foreground focus:border-ring focus:ring-0 pl-12 text-base transition-all duration-200 hover:bg-accent focus:bg-accent"
                  />
                </div>
                
                {countdown > 0 ? (
                  <div className="w-full bg-card border border-border rounded-2xl h-14 flex items-center justify-center text-muted-foreground">
                    <Clock className="mr-2 h-4 w-4" />
                    Resend available in {countdown}s
                  </div>
                ) : (
                  <ResendButton isSubmitting={isSubmitting} />
                )}
              </div>
            </form>

            <div className="text-center space-y-2">
              <p className="text-muted-foreground text-sm">
                Didn't receive the email? Check your spam folder.
              </p>
              <p className="text-muted-foreground text-sm">
                Already verified?{" "}
                <Link href="/login" className="text-muted-foreground hover:text-foreground transition-colors duration-200 underline">
                  Sign in
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
