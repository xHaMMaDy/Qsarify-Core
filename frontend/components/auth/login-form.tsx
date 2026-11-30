"use client"

import { useFormState, useFormStatus } from "react-dom"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Loader2, Mail, Github, Eye, EyeOff, ArrowRight } from "lucide-react"
import QSARifyLogo from "@/components/shared/QSARifyLogo"
import Link from "next/link"
import { useState, useEffect } from "react"
import { motion } from "framer-motion"
import { signIn, signInWithGoogle, signInWithGitHub } from "@/lib/actions"

const EASE: [number, number, number, number] = [0.25, 1, 0.5, 1]

function SubmitButton({ disabled, isOnline }: { disabled?: boolean; isOnline?: boolean }) {
  const { pending } = useFormStatus()
  const isDisabled = pending || disabled || !isOnline

  return (
    <Button
      type="submit"
      disabled={isDisabled}
      className={`w-full font-medium rounded-xl h-12 text-sm transition-all duration-300 ${
        isDisabled
          ? "bg-stone-800 border border-stone-700 text-stone-500 cursor-not-allowed"
          : "bg-gradient-to-r from-rose-600 to-red-500 text-white border-0 hover:shadow-[0_4px_24px_rgba(225,29,72,0.35)] hover:brightness-110 active:scale-[0.98]"
      }`}
    >
      {!isOnline ? (
        "Offline — check connection"
      ) : pending ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Signing in…
        </>
      ) : (
        <span className="flex items-center gap-2">
          Sign in
          <ArrowRight className="w-4 h-4" />
        </span>
      )}
    </Button>
  )
}

export default function LoginForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [emailError, setEmailError] = useState("")
  const [passwordError, setPasswordError] = useState("")
  const [touched, setTouched] = useState({ email: false, password: false })
  const [isOnline, setIsOnline] = useState(true)
  const [clientState, setClientState] = useState<{ error?: string } | null>(null)

  const [serverState, formAction] = useFormState(signIn as any, null)

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true)
      setClientState(null)
    }
    const handleOffline = () => {
      setIsOnline(false)
      setClientState({ error: "No internet connection. Please check your network and try again." })
    }
    setIsOnline(navigator.onLine)
    window.addEventListener("online", handleOnline)
    window.addEventListener("offline", handleOffline)
    return () => {
      window.removeEventListener("online", handleOnline)
      window.removeEventListener("offline", handleOffline)
    }
  }, [])

  useEffect(() => {
    if (touched.email && email) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
      if (!emailRegex.test(email)) setEmailError("Please enter a valid email address")
      else setEmailError("")
    } else if (touched.email && !email) {
      setEmailError("Email is required")
    }
  }, [email, touched.email])

  useEffect(() => {
    if (touched.password && password) {
      if (password.length < 6) setPasswordError("Password must be at least 6 characters")
      else setPasswordError("")
    } else if (touched.password && !password) {
      setPasswordError("Password is required")
    }
  }, [password, touched.password])

  useEffect(() => {
    const serverError = (serverState as { error?: string } | null)?.error
    if (serverError) {
      setClientState({ error: serverError })
    }
  }, [serverState])

  const stagger = {
    hidden: {},
    show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } },
  }
  const fadeUp = {
    hidden: { opacity: 0, y: 12 },
    show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: EASE } },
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
        {/* Logo */}
        <motion.div variants={fadeUp} className="flex justify-center mb-6">
          <QSARifyLogo size="lg" />
        </motion.div>

        {/* Tab toggle */}
        <div className="flex items-center justify-center mb-8">
          <div className="flex bg-stone-900/60 rounded-full p-1 border border-stone-800/40">
            <Link
              href="/signup"
              className="px-5 py-2 rounded-full text-sm font-medium text-stone-400 hover:text-stone-200 transition-colors duration-200"
            >
              Sign up
            </Link>
            <span className="px-5 py-2 rounded-full text-sm font-medium bg-stone-800 text-white">
              Sign in
            </span>
          </div>
        </div>

        <motion.div variants={fadeUp}>
          <h1 className="text-2xl font-semibold text-white" style={{ fontFamily: "var(--font-heading)" }}>
            Sign in
          </h1>
          <p className="text-sm text-stone-400 mt-1 mb-8">
            Access your saved models and prediction history.
          </p>
        </motion.div>

        <form action={formAction} className="flex flex-col gap-5">
          <input type="hidden" name="next" value={nextPath} />
          {/* Alerts */}
          {!isOnline && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-200 px-4 py-3 rounded-xl text-sm">
              <span>🌐</span>
              <span>No internet connection detected.</span>
            </motion.div>
          )}

          {clientState?.error && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
              <span>⚠️</span>
              <span>{clientState.error}</span>
            </motion.div>
          )}

          {serverState && (serverState as { error?: string }).error && !clientState?.error && (
            <motion.div variants={fadeUp} className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 px-4 py-3 rounded-xl text-sm">
              <span>⚠️</span>
              <span>{(serverState as { error?: string })?.error}</span>
            </motion.div>
          )}

          {/* Email */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-500 pointer-events-none" />
              <Input
                id="email"
                name="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, email: true }))}
                required
                aria-invalid={!!emailError}
                aria-describedby={emailError ? "email-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pl-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  emailError
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
              />
            </div>
            {emailError && (
              <p id="email-error" className="text-rose-400 text-xs pl-1">{emailError}</p>
            )}
          </motion.div>

          {/* Password */}
          <motion.div variants={fadeUp} className="space-y-1.5">
            <div className="relative">
              <Input
                id="password"
                name="password"
                type={showPassword ? "text" : "password"}
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={() => setTouched((p) => ({ ...p, password: true }))}
                required
                aria-invalid={!!passwordError}
                aria-describedby={passwordError ? "password-error" : undefined}
                className={`bg-stone-900/40 border rounded-xl h-12 text-white placeholder:text-stone-500 pr-11 text-sm focus-visible:ring-1 focus-visible:ring-rose-500/30 focus-visible:ring-offset-0 ${
                  passwordError
                    ? "border-rose-500/50 focus-visible:border-rose-500/50"
                    : "border-stone-800/50 focus-visible:border-rose-500/40"
                }`}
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
            {passwordError && (
              <p id="password-error" className="text-rose-400 text-xs pl-1">{passwordError}</p>
            )}
          </motion.div>

          {/* Remember / Forgot */}
          <motion.div variants={fadeUp} className="flex items-center justify-between">
            <label className="flex items-center gap-2 cursor-pointer group">
              <Checkbox
                id="remember-me"
                name="remember-me"
                className="border-stone-700 data-[state=checked]:bg-rose-600 data-[state=checked]:border-rose-600"
              />
              <span className="text-stone-400 text-sm group-hover:text-stone-300 transition-colors">
                Remember me
              </span>
            </label>
            <Link
              href="/forgot-password"
              className="text-stone-400 hover:text-white text-sm transition-colors"
            >
              Forgot password?
            </Link>
          </motion.div>

          {/* Submit */}
          <motion.div variants={fadeUp}>
            <SubmitButton disabled={!!emailError || !!passwordError || !email || !password} isOnline={isOnline} />
          </motion.div>

          {/* Divider */}
          <motion.div variants={fadeUp} className="flex items-center gap-4 my-1">
            <div className="flex-1 h-px bg-stone-800/60" />
            <span className="text-stone-500 text-[11px] font-medium tracking-widest uppercase">or continue with</span>
            <div className="flex-1 h-px bg-stone-800/60" />
          </motion.div>

          {/* OAuth */}
          <motion.div variants={fadeUp} className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={async () => {
                try { await signInWithGoogle() } catch (e) { console.error("Google OAuth error:", e) }
              }}
              className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 flex items-center justify-center hover:bg-stone-800/60 hover:border-stone-700/60 transition-all duration-200 active:scale-[0.97]"
              aria-label="Sign in with Google"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={async () => {
                try { await signInWithGitHub() } catch (e) { console.error("GitHub OAuth error:", e) }
              }}
              className="bg-stone-900/40 border border-stone-800/50 rounded-xl h-12 flex items-center justify-center hover:bg-stone-800/60 hover:border-stone-700/60 transition-all duration-200 active:scale-[0.97]"
              aria-label="Sign in with GitHub"
            >
              <Github className="w-5 h-5 text-white" />
            </button>
          </motion.div>

          {/* Footer link */}
          <motion.p variants={fadeUp} className="text-center text-stone-500 text-sm pt-2">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="text-white hover:text-rose-400 transition-colors underline underline-offset-4 decoration-stone-700 hover:decoration-rose-400">
              Sign up
            </Link>
          </motion.p>
        </form>
      </motion.div>
    </motion.div>
  )
}
