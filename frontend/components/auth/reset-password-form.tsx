"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Loader2, Eye, EyeOff, Check, X, Shield, ArrowRight } from "lucide-react"
import { motion } from "framer-motion"
import Link from "next/link"
import { useState, useEffect } from "react"
import { updatePassword } from "@/lib/actions"
import { useRouter, useSearchParams } from "next/navigation"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]

function SubmitButton({ isSubmitting, disabled }: { isSubmitting: boolean; disabled?: boolean }) {
  return (
    <Button
      type="submit"
      disabled={isSubmitting || disabled}
      className={`w-full font-medium rounded-xl h-12 text-sm transition-all duration-300 active:scale-[0.98] ${
        isSubmitting || disabled
          ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
          : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)]"
      }`}
    >
      {isSubmitting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Updating password...
        </>
      ) : (
        <span className="flex items-center justify-center gap-2">
          Update Password
          <ArrowRight className="w-4 h-4" />
        </span>
      )}
    </Button>
  )
}

function PasswordStrengthIndicator({ password }: { password: string }) {
  const checks = [
    { label: "At least 8 characters", test: (p: string) => p.length >= 8 },
    { label: "Contains uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
    { label: "Contains lowercase letter", test: (p: string) => /[a-z]/.test(p) },
    { label: "Contains number", test: (p: string) => /\d/.test(p) },
    { label: "Contains special character", test: (p: string) => /[!@#$%^&*(),.?":{}|<>]/.test(p) },
  ]

  const passedChecks = checks.filter(check => check.test(password)).length
  const strength = passedChecks / checks.length

  const getStrengthColor = () => {
    if (strength < 0.4) return "bg-rose-500"
    if (strength < 0.7) return "bg-amber-500"
    return "bg-emerald-500"
  }

  const getStrengthText = () => {
    if (strength < 0.4) return "Weak"
    if (strength < 0.7) return "Medium"
    return "Strong"
  }

  if (!password) return null

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-stone-500 text-xs">Password strength</span>
        <span className={`text-xs font-medium ${
          strength < 0.4 ? "text-rose-400" :
          strength < 0.7 ? "text-amber-400" : "text-emerald-400"
        }`}>
          {getStrengthText()}
        </span>
      </div>
      <div className="w-full bg-stone-800/60 rounded-full h-1.5">
        <div
          className={`h-1.5 rounded-full transition-all duration-300 ${getStrengthColor()}`}
          style={{ width: `${strength * 100}%` }}
        />
      </div>
      <div className="space-y-1">
        {checks.map((check, index) => {
          const passed = check.test(password)
          return (
            <div key={index} className="flex items-center gap-2">
              {passed ? (
                <Check className="w-3 h-3 text-emerald-400" />
              ) : (
                <span className="w-3 h-3 flex items-center justify-center">
                  <span className="w-1 h-1 rounded-full bg-stone-600" />
                </span>
              )}
              <span className={`text-xs ${
                passed ? "text-emerald-400" : "text-stone-500"
              }`}>
                {check.label}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [state, setState] = useState<{ success?: string; error?: string } | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")
  const [passwordsMatch, setPasswordsMatch] = useState(true)

  useEffect(() => {
    if (confirmPassword) {
      setPasswordsMatch(password === confirmPassword)
    } else {
      setPasswordsMatch(true)
    }
  }, [password, confirmPassword])

  useEffect(() => {
    if (state?.success) {
      setTimeout(() => {
        router.push("/login")
      }, 2000)
    }
  }, [state, router])

  const accessToken = searchParams.get("access_token")
  const refreshToken = searchParams.get("refresh_token")

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } },
  }
  const fadeUp = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
  }

  if (!accessToken || !refreshToken) {
    return (
      <motion.div
        initial="hidden"
        animate="show"
        variants={stagger}
        className="w-full max-w-md mx-auto"
      >
        <motion.div
          variants={fadeUp}
          className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8 shadow-2xl flex flex-col items-center justify-center text-center space-y-6 py-12"
        >
          <div className="w-16 h-16 bg-rose-500/10 rounded-full flex items-center justify-center border border-rose-500/30">
            <X className="w-8 h-8 text-rose-400" />
          </div>
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
              Invalid Reset Link
            </h1>
            <p className="text-stone-400 text-sm leading-relaxed">
              This password reset link is invalid or has expired. Please request a new one.
            </p>
          </div>
          <Link
            href="/forgot-password"
            className="inline-flex items-center gap-2 bg-gradient-to-r from-rose-600 to-red-500 text-white font-medium rounded-xl px-6 h-12 text-sm transition-all duration-300 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] active:scale-[0.98]"
          >
            Request New Reset Link
            <ArrowRight className="w-4 h-4" />
          </Link>
        </motion.div>
      </motion.div>
    )
  }

  if (state?.success) {
    return (
      <motion.div
        initial="hidden"
        animate="show"
        variants={stagger}
        className="w-full max-w-md mx-auto"
      >
        <motion.div
          variants={fadeUp}
          className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8 shadow-2xl flex flex-col items-center justify-center text-center space-y-6 py-12"
        >
          <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center border border-emerald-500/30">
            <Check className="w-8 h-8 text-emerald-400" />
          </div>
          <div className="space-y-3">
            <h1 className="text-2xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
              Password Updated
            </h1>
            <p className="text-stone-400 text-sm leading-relaxed">
              Your password has been successfully updated. Redirecting to sign in...
            </p>
          </div>
          <Link
            href="/login"
            className="inline-flex items-center gap-2 bg-gradient-to-r from-rose-600 to-red-500 text-white font-medium rounded-xl px-6 h-12 text-sm transition-all duration-300 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] active:scale-[0.98]"
          >
            Sign In Now
            <ArrowRight className="w-4 h-4" />
          </Link>
        </motion.div>
      </motion.div>
    )
  }

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={stagger}
      className="w-full max-w-md mx-auto"
    >
      <motion.div
        variants={fadeUp}
        className="bg-stone-950/80 backdrop-blur-xl border border-stone-800/50 rounded-2xl p-8 shadow-2xl"
      >
        {/* Security badge */}
        <motion.div variants={fadeUp} className="flex items-center justify-center mb-8">
          <div className="flex items-center gap-2 text-stone-400">
            <Shield className="w-4 h-4" />
            <span className="text-sm">Secure Password Reset</span>
          </div>
        </motion.div>

        <motion.div variants={fadeUp}>
          <h1 className="text-2xl font-semibold text-white mb-2" style={{ fontFamily: "var(--font-heading)" }}>
            Set new password
          </h1>
          <p className="text-stone-400 text-sm mb-8 leading-relaxed">
            Choose a strong, secure password for your account.
          </p>
        </motion.div>

        <form onSubmit={async (e) => {
          e.preventDefault()
          setIsSubmitting(true)
          try {
            const formData = new FormData(e.currentTarget)
            const result = await updatePassword(null, formData)
            setState(result)
          } catch (error) {
            setState({ error: "An unexpected error occurred" })
          } finally {
            setIsSubmitting(false)
          }
        }} className="flex flex-col gap-5">
          {state?.error && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
              <span>⚠️</span>
              <span>{state.error}</span>
            </motion.div>
          )}

          {/* New password */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter new password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 focus-visible:border-rose-500/40"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <PasswordStrengthIndicator password={password} />
          </motion.div>

          {/* Confirm password */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? "text" : "password"}
                placeholder="Confirm new password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={!passwordsMatch && !!confirmPassword}
                aria-describedby={!passwordsMatch && confirmPassword ? "confirm-password-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  !passwordsMatch && confirmPassword
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 transition-colors"
                aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
              >
                {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {!passwordsMatch && confirmPassword && (
              <p id="confirm-password-error" className="flex items-center gap-1.5 text-rose-400 text-xs pl-1">
                <X className="w-3 h-3" />
                Passwords do not match
              </p>
            )}
          </motion.div>

          <motion.div variants={fadeUp}>
            <SubmitButton isSubmitting={isSubmitting} disabled={!passwordsMatch || !password || !confirmPassword} />
          </motion.div>

          <motion.p variants={fadeUp} className="text-center text-stone-500 text-sm pt-2">
            Remember your password?{" "}
            <Link href="/login" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
              Sign in
            </Link>
          </motion.p>
        </form>
      </motion.div>
    </motion.div>
  )
}
